import 'server-only';
import { and, eq, gte, inArray, isNull, lte, or } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { makeDate, partsOf, type IsoDate, type YearMonth } from '@/domain/date';
import { fileItems, findDeadlines, lastRaiseOf, type Deadline } from '@/domain/deadlines/find';
import { longestRest } from '@/domain/leave/rest';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { loadCalendar } from '../leave/facts';
import { loadSchedule } from '../payroll/books';
import { loadRefs, type PersonRef } from '../people/refs';
import { insist } from '../refusal';

export interface DeadlineView extends Deadline {
  person: PersonRef;
}

/** What the law expects HR to act on, for everyone or for one person. Reads pay, so only HR can call it. */
export async function loadDeadlines(
  tx: Transaction,
  companyId: string,
  now: IsoDate,
  employeeId?: string,
): Promise<DeadlineView[]> {
  const people = await tx
    .select()
    .from(t.employees)
    .where(
      and(
        employeeId ? eq(t.employees.id, employeeId) : undefined,
        lte(t.employees.hireDate, now),
        or(isNull(t.employees.endDate), gte(t.employees.endDate, now)),
      ),
    );
  const ids = people.map((person) => person.id);
  if (ids.length === 0) return [];

  const salaries = await tx.select().from(t.salaries).where(inArray(t.salaries.employeeId, ids));
  const receipts = await tx.select().from(t.fileReceipts).where(inArray(t.fileReceipts.employeeId, ids));
  const { year } = partsOf(now);
  const rest = await tx
    .select({ employeeId: t.leaveDays.employeeId, day: t.leaveDays.day })
    .from(t.leaveDays)
    .innerJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
    .where(
      and(
        inArray(t.leaveDays.employeeId, ids),
        eq(t.leaveDays.approved, true),
        inArray(t.leaveRequests.kind, ['annual', 'casual']),
        gte(t.leaveDays.day, makeDate(year, 1, 1)),
        lte(t.leaveDays.day, makeDate(year, 12, 31)),
      ),
    );
  const calendar = await loadCalendar(tx, companyId);
  const refs = await loadRefs(tx);
  const salariesOf = Map.groupBy(salaries, (row) => row.employeeId);
  const restOf = Map.groupBy(rest, (row) => row.employeeId);

  const found = findDeadlines(
    people.map((person) => {
      const own = salariesOf.get(person.id) ?? [];
      const days = (restOf.get(person.id) ?? []).map((row) => row.day);
      const received = new Set(receipts.filter((row) => row.employeeId === person.id).map((row) => row.item));
      return {
        employeeId: person.id,
        hireDate: person.hireDate,
        endDate: person.endDate,
        probationEnd: person.probationEnd,
        contractEnd: person.contractEnd,
        salaries: own,
        lastRaise: lastRaiseOf(own, now),
        rest: { days: days.length, longestRun: longestRest(days, calendar) },
        missingFile: fileItems.filter((item) => !received.has(item)),
      };
    }),
    now,
  );
  return found.flatMap((deadline) => {
    const person = refs.get(deadline.employeeId);
    return person ? { ...deadline, person } : [];
  });
}

export interface DeadlinePage {
  deadlines: DeadlineView[];
  today: IsoDate;
  /** The first month whose pay can still change. */
  openMonth: YearMonth;
}

export async function getDeadlinePage(scope: Scope): Promise<DeadlinePage> {
  insist(can(scope, 'deadlines.read'), 'notAllowed');
  return inCompany(scope, async (tx) => {
    const now = today();
    const { schedule } = await loadSchedule(tx, scope.companyId, now);
    return { deadlines: await loadDeadlines(tx, scope.companyId, now), today: now, openMonth: schedule.open };
  });
}
