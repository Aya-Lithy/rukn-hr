import {
  addMonths,
  addYears,
  daysInclusive,
  daysInYear,
  addDays,
  makeDate,
  maxDate,
  minDate,
  type IsoDate,
} from '../date';
import { sum } from '../money';
import { days, phrase, type Phrase, type Working, type WorkingLine } from '../working';

/** What the law looks at when it decides how much leave a person gets. */
export interface LeaveFacts {
  hireDate: IsoDate;
  endDate: IsoDate | null;
  birthDate: IsoDate;
  /** Months of insured work for earlier employers. The law counts them toward the ten years. */
  priorServiceMonths: number;
  hasDisability: boolean;
  hazardousWork: boolean;
  /** Days the company gives on top of the law. */
  companyExtraDays: number;
}

export type LeaveBasis = 'firstYear' | 'standard' | 'tenYears' | 'overFifty' | 'disability';

export const LEGAL_DAYS: Record<LeaveBasis, number> = {
  firstYear: 15,
  standard: 21,
  tenYears: 30,
  overFifty: 30,
  disability: 45,
};
const HAZARD_DAYS = 7;

/** A stretch of the year in which one yearly rate applies. */
export interface LeaveSegment {
  from: IsoDate;
  to: IsoDate;
  basis: LeaveBasis;
  /** Days for a full year at this rate, company days included. */
  perYear: number;
}

export interface Entitlement {
  year: number;
  days: number;
  segments: readonly LeaveSegment[];
  working: Working;
}

export const tenYearsOn = (facts: LeaveFacts): IsoDate =>
  addMonths(facts.hireDate, Math.max(0, 120 - facts.priorServiceMonths));
export const fiftyOn = (facts: LeaveFacts): IsoDate => addYears(facts.birthDate, 50);
/** The law gives leave in the first year only to someone who has completed six months. */
export const sixMonthsOn = (facts: LeaveFacts): IsoDate => addMonths(facts.hireDate, 6);

function basisOn(date: IsoDate, facts: LeaveFacts): LeaveBasis {
  if (facts.hasDisability) return 'disability';
  if (date >= fiftyOn(facts)) return 'overFifty';
  if (date >= tenYearsOn(facts)) return 'tenYears';
  return date < addYears(facts.hireDate, 1) ? 'firstYear' : 'standard';
}

function segmentsOf(facts: LeaveFacts, year: number): LeaveSegment[] {
  const start = maxDate(facts.hireDate, makeDate(year, 1, 1));
  const end = minDate(facts.endDate ?? makeDate(year, 12, 31), makeDate(year, 12, 31));
  if (start > end) return [];

  const turningPoints = [addYears(facts.hireDate, 1), tenYearsOn(facts), fiftyOn(facts)]
    .filter((date) => date > start && date <= end)
    .sort();
  const starts = [...new Set([start, ...turningPoints])];
  const extra = facts.companyExtraDays + (facts.hazardousWork ? HAZARD_DAYS : 0);

  const segments: LeaveSegment[] = [];
  starts.forEach((from, index) => {
    const next = starts[index + 1];
    const to = next ? addDays(next, -1) : end;
    const basis = basisOn(from, facts);
    const previous = segments.at(-1);
    // Turning fifty changes nothing for someone who already has ten years.
    if (previous && LEGAL_DAYS[previous.basis] === LEGAL_DAYS[basis]) previous.to = to;
    else segments.push({ from, to, basis, perYear: LEGAL_DAYS[basis] + extra });
  });
  return segments;
}

/**
 * The annual leave a person earns in a calendar year.
 *
 * Nothing is accrued by a nightly job. The answer is worked out from a few dates every time someone asks,
 * so it cannot drift, and correcting a hire date corrects the balance at once.
 */
export function leaveEntitlement(facts: LeaveFacts, year: number): Entitlement {
  const segments = segmentsOf(facts, year);
  const yearDays = daysInYear(year);
  const exact = sum(segments.map((s) => s.perYear * daysInclusive(s.from, s.to))) / yearDays;
  // Rounded up to a whole day, so nobody ever gets less than the law gives. The tiny subtraction only
  // cancels floating-point noise: 21 must not become 22.
  const total = Math.max(0, Math.ceil(exact - 1e-9));

  const lines: WorkingLine[] = segments.map((segment) => {
    const length = daysInclusive(segment.from, segment.to);
    const earned = (segment.perYear * length) / yearDays;
    return {
      label: phrase(`leave.basis.${segment.basis}`, { perYear: { days: segment.perYear } }),
      quantity: days(Math.round(earned * 100) / 100),
      note:
        length === yearDays
          ? undefined
          : phrase('leave.period', { from: { date: segment.from }, to: { date: segment.to } }),
    };
  });
  const remark = (note: Phrase) => lines.push({ label: note });
  if (facts.hazardousWork) remark(phrase('leave.hazard', { extra: { days: HAZARD_DAYS } }));
  if (facts.companyExtraDays > 0) {
    remark(phrase('leave.companyExtra', { extra: { days: facts.companyExtraDays } }));
  }
  if (total - exact > 1e-9) remark(phrase('leave.roundedUp'));

  return { year, days: total, segments, working: { lines, total: days(total), sources: ['labour.124'] } };
}
