import { addDays, addYears, daysBetween, makeDate, monthOf, partsOf, type IsoDate } from '../date';
import { MINIMUM_REST } from '../leave/balance';
import { nextRuleChange, rulesFor, type PayrollRules } from '../law/rules';
import type { SourceId } from '../law/sources';
import { clamp, percentOf, type Money } from '../money';
import { monthlyPay, salaryOn, type Salary } from '../payroll/month';
import { phrase, type Phrase } from '../working';

export const fileItems = ['contract', 'insuranceForm', 'medicalCheck'] as const;
export type FileItem = (typeof fileItems)[number];

export interface DeadlineFacts {
  employeeId: string;
  hireDate: IsoDate;
  /** The last day at work, when it is already set. */
  endDate: IsoDate | null;
  /** Empty once HR has confirmed the person. */
  probationEnd: IsoDate | null;
  /** Empty for an open-ended contract. */
  contractEnd: IsoDate | null;
  salaries: readonly Salary[];
  lastRaise: IsoDate | null;
  rest: { days: number; longestRun: number };
  missingFile: readonly FileItem[];
}

export const deadlineKinds = ['minimumWage', 'probation', 'contract', 'raise', 'rest', 'file'] as const;
export type DeadlineKind = (typeof deadlineKinds)[number];

export interface Deadline {
  id: string;
  kind: DeadlineKind;
  employeeId: string;
  due: IsoDate;
  level: 'overdue' | 'soon' | 'later';
  message: Phrase;
  source: SourceId;
  /** The pay today, and the lowest monthly pay that would settle it, where a raise is the answer. */
  raise?: { basic: Money; allowances: Money; atLeast: Money };
  /** The papers that are missing, where they are the answer. */
  missing?: readonly FileItem[];
}

const SOON_DAYS = 30;
const HORIZON_DAYS = 60;
/** The company can still act on the yearly rest from October on. */
const REST_SEASON_MONTH = 10;

const LAST_CALL_DAYS = 7;

/**
 * Puts first what a person should look at first, for a short list.
 *
 * A date that is about to pass takes a choice away: after probation or a contract ends, the law decides
 * instead of the company. That beats money that is already owed, and both beat a paper missing for years.
 */
export function byUrgency(today: IsoDate): (a: Deadline, b: Deadline) => number {
  const rank = ({ kind, due }: Deadline): number => {
    const daysLeft = daysBetween(today, due);
    if (daysLeft >= 0 && daysLeft <= LAST_CALL_DAYS) return 0;
    if (kind === 'file') return 4;
    if (daysLeft < 0) return 1;
    return daysLeft <= SOON_DAYS ? 2 : 3;
  };
  return (a, b) => rank(a) - rank(b) || a.due.localeCompare(b.due) || a.id.localeCompare(b.id);
}

/** The smallest yearly raise the law accepts. */
export function minimumRaise(salary: Salary, rules: PayrollRules): Money {
  const wage = clamp(
    salary.insuranceWage ?? monthlyPay(salary),
    rules.insurance.floor,
    rules.insurance.ceiling,
  );
  return Math.max(percentOf(wage, rules.minimumRaise.rate), rules.minimumRaise.floor);
}

/** A salary, with the reason that HR gave for it. */
export interface PayRecord extends Salary {
  reason: 'hired' | 'raise' | 'minimumWage' | 'correction';
}

/**
 * The day of the last yearly raise. What HR called a raise is not enough: a raise that was corrected back to
 * the old pay is none, and a lift to the minimum wage counts only when it is as big as the law wants.
 *
 * A raise that is written down and starts soon counts already. HR has done its part.
 */
export function lastRaiseOf(records: readonly PayRecord[], today: IsoDate): IsoDate | null {
  const inOrder = [...records].sort((a, b) => a.from.localeCompare(b.from));
  let found: IsoDate | null = null;
  for (const [index, record] of inOrder.entries()) {
    const before = inOrder[index - 1];
    if (!before || record.from > addDays(today, HORIZON_DAYS)) continue;
    const more = monthlyPay(record) - monthlyPay(before);
    const counts =
      record.reason === 'raise'
        ? more > 0
        : record.reason === 'minimumWage' && more >= minimumRaise(before, rulesFor(monthOf(record.from)));
    if (counts) found = record.from;
  }
  return found;
}

/** Finds everything the law expects HR to act on, soonest first. */
export function findDeadlines(people: readonly DeadlineFacts[], today: IsoDate): Deadline[] {
  const horizon = addDays(today, HORIZON_DAYS);
  const { year, month } = partsOf(today);
  const change = nextRuleChange(monthOf(today));
  const found: Deadline[] = [];

  for (const person of people) {
    const leavesBefore = (due: IsoDate) => person.endDate !== null && person.endDate < due;
    // A last day at work is an answer too: nothing starts by itself when the person goes on that same day.
    const isSettledBy = (due: IsoDate) => person.endDate !== null && person.endDate <= due;
    const add = (deadline: Omit<Deadline, 'id' | 'employeeId' | 'level'>) => {
      const daysLeft = daysBetween(today, deadline.due);
      found.push({
        ...deadline,
        id: `${deadline.kind}:${person.employeeId}`,
        employeeId: person.employeeId,
        level: daysLeft < 0 ? 'overdue' : daysLeft <= SOON_DAYS ? 'soon' : 'later',
      });
    };

    const belowMinimum = (date: IsoDate): { minimum: Money; salary: Salary } | null => {
      const salary = salaryOn(person.salaries, date);
      const minimum = rulesFor(monthOf(date)).minimumWage;
      return salary && monthlyPay(salary) < minimum ? { minimum, salary } : null;
    };
    const raiseTo = ({ basic, allowances }: Salary, atLeast: Money) => ({ basic, allowances, atLeast });
    const nowBelow = belowMinimum(today);
    const soonBelow =
      change && change.from <= horizon && !leavesBefore(change.from) ? belowMinimum(change.from) : null;
    const below = nowBelow ?? soonBelow;
    if (below) {
      const since = makeDate(year, month, 1);
      add({
        kind: 'minimumWage',
        due: nowBelow ? since : (change?.from ?? since),
        message: phrase('deadline.minimumWage', {
          pay: { money: monthlyPay(below.salary) },
          minimum: { money: below.minimum },
          missing: { money: below.minimum - monthlyPay(below.salary) },
        }),
        source: 'minimum-wage',
        raise: raiseTo(below.salary, below.minimum),
      });
    }

    if (person.probationEnd && person.probationEnd <= horizon && !isSettledBy(person.probationEnd)) {
      const passed = person.probationEnd < today;
      add({
        kind: 'probation',
        due: person.probationEnd,
        message: phrase(passed ? 'deadline.probationPassed' : 'deadline.probation', {
          date: { date: person.probationEnd },
        }),
        source: 'labour.90',
      });
    }

    if (person.contractEnd && person.contractEnd <= horizon && !isSettledBy(person.contractEnd)) {
      const passed = person.contractEnd < today;
      add({
        kind: 'contract',
        due: person.contractEnd,
        message: phrase(passed ? 'deadline.contractPassed' : 'deadline.contract', {
          date: { date: person.contractEnd },
        }),
        source: 'labour.88',
      });
    }

    const raiseDue = addYears(person.lastRaise ?? person.hireDate, 1);
    const salary = salaryOn(person.salaries, today);
    if (salary && raiseDue <= horizon && !leavesBefore(raiseDue)) {
      const raise = minimumRaise(salary, rulesFor(monthOf(raiseDue > today ? raiseDue : today)));
      add({
        kind: 'raise',
        due: raiseDue,
        // Rukn knows only the raises that were written down in it, so it does not say that there was none.
        message: phrase(person.lastRaise ? 'deadline.raise' : 'deadline.firstRaise', {
          raise: { money: raise },
          since: { date: person.lastRaise ?? person.hireDate },
        }),
        source: 'labour.12',
        raise: raiseTo(salary, monthlyPay(salary) + raise),
      });
    }

    const servedAllYear = person.hireDate <= makeDate(year, 1, 1);
    const { rest } = person;
    if (servedAllYear && month >= REST_SEASON_MONTH) {
      const tooFew = rest.days < MINIMUM_REST.days;
      if (tooFew || rest.longestRun < MINIMUM_REST.inARow) {
        add({
          kind: 'rest',
          due: makeDate(year, 12, 31),
          message: phrase(tooFew ? 'deadline.rest' : 'deadline.restInARow', {
            taken: { days: rest.days },
            minimum: { days: MINIMUM_REST.days },
            inARow: { days: MINIMUM_REST.inARow },
          }),
          source: 'labour.125',
        });
      }
    }

    if (person.missingFile.length > 0) {
      add({
        kind: 'file',
        due: person.hireDate,
        message: phrase('deadline.file', { count: person.missingFile.length }),
        source: 'labour.92',
        missing: person.missingFile,
      });
    }
  }

  return found.sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id));
}
