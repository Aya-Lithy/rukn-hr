'use client';

import { useTranslations } from 'next-intl';
import { addDays, type IsoDate } from '@/domain/date';
import { useFormat } from '@/i18n/client';
import type { PersonRow } from '@/server/people/queries';
import { Tag } from '@/ui/tag';
import { KindMark } from '../time-off/kind-mark';

/** A last day that is near enough to matter in a list. */
const LEAVING_SOON_DAYS = 60;

type Known = Pick<PersonRow, 'hireDate' | 'endDate' | 'away' | 'onProbation'>;

/** The one thing about someone that is not as usual today. Nothing at all for most people. */
export function PersonState({
  person: { hireDate, endDate, away, onProbation },
  today,
}: {
  person: Known;
  today: IsoDate;
}) {
  const t = useTranslations('people.state');
  const format = useFormat();
  if (endDate && endDate < today) return <Tag>{t('left', { date: format.date(endDate, 'short') })}</Tag>;
  if (hireDate > today) return <Tag tone="wait">{t('starts', { date: format.date(hireDate, 'day') })}</Tag>;
  if (away) {
    return (
      <span className="inline-flex items-center gap-2 text-small text-muted">
        <KindMark kind={away.kind} />
        {t('away', { date: format.date(away.until, 'day') })}
      </span>
    );
  }
  if (endDate && endDate <= addDays(today, LEAVING_SOON_DAYS))
    return <Tag tone="wait">{t('leaves', { date: format.date(endDate, 'day') })}</Tag>;
  if (onProbation) return <Tag>{t('probation')}</Tag>;
  return null;
}
