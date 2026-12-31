import 'server-only';
import { and, asc, desc, eq, getTableColumns, gte, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { addDays, firstDay, lastDay, partsOf, type IsoDate, type YearMonth } from '@/domain/date';
import { type LeaveBalance } from '@/domain/leave/balance';
import { leaveRules, type LeaveKind } from '@/domain/leave/kinds';
import { countedDays, type RequestFacts, type WorkCalendar } from '@/domain/leave/request';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import type { LeaveStatus } from '../db/schema';
import { inCompany, throughHr, type Scope } from '../db/scope';
import { findSubject, loadRefs, type PersonRef } from '../people/refs';
import { insist } from '../refusal';
import { loadBalances, loadCalendar, loadRequestFacts } from './facts';

export interface LeaveRequestView {
  id: string;
  person: PersonRef;
  kind: LeaveKind;
  start: IsoDate;
  end: IsoDate;
  days: number;
  status: LeaveStatus;
  note: string | null;
  answer: { by: PersonRef | null; at: string; note: string | null } | null;
  askedAt: string;
  canDecide: boolean;
  canCancel: boolean;
}

export interface WaitingRequest extends LeaveRequestView {
  /** Annual days the person keeps if this is approved. Null for leave that does not use the balance. */
  leftAfter: number | null;
  /** People of the same department who are already away on some of these days. */
  alsoAway: PersonRef[];
}

type RequestRow = typeof t.leaveRequests.$inferSelect;

/** An employee may cancel until the first day. HR may cancel later, for example when someone came back early. */
export const mayCancel = (
  scope: Scope,
  row: Pick<RequestRow, 'employeeId' | 'status' | 'start'>,
  now: IsoDate,
): boolean => {
  if (row.status !== 'waiting' && row.status !== 'approved') return false;
  if (scope.role === 'admin') return true;
  return row.employeeId === scope.employeeId && (row.status === 'waiting' || row.start > now);
};

async function viewRequests(
  tx: Transaction,
  scope: Scope,
  rows: readonly RequestRow[],
  calendar: WorkCalendar,
): Promise<LeaveRequestView[]> {
  if (rows.length === 0) return [];
  const refs = await loadRefs(tx);
  const managers = new Map(
    (await tx.select({ id: t.employees.id, managerId: t.employees.managerId }).from(t.employees)).map(
      (row) => [row.id, row.managerId],
    ),
  );
  const booked = await tx
    .select({ requestId: t.leaveDays.requestId, days: sql<number>`count(*)::int` })
    .from(t.leaveDays)
    .where(
      inArray(
        t.leaveDays.requestId,
        rows.map((row) => row.id),
      ),
    ) // prettier-ignore
    .groupBy(t.leaveDays.requestId);
  const bookedDays = new Map(booked.map((row) => [row.requestId, row.days]));
  const now = today();

  return rows.flatMap((row) => {
    const person = refs.get(row.employeeId);
    if (!person) return [];
    const subject = { employeeId: row.employeeId, managerId: managers.get(row.employeeId) ?? null };
    const open = row.status === 'waiting' || row.status === 'approved';
    return {
      id: row.id,
      person,
      kind: row.kind,
      start: row.start,
      end: row.end,
      // A declined request keeps no days, so its length is counted again for the page.
      days: open ? (bookedDays.get(row.id) ?? 0) : countedDays(row.kind, row.start, row.end, calendar).length,
      status: row.status,
      note: row.note,
      answer: row.answeredAt
        ? {
            by: (row.answeredBy && refs.get(row.answeredBy)) || null,
            at: row.answeredAt.toISOString(),
            note: row.answerNote,
          }
        : null,
      askedAt: row.createdAt.toISOString(),
      canDecide: row.status === 'waiting' && can(scope, 'leave.decide', subject),
      canCancel: mayCancel(scope, row, now),
    };
  });
}

/** Nobody has to answer for days after someone's last day at work. If that day is taken back, the request waits again. */
const isStillWaiting = and(
  eq(t.leaveRequests.status, 'waiting'),
  or(isNull(t.employees.endDate), lte(t.leaveRequests.start, t.employees.endDate)),
);

/** The requests that wait for this person's answer, oldest first. */
export async function listWaiting(scope: Scope): Promise<WaitingRequest[]> {
  if (scope.role === 'employee') return [];
  return inCompany(scope, async (tx) => {
    const calendar = await loadCalendar(tx, scope.companyId);
    const rows = await tx
      .select(getTableColumns(t.leaveRequests))
      .from(t.leaveRequests)
      .innerJoin(t.employees, eq(t.employees.id, t.leaveRequests.employeeId))
      .where(isStillWaiting)
      .orderBy(asc(t.leaveRequests.createdAt), asc(t.leaveRequests.start), asc(t.leaveRequests.id));
    const requests = (await viewRequests(tx, scope, rows, calendar)).filter((request) => request.canDecide);
    if (requests.length === 0) return [];

    const first = requests.reduce(
      (min, request) => (request.start < min ? request.start : min),
      requests[0]!.start,
    );
    const last = requests.reduce((max, request) => (request.end > max ? request.end : max), requests[0]!.end);
    const departments = new Map(
      (await tx.select({ id: t.employees.id, departmentId: t.employees.departmentId }).from(t.employees)).map(
        (row) => [row.id, row.departmentId],
      ),
    );
    const away = await tx
      .select({ employeeId: t.leaveDays.employeeId, day: t.leaveDays.day })
      .from(t.leaveDays)
      .where(and(eq(t.leaveDays.approved, true), gte(t.leaveDays.day, first), lte(t.leaveDays.day, last)));
    const refs = await loadRefs(tx);

    // A balance depends on a birth date, which a manager may not read. Only the number leaves this function.
    const ids = [...new Set(requests.map((request) => request.person.id))];
    const years = [...new Set(requests.map((request) => partsOf(request.start).year))];
    const balances = await throughHr(tx, scope, () => loadBalances(tx, scope.companyId, years, today(), ids));

    return requests.map((request) => {
      const team = departments.get(request.person.id);
      const others = new Set(
        away
          .filter((row) => row.day >= request.start && row.day <= request.end)
          .filter(
            (row) => row.employeeId !== request.person.id && team && departments.get(row.employeeId) === team,
          )
          .map((row) => row.employeeId),
      );
      return {
        ...request,
        alsoAway: [...others].flatMap((id) => refs.get(id) ?? []),
        // Waiting days are already taken out of the balance, so this is what stays after an approval.
        leftAfter: leaveRules[request.kind].usesBalance
          ? (balances.get(request.person.id)?.[partsOf(request.start).year]?.left ?? null)
          : null,
      };
    });
  });
}

/** How many requests wait for this person's answer, for the badge in the menu. */
export async function countWaiting(scope: Scope): Promise<number> {
  if (scope.role === 'employee') return 0;
  return inCompany(scope, async (tx) => {
    const rows = await tx
      .select({ employeeId: t.employees.id, managerId: t.employees.managerId })
      .from(t.leaveRequests)
      .innerJoin(t.employees, eq(t.employees.id, t.leaveRequests.employeeId))
      .where(isStillWaiting);
    return rows.filter((row) => can(scope, 'leave.decide', row)).length;
  });
}

export interface CalendarDay {
  day: IsoDate;
  /** Null when the viewer may know that the person is away, but not why. */
  kind: LeaveKind | null;
  approved: boolean;
}

export interface TeamCalendar {
  month: YearMonth;
  today: IsoDate;
  restDays: readonly number[];
  /** The holidays of this month, with their names. */
  holidays: { day: IsoDate; nameEn: string; nameAr: string; confirmed: boolean }[];
  /** Every holiday the company knows. Leave can run into the next month and over a holiday there. */
  daysOff: IsoDate[];
  /** Each person has every day of the requests that touch this month, so a long leave shows its real length. */
  departments: {
    id: string | null;
    nameEn: string;
    nameAr: string;
    people: { person: PersonRef; days: CalendarDay[] }[];
  }[];
}

export async function getTeamCalendar(scope: Scope, month: YearMonth): Promise<TeamCalendar> {
  return inCompany(scope, async (tx) => {
    const [from, to] = [firstDay(month), lastDay(month)];
    const { restDays, holidays: daysOff } = await loadCalendar(tx, scope.companyId);
    const holidays = await tx
      .select({
        day: t.holidays.day,
        nameEn: t.holidays.nameEn,
        nameAr: t.holidays.nameAr,
        confirmed: t.holidays.confirmed,
      })
      .from(t.holidays)
      .where(and(gte(t.holidays.day, from), lte(t.holidays.day, to)))
      .orderBy(t.holidays.day);
    const touching = tx
      .select({ id: t.leaveDays.requestId })
      .from(t.leaveDays)
      .where(and(gte(t.leaveDays.day, from), lte(t.leaveDays.day, to)));
    // Row-level security hides the request from colleagues. The left join then leaves `kind` empty.
    const days = await tx
      .select({
        employeeId: t.leaveDays.employeeId,
        day: t.leaveDays.day,
        approved: t.leaveDays.approved,
        kind: t.leaveRequests.kind,
      })
      .from(t.leaveDays)
      .leftJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
      .where(inArray(t.leaveDays.requestId, touching))
      .orderBy(t.leaveDays.day);
    const daysOf = Map.groupBy(days, (row) => row.employeeId);

    const people = await tx
      .select({
        id: t.employees.id,
        code: t.employees.code,
        departmentId: t.employees.departmentId,
        hireDate: t.employees.hireDate,
        endDate: t.employees.endDate,
      })
      .from(t.employees)
      .where(
        and(
          lte(t.employees.hireDate, to),
          or(sql`${t.employees.endDate} is null`, gte(t.employees.endDate, from)),
        ),
      )
      .orderBy(t.employees.code);
    const refs = await loadRefs(tx);
    const departments = await tx.select().from(t.departments).orderBy(t.departments.nameEn);
    const byDepartment = Map.groupBy(people, (row) => row.departmentId);
    const rowsOf = (id: string | null) =>
      (byDepartment.get(id) ?? []).flatMap(({ id: personId }) => {
        const person = refs.get(personId);
        return person
          ? { person, days: (daysOf.get(personId) ?? []).map(({ employeeId: _id, ...day }) => day) }
          : [];
      });
    return {
      month,
      today: today(),
      restDays,
      holidays,
      daysOff: [...daysOff],
      departments: [...departments, { id: null, nameEn: '', nameAr: '' }]
        .map(({ id, nameEn, nameAr }) => ({ id, nameEn, nameAr, people: rowsOf(id) }))
        .filter((department) => department.people.length > 0),
    };
  });
}

/** One person's requests, newest first. */
export async function listRequestsOf(
  scope: Scope,
  employeeId: string,
  limit = 50,
): Promise<LeaveRequestView[]> {
  return inCompany(scope, async (tx) => {
    insist(can(scope, 'person.balance', await findSubject(tx, employeeId)), 'notAllowed');
    const rows = await tx
      .select()
      .from(t.leaveRequests)
      .where(eq(t.leaveRequests.employeeId, employeeId))
      .orderBy(desc(t.leaveRequests.start), desc(t.leaveRequests.createdAt))
      .limit(limit);
    return viewRequests(tx, scope, rows, await loadCalendar(tx, scope.companyId));
  });
}

/** What was answered lately, and what is still ahead. For HR and managers. */
export async function listRecentRequests(scope: Scope, limit = 30): Promise<LeaveRequestView[]> {
  if (scope.role === 'employee') return [];
  return inCompany(scope, async (tx) => {
    const rows = await tx
      .select()
      .from(t.leaveRequests)
      .where(
        and(
          inArray(t.leaveRequests.status, ['approved', 'declined']),
          gte(t.leaveRequests.end, addDays(today(), -30)),
        ),
      )
      .orderBy(desc(t.leaveRequests.start), desc(t.leaveRequests.createdAt))
      .limit(limit);
    return viewRequests(tx, scope, rows, await loadCalendar(tx, scope.companyId));
  });
}

export interface PersonBalance {
  /** Hidden from a manager: the working can say that someone is over fifty or has a disability. */
  balance: LeaveBalance | null;
  left: number;
}

/** What someone has left this year. The person and HR also get the working behind it. */
export async function getBalance(
  scope: Scope,
  employeeId: string,
  year?: number,
): Promise<PersonBalance | null> {
  const asked = year ?? partsOf(today()).year;
  return inCompany(scope, async (tx) => {
    const subject = await findSubject(tx, employeeId);
    insist(can(scope, 'person.balance', subject), 'notAllowed');
    const all = await throughHr(tx, scope, () =>
      loadBalances(tx, scope.companyId, [asked], today(), [employeeId]),
    );
    const balance = all.get(employeeId)?.[asked];
    if (!balance) return null;
    return { left: balance.left, balance: can(scope, 'person.private', subject) ? balance : null };
  });
}

export interface BalanceRow {
  person: PersonRef;
  departmentId: string | null;
  balance: LeaveBalance;
}

/** Everyone's balance for one year, for HR. */
export async function listBalances(
  scope: Scope,
  year?: number,
): Promise<{ year: number; rows: BalanceRow[] }> {
  insist(can(scope, 'leave.adjust'), 'notAllowed');
  const asked = year ?? partsOf(today()).year;
  return inCompany(scope, async (tx) => {
    const balances = await loadBalances(tx, scope.companyId, [asked], today());
    const people = await tx
      .select({ id: t.employees.id, departmentId: t.employees.departmentId, endDate: t.employees.endDate })
      .from(t.employees)
      .orderBy(t.employees.code);
    const refs = await loadRefs(tx);
    return {
      year: asked,
      rows: people.flatMap(({ id, departmentId, endDate }) => {
        const person = refs.get(id);
        const balance = balances.get(id)?.[asked];
        return person && balance && (!endDate || endDate >= today()) ? { person, departmentId, balance } : [];
      }),
    };
  });
}

export interface RequestPage {
  person: PersonRef;
  /** Null when HR still has to fill in this person's details. */
  facts: RequestFacts | null;
  holidays: { day: IsoDate; nameEn: string; nameAr: string }[];
}

/** What the request form needs to answer while the person is still choosing dates. */
export async function getRequestPage(scope: Scope, employeeId: string): Promise<RequestPage> {
  return inCompany(scope, async (tx) => {
    insist(can(scope, 'leave.ask', await findSubject(tx, employeeId)), 'notAllowed');
    const person = (await loadRefs(tx)).get(employeeId);
    insist(person, 'notFound');
    return {
      person,
      facts: await loadRequestFacts(tx, scope, employeeId, today()),
      holidays: await tx
        .select({ day: t.holidays.day, nameEn: t.holidays.nameEn, nameAr: t.holidays.nameAr })
        .from(t.holidays),
    };
  });
}
