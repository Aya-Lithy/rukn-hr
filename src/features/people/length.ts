import type { useTranslations } from 'next-intl';
import { monthsCompleted, type IsoDate } from '@/domain/date';
import type { Format } from '@/i18n/format';

type Common = ReturnType<typeof useTranslations<'common'>>;

/** "5 years and 9 months". Works on the server and in the browser. */
export function sayMonths(months: number, format: Format, tCommon: Common): string {
  const [years, rest] = [Math.floor(months / 12), months % 12];
  const parts = [
    years > 0 && tCommon('years', format.count(years)),
    (rest > 0 || years === 0) && tCommon('months', format.count(rest)),
  ];
  return format.list(parts.filter((part) => part !== false));
}

export const lengthOfWork = (from: IsoDate, to: IsoDate): number => monthsCompleted(from, to);
