import type { useTranslations } from 'next-intl';
import { daysBetween, monthOf, type IsoDate } from '@/domain/date';
import type { Deadline } from '@/domain/deadlines/find';
import type { Format } from '@/i18n/format';
import { Tag } from '@/ui/tag';

/** After two months nobody counts the days any more. */
const COUNTED_DAYS = 60;

/** How long until a deadline, or how long since. Works on the server and in the browser. */
export function DueTag({
  deadline,
  today,
  format,
  t,
  tCommon,
}: {
  deadline: Pick<Deadline, 'due' | 'level'>;
  today: IsoDate;
  format: Format;
  t: ReturnType<typeof useTranslations<'deadlines'>>;
  tCommon: ReturnType<typeof useTranslations<'common'>>;
}) {
  const days = daysBetween(today, deadline.due);
  const text =
    days >= 0
      ? tCommon('inDays', format.count(days))
      : -days <= COUNTED_DAYS
        ? t('late', format.count(-days))
        : t('since', { month: format.month(monthOf(deadline.due)) });
  return (
    <Tag tone={deadline.level === 'overdue' ? 'late' : deadline.level === 'soon' ? 'wait' : 'plain'}>
      {text}
    </Tag>
  );
}
