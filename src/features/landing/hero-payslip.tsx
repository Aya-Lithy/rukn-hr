'use client';

import { useTranslations } from 'next-intl';
import { useMemo, type ReactNode } from 'react';
import { shiftMonth, type YearMonth } from '@/domain/date';
import { rulesFor } from '@/domain/law/rules';
import { egp } from '@/domain/money';
import { freshYear } from '@/domain/payroll/month';
import { calculatePayslip, MONTH_DAYS, type Payslip } from '@/domain/payroll/payslip';
import { useFormat } from '@/i18n/client';
import { MarginFrame } from '@/ui/margin';
import { NoteHead } from '@/ui/note';
import { PayslipPaper } from '../payroll/paper';

const example = (month: YearMonth, nightHours: number): Payslip =>
  calculatePayslip(
    {
      basic: egp(9_000),
      allowances: egp(1_200),
      insuranceWage: null,
      employedDays: MONTH_DAYS,
      unpaidDays: 0,
      overtime: { dayHours: 0, nightHours },
      bonus: 0,
      advance: 0,
      hasDisability: false,
      yearToDate: freshYear,
    },
    rulesFor(month),
  );

/** The first thing a visitor sees is the product: a payslip with one of its numbers already explained. */
export function HeroPayslip({
  month,
  person,
  children,
}: {
  month: YearMonth;
  person: string;
  children: ReactNode;
}) {
  const t = useTranslations('landing.hero');
  const tPayroll = useTranslations('payroll');
  const format = useFormat();
  const { slip, before } = useMemo(() => {
    const earlier = shiftMonth(month, -1);
    const lines = Object.fromEntries(example(earlier, 0).lines.map((line) => [line.id, line.amount]));
    return { slip: example(month, 6), before: { month: earlier, lines } };
  }, [month]);

  return (
    <MarginFrame
      margin={
        <div className="max-w-md margin:pt-24">
          <NoteHead ask={useTranslations('common.why')('ask')} title={t('press')} />
          <p className="text-small text-muted">{t('pressAbout')}</p>
        </div>
      }
    >
      <div className="grid gap-x-12 gap-y-12 pt-6 margin:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] margin:pt-10 wide:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
        <div className="margin:pt-8">{children}</div>
        <div>
          <p className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 text-small">
            <span className="font-semibold">{tPayroll('slip.title', { month: format.month(month) })}</span>
            <span className="text-muted">{person}</span>
          </p>
          <div className="page-theme">
            <PayslipPaper slip={slip} before={before} opensItself="insurance" />
          </div>
          <p className="mt-3 text-note text-muted">{t('example')}</p>
        </div>
      </div>
    </MarginFrame>
  );
}
