import 'server-only';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import { partsOf, type IsoDate } from '@/domain/date';
import { leaveBalance, noUse, type LeaveBalance } from '@/domain/leave/balance';
import { leaveEntitlement, type LeaveFacts } from '@/domain/leave/entitlement';
import { leaveRules, type LeaveKind } from '@/domain/leave/kinds';
import type { RequestFacts, WorkCalendar } from '@/domain/leave/request';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';
import { insist } from '../refusal';

export async function loadCalendar(
  tx: Transaction,
  companyId: string,
): Promise<WorkCalendar & { extraDays: number }> {
  const [company] = await tx.select().from(t.companies).where(eq(t.companies.id, companyId));
  insist(company, 'notFound');
  const holidays = await tx.select({ day: t.holidays.day }).from(t.holidays);
  return {
    restDays: company.restDays,
    holidays: new Set(holidays.map((holiday) => holiday.day)),
    extraDays: company.extraLeaveDays,
  };
}

/** The facts that annual leave depends on. Only HR's eyes can read them all, see `throughHr`. */
export async function loadLeaveFacts(
  tx: Transaction,
  companyExtraDays: number,
  employeeIds?: readonly string[],
): Promise<Map<string, LeaveFacts & { gender: 'female' | 'male' }>> {
  const rows = await tx
    .select({
      id: t.employees.id,
      hireDate: t.employees.hireDate,
      endDate: t.employees.endDate,
      birthDate: t.employeePrivate.birthDate,
      gender: t.employeePrivate.gender,
      priorServiceMonths: t.employeePrivate.priorServiceMonths,
      hasDisability: t.employeePrivate.hasDisability,
      hazardousWork: t.employeePrivate.hazardousWork,
    })
    .from(t.employees)
    .innerJoin(t.employeePrivate, eq(t.employeePrivate.employeeId, t.employees.id))
    .where(employeeIds ? inArray(t.employees.id, [...employeeIds]) : undefined);
  return new Map(rows.map(({ id, ...facts }) => [id, { ...facts, companyExtraDays }]));
}

const balanceKinds = Object.entries(leaveRules)
  .filter(([, rule]) => rule.usesBalance)
  .map(([kind]) => kind as LeaveKind);

/** Leave balances for some people, or for everyone, in some years. */
export async function loadBalances(
  tx: Transaction,
  companyId: string,
  years: readonly number[],
  today: IsoDate,
  employeeIds?: readonly string[],
): Promise<Map<string, Record<number, LeaveBalance>>> {
  const { extraDays } = await loadCalendar(tx, companyId);
  const facts = await loadLeaveFacts(tx, extraDays, employeeIds);
  const year = sql<number>`extract(year from ${t.leaveDays.day})::int`;

  const used = await tx
    .select({
      employeeId: t.leaveDays.employeeId,
      year,
      taken: sql<number>`count(*) filter (where ${t.leaveRequests.status} = 'approved' and ${t.leaveDays.day} <= ${today})::int`,
      planned: sql<number>`count(*) filter (where ${t.leaveRequests.status} = 'approved' and ${t.leaveDays.day} > ${today})::int`,
      waiting: sql<number>`count(*) filter (where ${t.leaveRequests.status} = 'waiting')::int`,
    })
    .from(t.leaveDays)
    .innerJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
    .innerJoin(t.employees, eq(t.employees.id, t.leaveDays.employeeId))
    .where(
      and(
        inArray(t.leaveRequests.kind, balanceKinds),
        inArray(year, [...years]),
        // Leave that was booked before a last day was set cannot be taken any more, so it costs nothing.
        sql`${t.leaveDays.day} <= coalesce(${t.employees.endDate}, 'infinity')`,
        employeeIds ? inArray(t.leaveDays.employeeId, [...employeeIds]) : undefined,
      ),
    )
    .groupBy(t.leaveDays.employeeId, year);

  const adjusted = await tx
    .select({
      employeeId: t.leaveAdjustments.employeeId,
      year: t.leaveAdjustments.year,
      kind: t.leaveAdjustments.kind,
      days: sql<number>`sum(${t.leaveAdjustments.days})::int`,
    })
    .from(t.leaveAdjustments)
    .where(inArray(t.leaveAdjustments.year, [...years]))
    .groupBy(t.leaveAdjustments.employeeId, t.leaveAdjustments.year, t.leaveAdjustments.kind);

  const key = (id: string, y: number) => `${id}:${y}`;
  const usedBy = new Map(used.map((row) => [key(row.employeeId, row.year), row]));
  const adjustedBy = new Map(
    adjusted.map((row) => [`${key(row.employeeId, row.year)}:${row.kind}`, row.days]),
  );

  return new Map(
    [...facts].map(([id, person]) => [
      id,
      Object.fromEntries(
        years.map((y) => {
          const row = usedBy.get(key(id, y));
          return [
            y,
            leaveBalance(leaveEntitlement(person, y), {
              ...noUse,
              carriedOver: adjustedBy.get(`${key(id, y)}:carriedOver`) ?? 0,
              adjusted: adjustedBy.get(`${key(id, y)}:manual`) ?? 0,
              taken: row?.taken ?? 0,
              planned: row?.planned ?? 0,
              waiting: row?.waiting ?? 0,
            }),
          ];
        }),
      ),
    ]),
  );
}

/**
 * Everything `reviewRequest` needs. The browser gets the same object, to answer while the person chooses.
 * Null for someone whose birthday and gender are not filled in yet: without them the law cannot be applied.
 */
export async function loadRequestFacts(
  tx: Transaction,
  scope: Scope,
  employeeId: string,
  today: IsoDate,
): Promise<RequestFacts | null> {
  const { year } = partsOf(today);
  // Last year too: in January, someone still writes down the leave of December.
  const years = [year - 1, year, year + 1];
  const { extraDays, ...calendar } = await loadCalendar(tx, scope.companyId);
  const person = (await loadLeaveFacts(tx, extraDays, [employeeId])).get(employeeId);
  if (!person) return null;
  const balances =
    (await loadBalances(tx, scope.companyId, years, today, [employeeId])).get(employeeId) ?? {};

  const booked = await tx
    .select({ day: t.leaveDays.day, kind: t.leaveRequests.kind })
    .from(t.leaveDays)
    .innerJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
    .where(eq(t.leaveDays.employeeId, employeeId));
  const casualUsed: Record<number, number> = {};
  for (const { day, kind } of booked) {
    if (kind !== 'casual') continue;
    const y = partsOf(day).year;
    casualUsed[y] = (casualUsed[y] ?? 0) + 1;
  }

  const times = await tx
    .select({ kind: t.leaveRequests.kind, times: sql<number>`count(*)::int` })
    .from(t.leaveRequests)
    .where(
      and(
        eq(t.leaveRequests.employeeId, employeeId),
        inArray(t.leaveRequests.kind, ['maternity', 'birth', 'hajj']),
        ne(t.leaveRequests.status, 'declined'),
        ne(t.leaveRequests.status, 'cancelled'),
      ),
    )
    .groupBy(t.leaveRequests.kind);

  return {
    today,
    person,
    calendar,
    balanceLeft: Object.fromEntries(years.map((y) => [y, balances[y]?.left ?? 0])),
    casualUsed,
    timesTaken: Object.fromEntries(times.map((row) => [row.kind, row.times])),
    booked: new Set(booked.map((row) => row.day)),
  };
}
