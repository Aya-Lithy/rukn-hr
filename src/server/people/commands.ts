import 'server-only';
import { and, eq, inArray, max, sql } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { addDays, addMonths, maxDate, monthOf, monthsCompleted, type IsoDate } from '@/domain/date';
import { fileItems, type FileItem } from '@/domain/deadlines/find';
import { rulesFor } from '@/domain/law/rules';
import { clamp, LARGEST_AMOUNT, type Money } from '@/domain/money';
import { monthlyPay, salaryOn } from '@/domain/payroll/month';
import { isOldEnough, PROBATION_MONTHS, probationEnd } from '@/domain/people/employment';
import { readNationalId, type Governorate } from '@/domain/people/national-id';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import { isDuplicate } from '../db/errors';
import { lockAccess, lockPayroll } from '../db/locks';
import * as t from '../db/schema';
import type { SalaryReason } from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { record } from '../history/record';
import { insistOpen } from '../payroll/commands';
import { insist, Refusal } from '../refusal';
import { findSubject } from './refs';

export interface PersonDetails {
  nameEn: string;
  nameAr: string;
  jobEn: string;
  jobAr: string;
  departmentId: string | null;
  /** Creates a department, for a company that has none yet. */
  newDepartment: string | null;
  managerId: string | null;
  hireDate: IsoDate;
  contractEnd: IsoDate | null;
  nationalId: string | null;
  birthDate: IsoDate;
  gender: 'female' | 'male';
  governorate: Governorate | null;
  phone: string | null;
  priorServiceMonths: number;
  hasDisability: boolean;
  hazardousWork: boolean;
}

export interface Pay {
  basic: Money;
  allowances: Money;
}

/** Runs HR work, and turns "this ID already exists" from the database into an answer for the form. */
async function asHrOf<T>(scope: Scope, work: (tx: Transaction) => Promise<T>): Promise<T> {
  insist(can(scope, 'people.edit'), 'notAllowed');
  try {
    return await inCompany(scope, work, 'write');
  } catch (error) {
    if (isDuplicate(error)) throw new Refusal('idTaken');
    throw error;
  }
}

/** One spelling is enough. The other language then shows the same name. */
const bothLanguages = (en: string, ar: string): { en: string; ar: string } => {
  const [a, b] = [en.trim(), ar.trim()];
  insist(a || b, 'invalid');
  return { en: a || b, ar: b || a };
};

async function resolveDepartment(
  tx: Transaction,
  companyId: string,
  details: PersonDetails,
): Promise<string | null> {
  const name = details.newDepartment?.trim();
  if (!name) return details.departmentId;
  const [created] = await tx
    .insert(t.departments)
    .values({ companyId, nameEn: name, nameAr: name })
    .returning({ id: t.departments.id });
  return created?.id ?? null;
}

/** Follows the managers upwards. Someone cannot end up as their own manager's manager. */
async function insistNoCircle(tx: Transaction, employeeId: string, managerId: string | null): Promise<void> {
  const managers = new Map(
    (await tx.select({ id: t.employees.id, managerId: t.employees.managerId }).from(t.employees)).map((r) => [
      r.id,
      r.managerId,
    ]),
  );
  const seen = new Set([employeeId]);
  for (let above = managerId; above; above = managers.get(above) ?? null) {
    insist(!seen.has(above), 'invalid');
    seen.add(above);
  }
}

function insistLegalPay(pay: Pay, from: IsoDate): void {
  const total = pay.basic + pay.allowances;
  insist(pay.basic > 0 && pay.allowances >= 0 && total <= LARGEST_AMOUNT, 'invalid');
  insist(total >= rulesFor(monthOf(from)).minimumWage, 'belowMinimumWage');
}

/** With a national ID, the birthday and the rest come from the number itself, whatever the form says. */
function privateRow(details: PersonDetails) {
  const read = details.nationalId === null ? null : readNationalId(details.nationalId);
  if (read && !read.ok) throw new Refusal('invalid');
  const { birthDate, gender, governorate } = read ? read.id : details;
  insist(birthDate >= '1900-01-01', 'invalid');
  insist(isOldEnough(birthDate, details.hireDate), 'tooYoung');
  return {
    nationalId: read && read.id.value,
    birthDate,
    gender,
    governorate,
    phone: details.phone?.trim() || null,
    priorServiceMonths: details.priorServiceMonths,
    hasDisability: details.hasDisability,
    hazardousWork: details.hazardousWork,
  };
}

const publicRow = (details: PersonDetails) => {
  const name = bothLanguages(details.nameEn, details.nameAr);
  const job = bothLanguages(details.jobEn, details.jobAr);
  insist(!details.contractEnd || details.contractEnd >= details.hireDate, 'invalid');
  return {
    nameEn: name.en,
    nameAr: name.ar,
    jobEn: job.en,
    jobAr: job.ar,
    managerId: details.managerId,
    hireDate: details.hireDate,
    contractEnd: details.contractEnd,
  };
};

export async function addPerson(
  scope: Scope,
  details: PersonDetails,
  /** Months on probation, from 0 to 3. The law allows three. */
  probation: number,
  pay: Pay,
): Promise<{ id: string }> {
  insist(probation >= 0 && probation <= PROBATION_MONTHS && Number.isInteger(probation), 'invalid');
  return asHrOf(scope, async (tx) => {
    const { companyId } = scope;
    // Today's minimum counts for someone who was hired years ago and is only added now.
    insistLegalPay(pay, details.hireDate > today() ? details.hireDate : today());
    await lockPayroll(tx, companyId);
    const [last] = await tx.select({ code: max(t.employees.code) }).from(t.employees);
    const [person] = await tx
      .insert(t.employees)
      .values({
        companyId,
        code: (last?.code ?? 0) + 1,
        ...publicRow(details),
        departmentId: await resolveDepartment(tx, companyId, details),
        probationEnd: probationEnd(details.hireDate, probation),
      })
      .returning({ id: t.employees.id });
    insist(person, 'invalid');
    const employeeId = person.id;
    await tx.insert(t.employeePrivate).values({ companyId, employeeId, ...privateRow(details) });
    await tx
      .insert(t.salaries)
      .values({ companyId, employeeId, from: details.hireDate, ...pay, reason: 'hired' });
    await record(tx, scope, 'person.added', { subjectId: employeeId });
    return { id: employeeId };
  });
}

/**
 * Pay that started with the job still starts with it after the first day was corrected to an earlier one.
 * Without this, the person would be missing from the payroll of the days in between, and nobody would notice.
 *
 * A first day that moves later leaves the pay where it is. The pay is still in force then.
 */
async function startPayEarlier(
  tx: Transaction,
  employeeId: string,
  oldDay: IsoDate,
  newDay: IsoDate,
): Promise<void> {
  const [first] = await tx
    .select({ id: t.salaries.id, from: t.salaries.from })
    .from(t.salaries)
    .where(eq(t.salaries.employeeId, employeeId))
    .orderBy(t.salaries.from)
    .limit(1);
  // An owner can work for years before their pay is in Rukn. That pay did not start with the job.
  if (!first || first.from > oldDay || first.from <= newDay) return;
  await tx.update(t.salaries).set({ from: newDay }).where(eq(t.salaries.id, first.id));
}

/** Keeps the length of a probation when the first day moves. */
function moveProbation(end: IsoDate | null, oldDay: IsoDate, newDay: IsoDate): IsoDate | null {
  if (!end) return null;
  return probationEnd(newDay, clamp(monthsCompleted(oldDay, addDays(end, 1)), 1, PROBATION_MONTHS));
}

export async function editPerson(scope: Scope, employeeId: string, details: PersonDetails): Promise<void> {
  await asHrOf(scope, async (tx) => {
    const { companyId } = scope;
    const { hireDate } = details;
    await lockPayroll(tx, companyId);
    const [before] = await tx.select().from(t.employees).where(eq(t.employees.id, employeeId));
    insist(before, 'notFound');
    insist(!before.endDate || hireDate <= before.endDate, 'invalid');
    await insistNoCircle(tx, employeeId, details.managerId);
    await tx
      .update(t.employees)
      .set({
        ...publicRow(details),
        departmentId: await resolveDepartment(tx, companyId, details),
        ...(hireDate !== before.hireDate && {
          probationEnd: moveProbation(before.probationEnd, before.hireDate, hireDate),
        }),
      })
      .where(eq(t.employees.id, employeeId));
    await startPayEarlier(tx, employeeId, before.hireDate, hireDate);
    const row = privateRow(details);
    await tx
      .insert(t.employeePrivate)
      .values({ companyId, employeeId, ...row })
      .onConflictDoUpdate({ target: t.employeePrivate.employeeId, set: row });
    await record(tx, scope, 'person.updated', { subjectId: employeeId });
  });
}

/** Two changes from the same day are one row. A raise stays a raise when a slip in it is corrected afterwards. */
const laterReason = sql`case when ${t.salaries.reason} = 'correction' then excluded.reason else ${t.salaries.reason} end`;

/**
 * Changes someone's pay from a given day. The old pay stays, so old months still explain themselves.
 *
 * `undo` is what `undoPayChange` needs to take it back. It is empty when nothing older stands behind the
 * change: for the first pay of someone, or a second change on the same day.
 */
export async function changePay(
  scope: Scope,
  employeeId: string,
  change: Pay & { from: IsoDate; reason: Exclude<SalaryReason, 'hired'> },
): Promise<{ undo: string[] }> {
  return asHrOf(scope, async (tx) => {
    const { companyId } = scope;
    const { basic, allowances, reason } = change;
    await lockPayroll(tx, companyId);
    const [person] = await tx
      .select({ hireDate: t.employees.hireDate })
      .from(t.employees)
      .where(eq(t.employees.id, employeeId));
    insist(person, 'notFound');
    // The form speaks of months. In the month someone starts, "from this month" means from their first day.
    const from = maxDate(change.from, person.hireDate);
    insistLegalPay(change, from);
    await insistOpen(tx, companyId, monthOf(from));
    const existing = await tx.select().from(t.salaries).where(eq(t.salaries.employeeId, employeeId));
    const before = salaryOn(existing, from);
    // A "raise" that changes nothing would hide that a yearly raise is still due.
    if (before) {
      insist(before.basic !== basic || before.allowances !== allowances, 'invalid');
      insist(reason !== 'raise' || basic + allowances > monthlyPay(before), 'invalid');
    }
    const [row] = await tx
      .insert(t.salaries)
      .values({
        companyId,
        employeeId,
        from,
        basic,
        allowances,
        insuranceWage: before?.insuranceWage ?? null,
        reason: before ? reason : 'hired',
      })
      .onConflictDoUpdate({
        target: [t.salaries.employeeId, t.salaries.from],
        set: { basic, allowances, reason: laterReason },
      })
      .returning({ id: t.salaries.id });
    insist(row, 'invalid');
    await record(tx, scope, 'pay.changed', {
      subjectId: employeeId,
      details: { from, pay: basic + allowances, before: before ? monthlyPay(before) : 0, reason },
    });
    return { undo: before && before.from !== from ? [row.id] : [] };
  });
}

/**
 * Lifts everyone who would be under the legal minimum on a given day up to exactly that minimum. The
 * allowances stay, and the basic pay carries the difference.
 */
export async function raiseToMinimum(
  scope: Scope,
  from: IsoDate,
): Promise<{ people: number; undo: string[] }> {
  return asHrOf(scope, async (tx) => {
    const { companyId } = scope;
    const minimum = rulesFor(monthOf(from)).minimumWage;
    await lockPayroll(tx, companyId);
    await insistOpen(tx, companyId, monthOf(from));
    const salaries = Map.groupBy(await tx.select().from(t.salaries), (row) => row.employeeId);
    const people = await tx.select({ id: t.employees.id, endDate: t.employees.endDate }).from(t.employees);
    const raises = people.flatMap(({ id: employeeId, endDate }) => {
      const before = salaryOn(salaries.get(employeeId) ?? [], from);
      if (!before || (endDate && endDate < from) || monthlyPay(before) >= minimum) return [];
      const { allowances, insuranceWage } = before;
      return {
        companyId,
        employeeId,
        from,
        basic: minimum - allowances,
        allowances,
        insuranceWage,
        reason: 'minimumWage' as const,
        before,
      };
    });
    if (raises.length === 0) return { people: 0, undo: [] };
    const rows = await tx
      .insert(t.salaries)
      .values(raises.map(({ before: _before, ...row }) => row))
      .onConflictDoUpdate({
        target: [t.salaries.employeeId, t.salaries.from],
        set: { basic: sql`excluded.basic`, reason: laterReason },
      })
      .returning({ id: t.salaries.id });
    for (const { employeeId, before } of raises) {
      await record(tx, scope, 'pay.changed', {
        subjectId: employeeId,
        details: { from, pay: minimum, before: monthlyPay(before), reason: 'minimumWage' },
      });
    }
    const canUndo = raises.every(({ before }) => before.from !== from);
    return { people: raises.length, undo: canUndo ? rows.map((row) => row.id) : [] };
  });
}

/** Takes back a change of pay that no approved month has used yet, for the Undo button. */
export async function undoPayChange(scope: Scope, salaryIds: readonly string[]): Promise<void> {
  await asHrOf(scope, async (tx) => {
    await lockPayroll(tx, scope.companyId);
    const rows = await tx
      .select()
      .from(t.salaries)
      .where(inArray(t.salaries.id, [...salaryIds]));
    insist(rows.length === salaryIds.length && rows.length > 0, 'notFound');
    for (const row of rows) {
      insist(row.reason !== 'hired', 'notAllowed');
      await insistOpen(tx, scope.companyId, monthOf(row.from));
      await record(tx, scope, 'pay.changeUndone', { subjectId: row.employeeId, details: { from: row.from } });
    }
    await tx.delete(t.salaries).where(inArray(t.salaries.id, [...salaryIds]));
  });
}

/** Ends probation. HR has decided to keep the person. */
export async function confirmPerson(scope: Scope, employeeId: string): Promise<void> {
  await asHrOf(scope, async (tx) => {
    const [row] = await tx
      .update(t.employees)
      .set({ probationEnd: null })
      .where(eq(t.employees.id, employeeId))
      .returning({ id: t.employees.id });
    insist(row, 'notFound');
    await record(tx, scope, 'person.confirmed', { subjectId: employeeId });
  });
}

/** Gives a contract a new last day, or none at all, which makes it open-ended. */
export async function renewContract(scope: Scope, employeeId: string, until: IsoDate | null): Promise<void> {
  insist(until === null || until > today(), 'invalid');
  await asHrOf(scope, async (tx) => {
    const [row] = await tx
      .update(t.employees)
      .set({ contractEnd: until })
      .where(eq(t.employees.id, employeeId))
      .returning({ id: t.employees.id });
    insist(row, 'notFound');
    await record(tx, scope, until ? 'person.contractRenewed' : 'person.contractOpen', {
      subjectId: employeeId,
      details: until ? { until } : {},
    });
  });
}

/**
 * Puts back the end of a probation or of a contract, for the Undo button. Unlike a renewal it may give a day
 * that has passed, because that is what stood there before.
 */
export async function putBack(
  scope: Scope,
  employeeId: string,
  before: { probationEnd: IsoDate } | { contractEnd: IsoDate },
): Promise<void> {
  await asHrOf(scope, async (tx) => {
    const [person] = await tx.select().from(t.employees).where(eq(t.employees.id, employeeId));
    insist(person, 'notFound');
    if ('probationEnd' in before)
      insist(before.probationEnd < addMonths(person.hireDate, PROBATION_MONTHS), 'invalid');
    else insist(before.contractEnd >= person.hireDate, 'invalid');
    await tx.update(t.employees).set(before).where(eq(t.employees.id, employeeId));
    await record(tx, scope, 'person.changeUndone', { subjectId: employeeId });
  });
}

export async function setFileItem(
  scope: Scope,
  employeeId: string,
  item: FileItem,
  received: boolean,
): Promise<void> {
  insist(fileItems.includes(item), 'invalid');
  await asHrOf(scope, async (tx) => {
    await findSubject(tx, employeeId);
    if (received) {
      await tx
        .insert(t.fileReceipts)
        .values({ companyId: scope.companyId, employeeId, item, receivedOn: today() })
        .onConflictDoNothing();
      await record(tx, scope, 'person.fileReceived', { subjectId: employeeId, details: { item } });
    } else {
      const gone = await tx
        .delete(t.fileReceipts)
        .where(and(eq(t.fileReceipts.employeeId, employeeId), eq(t.fileReceipts.item, item)))
        .returning({ item: t.fileReceipts.item });
      if (gone.length > 0)
        await record(tx, scope, 'person.fileTakenBack', { subjectId: employeeId, details: { item } });
    }
  });
}

/** The last HR account of a company cannot get a last day at work: nobody would be left who can take it back. */
async function insistHrStays(tx: Transaction, companyId: string, employeeId: string): Promise<void> {
  await lockAccess(tx, companyId);
  // The role of the app cannot read accounts, so the database answers this one question for it.
  const { rows } = (await tx.execute(sql`select app.is_last_hr(${employeeId}) as last`)) as {
    rows: { last: boolean }[];
  };
  insist(rows[0]?.last === false, 'lastAdmin');
}

/** Sets the last day at work. The person stays in old payrolls and in the history. */
export async function setLastDay(scope: Scope, employeeId: string, endDate: IsoDate | null): Promise<void> {
  insist(employeeId !== scope.employeeId, 'notAllowed');
  await asHrOf(scope, async (tx) => {
    const { companyId } = scope;
    await lockPayroll(tx, companyId);
    const [person] = await tx.select().from(t.employees).where(eq(t.employees.id, employeeId));
    insist(person, 'notFound');
    insist(!endDate || endDate >= person.hireDate, 'invalid');
    if (endDate) {
      await insistOpen(tx, companyId, monthOf(endDate));
      await insistHrStays(tx, companyId, employeeId);
    }
    // The month of the old last day may be approved, with pay up to that day only. That cannot change any more.
    if (person.endDate) await insistOpen(tx, companyId, monthOf(person.endDate));
    await tx.update(t.employees).set({ endDate }).where(eq(t.employees.id, employeeId));
    await record(tx, scope, endDate ? 'person.left' : 'person.returned', {
      subjectId: employeeId,
      details: endDate ? { date: endDate } : {},
    });
  });
}
