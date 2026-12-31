import 'server-only';
import { and, asc, eq, sql } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { maxDate, type IsoDate, type YearMonth } from '@/domain/date';
import { fileItems, type FileItem } from '@/domain/deadlines/find';
import type { LeaveKind } from '@/domain/leave/kinds';
import type { Money } from '@/domain/money';
import { monthlyPay, salaryOn, type Salary } from '@/domain/payroll/month';
import type { Governorate } from '@/domain/people/national-id';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import type { SalaryReason } from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { loadDeadlines, type DeadlineView } from '../deadlines/queries';
import { loadHistory, type HistoryEntry } from '../history/queries';
import { loadSchedule } from '../payroll/books';
import { insist } from '../refusal';
import type { PersonDetails } from './commands';
import { loadRefs, refColumns, type PersonRef } from './refs';

export interface Department {
  id: string;
  nameEn: string;
  nameAr: string;
}

export interface PersonRow extends PersonRef {
  code: number;
  department: Department | null;
  managerId: string | null;
  hireDate: IsoDate;
  endDate: IsoDate | null;
  /** The reason stays empty for a viewer who may not know it. */
  away: { until: IsoDate; kind: LeaveKind | null } | null;
  /** The next three are for HR only, and empty for everyone else. */
  onProbation: boolean;
  contractEnd: IsoDate | null;
  pay: Money | null;
}

/** Who is away today, and the last day of that leave. */
export async function loadAway(
  tx: Transaction,
  now: IsoDate,
): Promise<Map<string, NonNullable<PersonRow['away']>>> {
  const rows = await tx
    .select({
      employeeId: t.leaveDays.employeeId,
      kind: t.leaveRequests.kind,
      end: t.leaveRequests.end,
      // Colleagues cannot read the request, so for them the end comes from the days they can see.
      last: sql<IsoDate>`(select max(d.day)::text from leave_days d where d.request_id = ${t.leaveDays.requestId})`,
    })
    .from(t.leaveDays)
    .leftJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
    .where(and(eq(t.leaveDays.day, now), eq(t.leaveDays.approved, true)));
  return new Map(rows.map((row) => [row.employeeId, { until: row.end ?? row.last, kind: row.kind }]));
}

export async function listPeople(
  scope: Scope,
): Promise<{ people: PersonRow[]; departments: Department[]; today: IsoDate }> {
  return inCompany(scope, async (tx) => {
    const now = today();
    const isHr = can(scope, 'people.edit');
    const departments = await tx
      .select({ id: t.departments.id, nameEn: t.departments.nameEn, nameAr: t.departments.nameAr })
      .from(t.departments)
      .orderBy(t.departments.nameEn);
    // Someone who has left is still in HR's books, but no longer a colleague.
    const rows = await tx
      .select()
      .from(t.employees)
      .where(isHr ? undefined : sql`coalesce(${t.employees.endDate}, 'infinity') >= ${now}::date`)
      .orderBy(asc(t.employees.code));
    const salaries = Map.groupBy(isHr ? await tx.select().from(t.salaries) : [], (row) => row.employeeId);
    const away = await loadAway(tx, now);
    return {
      departments,
      today: now,
      people: rows.map((row) => {
        // Someone who starts next week already has an agreed pay.
        const salary = salaryOn(salaries.get(row.id) ?? [], maxDate(now, row.hireDate));
        return {
          id: row.id,
          code: row.code,
          nameEn: row.nameEn,
          nameAr: row.nameAr,
          jobEn: row.jobEn,
          jobAr: row.jobAr,
          department: departments.find((department) => department.id === row.departmentId) ?? null,
          managerId: row.managerId,
          hireDate: row.hireDate,
          endDate: row.endDate,
          away: away.get(row.id) ?? null,
          onProbation: isHr && row.probationEnd !== null,
          contractEnd: isHr ? row.contractEnd : null,
          pay: salary && monthlyPay(salary),
        };
      }),
    };
  });
}

/** Everyone who works here, for search and for lists to choose from. */
export async function listRefs(scope: Scope): Promise<PersonRef[]> {
  return inCompany(scope, (tx) =>
    tx
      .select(refColumns)
      .from(t.employees)
      .where(sql`coalesce(${t.employees.endDate}, 'infinity') >= ${today()}::date`)
      .orderBy(asc(t.employees.code)),
  );
}

export interface PersonPrivate {
  nationalId: string | null;
  birthDate: IsoDate;
  gender: 'female' | 'male';
  governorate: Governorate | null;
  phone: string | null;
  priorServiceMonths: number;
  hasDisability: boolean;
  hazardousWork: boolean;
}

export type SalaryRecord = Salary & { id: string; reason: SalaryReason };

export interface PersonProfile {
  person: PersonRef & {
    code: number;
    department: Department | null;
    hireDate: IsoDate;
    endDate: IsoDate | null;
    probationEnd: IsoDate | null;
    contractEnd: IsoDate | null;
  };
  manager: PersonRef | null;
  reports: PersonRef[];
  away: PersonRow['away'];
  /* Each part below is null when this viewer may not see it. */
  details: PersonPrivate | 'missing' | null;
  seesBalance: boolean;
  salaries: SalaryRecord[] | null;
  file: { item: FileItem; receivedOn: IsoDate | null }[] | null;
  deadlines: DeadlineView[] | null;
  history: HistoryEntry[] | null;
  isSelf: boolean;
  today: IsoDate;
  /** The first month whose pay can still change. For HR only. */
  openMonth: YearMonth | null;
}

export async function getPerson(scope: Scope, employeeId: string): Promise<PersonProfile> {
  return inCompany(scope, async (tx) => {
    const now = today();
    const [row] = await tx.select().from(t.employees).where(eq(t.employees.id, employeeId));
    insist(row, 'notFound');
    const subject = { employeeId, managerId: row.managerId };
    const isHr = can(scope, 'people.edit');
    const seesPrivate = can(scope, 'person.private', subject);
    const seesBalance = can(scope, 'person.balance', subject);

    const refs = await loadRefs(tx);
    const [department] = row.departmentId
      ? await tx
          .select({ id: t.departments.id, nameEn: t.departments.nameEn, nameAr: t.departments.nameAr })
          .from(t.departments)
          .where(eq(t.departments.id, row.departmentId))
      : [];
    const reports = await tx
      .select(refColumns)
      .from(t.employees)
      .where(
        and(
          eq(t.employees.managerId, employeeId),
          sql`coalesce(${t.employees.endDate}, 'infinity') >= ${now}::date`,
        ),
      )
      .orderBy(asc(t.employees.code));

    const [details] = seesPrivate
      ? await tx
          .select({
            nationalId: t.employeePrivate.nationalId,
            birthDate: t.employeePrivate.birthDate,
            gender: t.employeePrivate.gender,
            governorate: t.employeePrivate.governorate,
            phone: t.employeePrivate.phone,
            priorServiceMonths: t.employeePrivate.priorServiceMonths,
            hasDisability: t.employeePrivate.hasDisability,
            hazardousWork: t.employeePrivate.hazardousWork,
          })
          .from(t.employeePrivate)
          .where(eq(t.employeePrivate.employeeId, employeeId))
      : [];

    const salaries = seesPrivate
      ? await tx
          .select({
            id: t.salaries.id,
            from: t.salaries.from,
            basic: t.salaries.basic,
            allowances: t.salaries.allowances,
            insuranceWage: t.salaries.insuranceWage,
            reason: t.salaries.reason,
          })
          .from(t.salaries)
          .where(eq(t.salaries.employeeId, employeeId))
          .orderBy(sql`${t.salaries.from} desc`)
      : null;
    const receipts = seesPrivate
      ? await tx.select().from(t.fileReceipts).where(eq(t.fileReceipts.employeeId, employeeId))
      : null;

    return {
      person: {
        id: row.id,
        nameEn: row.nameEn,
        nameAr: row.nameAr,
        jobEn: row.jobEn,
        jobAr: row.jobAr,
        code: row.code,
        department: department ?? null,
        hireDate: row.hireDate,
        endDate: row.endDate,
        probationEnd: seesPrivate ? row.probationEnd : null,
        contractEnd: seesPrivate ? row.contractEnd : null,
      },
      manager: (row.managerId && refs.get(row.managerId)) || null,
      reports,
      away: (await loadAway(tx, now)).get(employeeId) ?? null,
      details: seesPrivate ? (details ?? 'missing') : null,
      seesBalance,
      salaries,
      file:
        receipts &&
        fileItems.map((item) => ({
          item,
          receivedOn: receipts.find((r) => r.item === item)?.receivedOn ?? null,
        })),
      deadlines: isHr ? await loadDeadlines(tx, scope.companyId, now, employeeId) : null,
      history: isHr ? await loadHistory(tx, { subjectId: employeeId, limit: 12 }) : null,
      isSelf: scope.employeeId === employeeId,
      today: now,
      openMonth: isHr ? (await loadSchedule(tx, scope.companyId, now)).schedule.open : null,
    };
  });
}

/** What is known so far. A company can start with names only, and fill in the rest later. */
export type KnownDetails = Omit<PersonDetails, 'newDepartment' | 'birthDate' | 'gender'> & {
  birthDate: IsoDate | null;
  gender: 'female' | 'male' | null;
};

export interface PersonFormData {
  today: IsoDate;
  departments: Department[];
  managers: PersonRef[];
  /** Days of leave that the company adds to the law. */
  extraDays: number;
  /** Null for someone new. */
  person: { id: string; known: KnownDetails; lastDay: IsoDate | null } | null;
}

/** What the form needs, for someone new or for someone who is already here. */
export async function getPersonForm(scope: Scope, employeeId?: string): Promise<PersonFormData> {
  insist(can(scope, 'people.edit'), 'notAllowed');
  return inCompany(scope, async (tx) => {
    const now = today();
    const [company] = await tx
      .select({ extraDays: t.companies.extraLeaveDays })
      .from(t.companies)
      .where(eq(t.companies.id, scope.companyId));
    insist(company, 'notFound');
    const departments = await tx
      .select({ id: t.departments.id, nameEn: t.departments.nameEn, nameAr: t.departments.nameAr })
      .from(t.departments)
      .orderBy(t.departments.nameEn);
    const managers = await tx
      .select(refColumns)
      .from(t.employees)
      .where(sql`coalesce(${t.employees.endDate}, 'infinity') >= ${now}::date`)
      .orderBy(asc(t.employees.code));
    const form = { today: now, departments, extraDays: company.extraDays };
    if (!employeeId) return { ...form, managers, person: null };

    const [row] = await tx.select().from(t.employees).where(eq(t.employees.id, employeeId));
    insist(row, 'notFound');
    const [details] = await tx
      .select()
      .from(t.employeePrivate)
      .where(eq(t.employeePrivate.employeeId, employeeId));
    return {
      ...form,
      managers: managers.filter((manager) => manager.id !== employeeId),
      person: {
        id: row.id,
        lastDay: row.endDate,
        known: {
          nameEn: row.nameEn,
          nameAr: row.nameAr,
          jobEn: row.jobEn,
          jobAr: row.jobAr,
          departmentId: row.departmentId,
          managerId: row.managerId,
          hireDate: row.hireDate,
          contractEnd: row.contractEnd,
          nationalId: details?.nationalId ?? null,
          birthDate: details?.birthDate ?? null,
          gender: details?.gender ?? null,
          governorate: details?.governorate ?? null,
          phone: details?.phone ?? null,
          priorServiceMonths: details?.priorServiceMonths ?? 0,
          hasDisability: details?.hasDisability ?? false,
          hazardousWork: details?.hazardousWork ?? false,
        },
      },
    };
  });
}
