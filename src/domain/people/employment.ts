import { addDays, addMonths, addYears, type IsoDate } from '../date';

/** Labour law, article 90: three months on probation at most, and only once. */
export const PROBATION_MONTHS = 3;

/** The last day of a probation. Null when there is none. */
export const probationEnd = (hireDate: IsoDate, months: number): IsoDate | null =>
  months > 0 ? addDays(addMonths(hireDate, months), -1) : null;

/** Labour law, article 62: nobody works before they are fifteen. In practice it catches a mistyped year. */
export const MINIMUM_AGE = 15;

export const isOldEnough = (birthDate: IsoDate, hireDate: IsoDate): boolean =>
  addYears(birthDate, MINIMUM_AGE) <= hireDate;
