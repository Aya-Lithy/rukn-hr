import { addDays, type IsoDate } from '../date';
import { isWorkingDay, type WorkCalendar } from './request';

/**
 * The longest stretch of days in a row that someone did not have to work, counted in days of leave.
 *
 * A rest day or a holiday between two leave days does not break the stretch: a person who takes Sunday to
 * Thursday and then Sunday again was never back at work in between.
 */
export function longestRest(leaveDays: Iterable<IsoDate>, calendar: WorkCalendar): number {
  const sorted = [...new Set(leaveDays)].sort();
  let longest = 0;
  let run = 0;
  let expected: IsoDate | null = null;
  for (const day of sorted) {
    run = expected === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    let next = addDays(day, 1);
    // A calendar where every day is a rest day would loop for ever, so the search stops after a month.
    for (let i = 0; i < 31 && !isWorkingDay(next, calendar); i++) next = addDays(next, 1);
    expected = next;
  }
  return longest;
}
