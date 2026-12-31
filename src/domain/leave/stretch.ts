import { addDays, daysInclusive, eachDay, type IsoDate } from '../date';
import type { LeaveKind } from './kinds';
import { countedDays, isWorkingDay, type WorkCalendar } from './request';

export interface DayOff {
  day: IsoDate;
  /** Null for a colleague whose reason is private. */
  kind: LeaveKind | null;
  approved: boolean;
}

export interface Stretch {
  kind: LeaveKind | null;
  approved: boolean;
  from: IsoDate;
  to: IsoDate;
  /** Only the days that count as leave. */
  days: number;
}

/**
 * Joins single days into stretches, the way a person would say it: "away from the 3rd to the 12th". A weekend
 * or a holiday between two days of leave does not end the stretch. The days have to be in order.
 */
export function stretchesOf(days: readonly DayOff[], calendar: WorkCalendar): Stretch[] {
  const found: Stretch[] = [];
  for (const { day, kind, approved } of days) {
    const last = found.at(-1);
    const joins =
      last !== undefined &&
      last.kind === kind &&
      last.approved === approved &&
      !eachDay(last.to, day)
        .slice(1, -1)
        .some((between) => isWorkingDay(between, calendar));
    if (joins) {
      last.to = day;
      last.days += 1;
    } else {
      found.push({ kind, approved, from: day, to: day, days: 1 });
    }
  }
  return found;
}

export interface Break {
  start: IsoDate;
  end: IsoDate;
  /** Days that count as leave. */
  leave: number;
  /** The whole time away in one go, with the free days before and after. */
  from: IsoDate;
  to: IsoDate;
  away: number;
}

/** How long someone is away when they take these days: weekends and holidays at both ends belong to it. */
export function breakAround(start: IsoDate, end: IsoDate, calendar: WorkCalendar): Break {
  let [from, to] = [start, end];
  while (!isWorkingDay(addDays(from, -1), calendar)) from = addDays(from, -1);
  while (!isWorkingDay(addDays(to, 1), calendar)) to = addDays(to, 1);
  return {
    start,
    end,
    leave: countedDays('annual', start, end, calendar).length,
    from,
    to,
    away: daysInclusive(from, to),
  };
}

/** The days in this period that give the longest break for each day of leave. The earliest one wins a tie. */
export function bestBreak(
  from: IsoDate,
  to: IsoDate,
  mostLeave: number,
  calendar: WorkCalendar,
): Break | null {
  let best: Break | null = null;
  const days = eachDay(from, to);
  for (const [index, start] of days.entries()) {
    if (!isWorkingDay(start, calendar)) continue;
    for (const end of days.slice(index)) {
      if (!isWorkingDay(end, calendar)) continue;
      const found = breakAround(start, end, calendar);
      if (found.leave > mostLeave) break;
      if (!best || found.away * best.leave > best.away * found.leave) best = found;
    }
  }
  return best;
}
