import 'server-only';
import { isIsoDate, monthOf, TIME_ZONE, todayIn, type IsoDate, type YearMonth } from '@/domain/date';
import { env } from './env';

export function today(): IsoDate {
  return isIsoDate(env.RUKN_TODAY) ? env.RUKN_TODAY : todayIn(TIME_ZONE);
}

export const thisMonth = (): YearMonth => monthOf(today());

/** From 0 to 23, for "good morning". */
export const hourNow = (): number =>
  Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  );
