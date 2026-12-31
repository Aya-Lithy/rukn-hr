'use client';

import { useTranslations } from 'next-intl';
import type { Money } from '@/domain/money';
import type { PayTotals } from '@/domain/payroll/month';
import type { Working } from '@/domain/working';
import { useFormat } from '@/i18n/client';
import { Why } from '@/ui/margin';
import { WorkingNote } from '../why/working-note';

/** Splits the whole cost by who receives it. The parts always add up to the total. */
export function WhereItGoes({ totals, explain = false }: { totals: PayTotals; explain?: boolean }) {
  const t = useTranslations('payroll.run.where');
  const format = useFormat();
  const insurance = totals.insurance + totals.employerInsurance;
  const working: Working = {
    lines: [
      { label: { key: 'where.employees' }, quantity: { kind: 'money', amount: totals.insurance } },
      { label: { key: 'where.company' }, quantity: { kind: 'money', amount: totals.employerInsurance } },
    ],
    total: { kind: 'money', amount: insurance },
    sources: ['insurance'],
  };
  const lines: { label: string; amount: Money; working?: Working }[] = [
    { label: t('people'), amount: totals.net },
    { label: t('insurance'), amount: insurance, working },
    { label: t('tax'), amount: totals.tax },
    { label: t('martyrs'), amount: totals.martyrs },
    ...(totals.advance > 0 ? [{ label: t('advance'), amount: totals.advance }] : []),
  ];
  return (
    <dl>
      {lines.map((line) => (
        <div key={line.label} className="flex justify-between gap-6 border-t border-line py-2 first:border-0">
          <dt>{line.label}</dt>
          <dd className="font-medium figures">
            {explain && line.working ? (
              <Why title={line.label} note={<WorkingNote title={line.label} working={line.working} />}>
                {format.money(line.amount)}
              </Why>
            ) : (
              format.money(line.amount)
            )}
          </dd>
        </div>
      ))}
      <div className="flex justify-between gap-6 py-2 font-semibold closing-line">
        <dt>{t('total')}</dt>
        <dd className="figures">{format.money(totals.employerCost)}</dd>
      </div>
    </dl>
  );
}
