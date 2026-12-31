import {
  addDays,
  addMonths,
  addYears,
  daysBetween,
  daysInclusive,
  eachDay,
  partsOf,
  weekday,
  type IsoDate,
} from '../date';
import type { SourceId } from '../law/sources';
import { phrase, type Phrase } from '../working';
import { sixMonthsOn, type LeaveFacts } from './entitlement';
import { leaveRules, type LeaveKind } from './kinds';

/** The days a company does not work. */
export interface WorkCalendar {
  /** Weekly rest days. 0 is Sunday, 6 is Saturday. */
  restDays: readonly number[];
  holidays: ReadonlySet<IsoDate>;
}

export const isWorkingDay = (date: IsoDate, calendar: WorkCalendar): boolean =>
  !calendar.restDays.includes(weekday(date)) && !calendar.holidays.has(date);

/** The days of a request that count. Rest days and holidays inside annual leave are free (Article 124). */
export function countedDays(
  kind: LeaveKind,
  start: IsoDate,
  end: IsoDate,
  calendar: WorkCalendar,
): IsoDate[] {
  const all = eachDay(start, end);
  return leaveRules[kind].counts === 'calendar' ? all : all.filter((date) => isWorkingDay(date, calendar));
}

export interface RequestFacts {
  today: IsoDate;
  person: LeaveFacts & { gender: 'female' | 'male' };
  calendar: WorkCalendar;
  /** Annual days still free in each year. Days in other open requests are already taken out. */
  balanceLeft: Readonly<Record<number, number>>;
  casualUsed: Readonly<Record<number, number>>;
  /** How many times each once-in-a-career leave was used before. */
  timesTaken: Readonly<Partial<Record<LeaveKind, number>>>;
  booked: ReadonlySet<IsoDate>;
}

export interface RequestDraft {
  kind: LeaveKind;
  start: IsoDate;
  end: IsoDate;
}

export type CheckLevel = 'pass' | 'warn' | 'block';
export interface Check {
  id: string;
  level: CheckLevel;
  message: Phrase;
  source?: SourceId;
}

export interface RequestReview {
  days: readonly IsoDate[];
  checks: readonly Check[];
  allowed: boolean;
}

export const CASUAL = { perTime: 2, perYear: 7 } as const;
export const MATERNITY = { months: 4, times: 3, afterBirth: 45 } as const;
const BIRTH_TIMES = 3;
const HAJJ_YEARS = 5;
const EXAM_NOTICE = 10;
/** Two years. Longer than any leave in the law, and short enough that nobody can ask for a million days. */
const MOST_DAYS = 731;

const byYear = (dates: readonly IsoDate[]): [year: number, days: number][] => {
  const counts = new Map<number, number>();
  for (const date of dates) counts.set(partsOf(date).year, (counts.get(partsOf(date).year) ?? 0) + 1);
  return [...counts].sort(([a], [b]) => a - b);
};

/**
 * Checks a leave request against the law and the balance.
 *
 * The same function runs twice. In the browser it answers while the person is still choosing dates. On the
 * server it decides. Only the second answer counts.
 */
export function reviewRequest(draft: RequestDraft, facts: RequestFacts): RequestReview {
  const { kind, start, end } = draft;
  const { person } = facts;
  if (end < start) {
    return {
      days: [],
      allowed: false,
      checks: [{ id: 'order', level: 'block', message: phrase('check.order') }],
    };
  }

  // Before anything lists the days one by one.
  if (daysInclusive(start, end) > MOST_DAYS) {
    return {
      days: [],
      allowed: false,
      checks: [{ id: 'tooLong', level: 'block', message: phrase('check.tooLong') }],
    };
  }

  const checks: Check[] = [];
  const add = (id: string, level: CheckLevel, message: Phrase, source?: SourceId) =>
    checks.push({ id, level, message, source });
  const dates = countedDays(kind, start, end, facts.calendar);
  const length = daysInclusive(start, end);

  if (dates.length === 0) add('empty', 'block', phrase('check.empty'));
  const clash = eachDay(start, end).find((date) => facts.booked.has(date));
  if (clash) add('overlap', 'block', phrase('check.overlap', { date: { date: clash } }));
  if (start < person.hireDate) {
    add('beforeHire', 'block', phrase('check.beforeHire', { date: { date: person.hireDate } }));
  }
  if (person.endDate && end > person.endDate) {
    add('afterEnd', 'block', phrase('check.afterEnd', { date: { date: person.endDate } }));
  }

  if (leaveRules[kind].usesBalance) {
    for (const [year, asked] of byYear(dates)) {
      const left = facts.balanceLeft[year] ?? 0;
      const values = {
        left: { days: left },
        after: { days: left - asked },
        asked: { days: asked },
        year: String(year),
      };
      add(
        `balance.${year}`,
        asked <= left ? 'pass' : 'block',
        phrase(asked <= left ? 'check.balanceEnough' : 'check.balanceShort', values),
        'labour.124',
      );
    }
  }

  switch (kind) {
    case 'annual': {
      const allowedFrom = sixMonthsOn(person);
      if (start < allowedFrom) {
        add('sixMonths', 'warn', phrase('check.sixMonths', { date: { date: allowedFrom } }), 'labour.124');
      }
      break;
    }
    case 'casual': {
      const fits = dates.length <= CASUAL.perTime;
      add(
        'casualLength',
        fits ? 'pass' : 'block',
        phrase(fits ? 'check.casualLengthOk' : 'check.casualLength', { max: { days: CASUAL.perTime } }),
        'labour.128',
      );
      for (const [year, asked] of byYear(dates)) {
        const used = facts.casualUsed[year] ?? 0;
        const ok = used + asked <= CASUAL.perYear;
        add(
          `casualYear.${year}`,
          ok ? 'pass' : 'block',
          phrase(ok ? 'check.casualYearOk' : 'check.casualYear', {
            used: { days: used },
            max: { days: CASUAL.perYear },
            year: String(year),
          }),
          'labour.128',
        );
      }
      break;
    }
    case 'sick':
      add('certificate', 'warn', phrase('check.certificate'), 'labour.131');
      break;
    case 'maternity': {
      const times = facts.timesTaken.maternity ?? 0;
      if (person.gender !== 'female') add('mothers', 'block', phrase('check.mothers'), 'labour.54');
      if (times >= MATERNITY.times) add('times', 'block', phrase('check.threeTimes'), 'labour.54');
      const fullEnd = addDays(addMonths(start, MATERNITY.months), -1);
      add(
        'length',
        end > fullEnd ? 'block' : end < fullEnd ? 'warn' : 'pass',
        phrase(end === fullEnd ? 'check.maternityFull' : 'check.maternityLength', {
          date: { date: fullEnd },
        }),
        'labour.54',
      );
      add(
        'afterBirth',
        'warn',
        phrase('check.afterBirth', { min: { days: MATERNITY.afterBirth } }),
        'labour.54',
      );
      break;
    }
    case 'birth': {
      if (person.gender !== 'male') add('fathers', 'block', phrase('check.fathers'), 'labour.128');
      if (length > 1) add('length', 'block', phrase('check.birthLength'), 'labour.128');
      const times = facts.timesTaken.birth ?? 0;
      add(
        'times',
        times < BIRTH_TIMES ? 'pass' : 'block',
        phrase(times < BIRTH_TIMES ? 'check.birthFree' : 'check.threeTimes'),
        'labour.128',
      );
      break;
    }
    case 'hajj': {
      const from = addYears(person.hireDate, HAJJ_YEARS);
      if (start < from)
        add('service', 'block', phrase('check.hajjService', { date: { date: from } }), 'labour.130');
      if ((facts.timesTaken.hajj ?? 0) > 0) add('times', 'block', phrase('check.hajjOnce'), 'labour.130');
      const fits = end <= addDays(addMonths(start, 1), -1);
      add(
        'length',
        fits ? 'pass' : 'block',
        phrase(fits ? 'check.hajjFree' : 'check.hajjLength'),
        'labour.130',
      );
      break;
    }
    case 'exam': {
      const enough = daysBetween(facts.today, start) >= EXAM_NOTICE;
      add(
        'notice',
        enough ? 'pass' : 'warn',
        phrase(enough ? 'check.examFree' : 'check.examNotice', { notice: { days: EXAM_NOTICE } }),
        'labour.126',
      );
      break;
    }
    case 'unpaid':
      add('unpaid', 'warn', phrase('check.unpaid', { count: { days: length } }), 'labour.2');
      break;
  }

  return { days: dates, checks, allowed: checks.every((check) => check.level !== 'block') };
}
