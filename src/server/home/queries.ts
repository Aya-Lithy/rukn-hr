import 'server-only';
import { and, eq, gte, lte } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import {
  addDays,
  daysBetween,
  firstDay,
  makeDate,
  monthOf,
  partsOf,
  type IsoDate,
  type YearMonth,
} from '@/domain/date';
import { leaveEntitlement, sixMonthsOn, type LeaveSegment } from '@/domain/leave/entitlement';
import type { LeaveKind } from '@/domain/leave/kinds';
import { groupHolidays } from '@/domain/law/holidays';
import {
  compareRules,
  isReviewed,
  REVIEWED_THROUGH,
  ruleBook,
  rulesFor,
  type RuleChange,
} from '@/domain/law/rules';
import { sum, type Money } from '@/domain/money';
import { ruleEffect } from '@/domain/payroll/change';
import { previousMonth, totalsOf } from '@/domain/payroll/month';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { loadDeadlines, type DeadlineView } from '../deadlines/queries';
import { loadCalendar, loadLeaveFacts } from '../leave/facts';
import { listWaiting, type WaitingRequest } from '../leave/queries';
import { loadPayroll, type Payroll } from '../payroll/books';
import { loadAway } from '../people/queries';
import { loadRefs, type PersonRef } from '../people/refs';
import { insist } from '../refusal';

export interface AwayPerson {
  person: PersonRef;
  until: IsoDate;
  kind: LeaveKind | null;
}

export interface HolidayAhead {
  from: IsoDate;
  to: IsoDate;
  nameEn: string;
  nameAr: string;
  confirmed: boolean;
  /** Days from today. */
  inDays: number;
}

export interface LawChange {
  from: IsoDate;
  /** True once the new rules are in force. */
  started: boolean;
  changes: RuleChange[];
  /** People whose pay would be under the new legal minimum. */
  belowMinimum: { person: PersonRef; pay: Money; missing: Money }[];
  /** From when their pay can still be raised: the start of the rules, or the first month that is still open. */
  raiseFrom: IsoDate;
  /** What the insurance change alone does in one month. */
  insurance: { people: number; employees: Money; company: Money };
}

export interface HrHome {
  today: IsoDate;
  lawChange: LawChange | null;
  waiting: WaitingRequest[];
  deadlines: DeadlineView[];
  payroll: {
    month: YearMonth;
    ready: boolean;
    readyOn: IsoDate;
    people: number;
    net: Money;
    /** People whose pay is not last month's. Null in the first month, which has none before it. */
    changed: number | null;
  };
  away: AwayPerson[];
  holidays: HolidayAhead[];
  /** What a new company still has to do. Null once it is up and running. */
  firstSteps: { details: boolean; people: boolean; holidays: boolean } | null;
  /** The last reviewed month, when the rule book is about to run out. */
  rulesEnd: YearMonth | null;
}

const LAW_AHEAD_DAYS = 60;
const LAW_BEHIND_DAYS = 31;

/** The change of rules that matters now: one that starts soon, or one that has just started. */
function nearestRuleChange(now: IsoDate): { month: YearMonth; from: IsoDate } | null {
  for (const { from } of ruleBook.slice(1)) {
    const day: IsoDate = `${from}-01` as IsoDate;
    const ahead = daysBetween(now, day);
    if (ahead <= LAW_AHEAD_DAYS && ahead >= -LAW_BEHIND_DAYS) return { month: from, from: day };
  }
  return null;
}

function findLawChange(payroll: Payroll, refs: Map<string, PersonRef>, now: IsoDate): LawChange | null {
  const change = nearestRuleChange(now);
  if (!change) return null;
  const before = rulesFor(previousMonth(change.month));
  const after = rulesFor(change.month);
  // An approved month is closed, so pay in it can neither be too low any more nor be raised.
  const { open } = payroll.schedule;
  const raiseMonth = change.month > open ? change.month : open;
  const { minimumWage } = rulesFor(raiseMonth);
  const effects: { net: Money; company: Money }[] = [];
  const belowMinimum: LawChange['belowMinimum'] = [];
  for (const [id, book] of payroll.books) {
    const pay = book.pay(change.month);
    if (pay) effects.push(ruleEffect(pay.input, before, after));
    const toRaise = book.pay(raiseMonth);
    const person = refs.get(id);
    if (!toRaise || !person) continue;
    const monthly = toRaise.input.basic + toRaise.input.allowances;
    if (monthly < minimumWage) belowMinimum.push({ person, pay: monthly, missing: minimumWage - monthly });
  }
  return {
    from: change.from,
    started: change.from <= now,
    changes: compareRules(before, after),
    belowMinimum: belowMinimum.sort((a, b) => b.missing - a.missing),
    raiseFrom: firstDay(raiseMonth),
    insurance: {
      people: effects.filter((effect) => effect.net !== 0).length,
      employees: sum(effects.map((effect) => effect.net)),
      company: sum(effects.map((effect) => effect.company)),
    },
  };
}

async function holidaysAhead(tx: Transaction, now: IsoDate, most: number): Promise<HolidayAhead[]> {
  const days = await tx
    .select({
      day: t.holidays.day,
      nameEn: t.holidays.nameEn,
      nameAr: t.holidays.nameAr,
      confirmed: t.holidays.confirmed,
    })
    .from(t.holidays)
    .where(gte(t.holidays.day, now))
    .orderBy(t.holidays.day)
    .limit(most * 6);
  return groupHolidays(days)
    .slice(0, most)
    .flatMap(({ from, to, days: [first] }) =>
      first ? { ...first, from, to, inDays: daysBetween(now, from) } : [],
    );
}

const awayNow = async (tx: Transaction, now: IsoDate, refs: Map<string, PersonRef>): Promise<AwayPerson[]> =>
  [...(await loadAway(tx, now))].flatMap(([id, away]) => {
    const person = refs.get(id);
    return person ? { person, ...away } : [];
  });

export async function getHrHome(scope: Scope): Promise<HrHome> {
  insist(can(scope, 'deadlines.read'), 'notAllowed');
  const now = today();
  const waiting = await listWaiting(scope);
  return inCompany(scope, async (tx) => {
    const refs = await loadRefs(tx);
    const payroll = await loadPayroll(tx, scope.companyId, now);
    const { open, ready, readyOn } = payroll.schedule;
    const rows = [...payroll.books.values()].flatMap((book) => book.withChange(open) ?? []);
    const totals = totalsOf(rows.map((row) => row.slip));
    const details = await tx.select({ id: t.employeePrivate.employeeId }).from(t.employeePrivate).limit(2);
    const holidays = await holidaysAhead(tx, now, 3);
    const isNew = payroll.approvals.size === 0;
    return {
      today: now,
      lawChange: totals.people > 0 ? findLawChange(payroll, refs, now) : null,
      waiting,
      deadlines: await loadDeadlines(tx, scope.companyId, now),
      payroll: {
        month: open,
        ready,
        readyOn,
        people: totals.people,
        net: totals.net,
        changed:
          open > payroll.firstMonth
            ? rows.filter((row) => !row.change || row.change.steps.length > 0).length
            : null,
      },
      away: await awayNow(tx, now, refs),
      holidays,
      firstSteps: isNew
        ? { details: details.length > 0, people: refs.size > 1, holidays: holidays.some((h) => h.confirmed) }
        : null,
      rulesEnd: isReviewed(monthOf(addDays(now, LAW_AHEAD_DAYS))) ? null : REVIEWED_THROUGH,
    };
  });
}

export interface YearDay {
  day: IsoDate;
  kind: LeaveKind;
  approved: boolean;
}

/** One person's year, for the year bar: what they earn, and where their days go. */
export interface PersonYear {
  year: number;
  today: IsoDate;
  hireDate: IsoDate;
  /** The first day the law lets this person use annual leave. */
  leaveFrom: IsoDate;
  segments: readonly LeaveSegment[];
  days: YearDay[];
  holidays: { day: IsoDate; nameEn: string; nameAr: string; confirmed: boolean }[];
  restDays: readonly number[];
}

export async function getPersonYear(scope: Scope, employeeId: string): Promise<PersonYear | null> {
  return inCompany(scope, async (tx) => {
    const now = today();
    const { year } = partsOf(now);
    const { extraDays, restDays } = await loadCalendar(tx, scope.companyId);
    // Row-level security returns nothing here for a colleague, so there is nothing to leak.
    const facts = (await loadLeaveFacts(tx, extraDays, [employeeId])).get(employeeId);
    if (!facts) return null;
    const [from, to] = [makeDate(year, 1, 1), makeDate(year, 12, 31)];
    const days = await tx
      .select({ day: t.leaveDays.day, kind: t.leaveRequests.kind, approved: t.leaveDays.approved })
      .from(t.leaveDays)
      .innerJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
      .where(
        and(eq(t.leaveDays.employeeId, employeeId), gte(t.leaveDays.day, from), lte(t.leaveDays.day, to)),
      )
      .orderBy(t.leaveDays.day);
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
    return {
      year,
      today: now,
      hireDate: facts.hireDate,
      leaveFrom: sixMonthsOn(facts),
      segments: leaveEntitlement(facts, year).segments,
      days,
      holidays,
      restDays,
    };
  });
}

export interface TeamHome {
  today: IsoDate;
  away: AwayPerson[];
  holidays: HolidayAhead[];
}

/** Who is away and which holidays are next. Everyone may know this. */
export async function getTeamHome(scope: Scope): Promise<TeamHome> {
  return inCompany(scope, async (tx) => {
    const now = today();
    return {
      today: now,
      away: await awayNow(tx, now, await loadRefs(tx)),
      holidays: await holidaysAhead(tx, now, 3),
    };
  });
}
