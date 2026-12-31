import { firstDay, addDays, monthOf, type IsoDate, type YearMonth } from '../date';
import { nextMonth } from './month';

/** Pay goes out in the last days of the month, so a month can be approved from this day on. */
export const READY_DAY = 20;

/** Approved months are locked. One month is open. Later months are only a preview. */
export type MonthStatus = 'approved' | 'open' | 'preview';

export interface PayrollSchedule {
  /** The next month to approve. Months are approved in order, because tax builds up through the year. */
  open: YearMonth;
  readyOn: IsoDate;
  ready: boolean;
  /** Months that can be looked at early, ending with the month after this one. */
  previews: YearMonth[];
}

export function payrollSchedule(
  firstMonth: YearMonth,
  lastApproved: YearMonth | null,
  today: IsoDate,
): PayrollSchedule {
  const open = lastApproved ? nextMonth(lastApproved) : firstMonth;
  const readyOn = addDays(firstDay(open), READY_DAY - 1);
  const last = nextMonth(monthOf(today));
  const previews: YearMonth[] = [];
  for (let month = nextMonth(open); month <= last; month = nextMonth(month)) previews.push(month);
  return { open, readyOn, ready: today >= readyOn, previews };
}

export function statusOf(month: YearMonth, schedule: PayrollSchedule): MonthStatus {
  if (month < schedule.open) return 'approved';
  return month === schedule.open ? 'open' : 'preview';
}
