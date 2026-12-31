'use client';

import { useTranslations } from 'next-intl';
import type { YearMonth } from '@/domain/date';
import type { SourceId } from '@/domain/law/sources';
import type { Money } from '@/domain/money';
import { roundingOf, type ChangeStep } from '@/domain/payroll/change';
import { useFormat } from '@/i18n/client';
import { NoteHead, NoteLine, NoteTotal } from '@/ui/note';
import { LawLinks } from '../why/working-note';

/** Why this month is not last month. The steps always add up to the whole difference. */
export function ChangeNote({
  steps,
  amount,
  from,
  name,
}: {
  steps: readonly ChangeStep[];
  amount: Money;
  from: YearMonth;
  /** Whose pay it is, where the page shows more than one person. */
  name?: string;
}) {
  const t = useTranslations('payroll.change');
  const format = useFormat();
  const rounding = roundingOf({ amount, steps });
  const laws = [...new Set(steps.flatMap((step): SourceId[] => (step.source ? [step.source] : [])))];
  return (
    <>
      <NoteHead
        ask={t('since', { month: format.monthName(from) })}
        title={name ?? <bdi>{format.money(amount, { sign: true })}</bdi>}
      />
      <dl>
        {steps.map((step) => (
          <NoteLine
            key={step.reason}
            label={t(`reasons.${step.reason}`)}
            value={format.money(step.amount, { sign: true })}
            remark={t(`about.${step.reason}.${step.amount > 0 ? 'up' : 'down'}`)}
          />
        ))}
        {rounding !== 0 && (
          <NoteLine
            label={t('reasons.rounding')}
            value={format.money(rounding, { sign: true })}
            remark={t('about.rounding')}
          />
        )}
        <NoteTotal label={t('total')} value={format.money(amount, { sign: true })} />
      </dl>
      <p className="mt-3 text-note text-muted">{t('note')}</p>
      <LawLinks ids={laws} />
    </>
  );
}
