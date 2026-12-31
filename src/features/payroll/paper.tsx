'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { YearMonth } from '@/domain/date';
import type { Money } from '@/domain/money';
import type { PayLine, PayLineId, Payslip } from '@/domain/payroll/payslip';
import type { Working } from '@/domain/working';
import { useFormat } from '@/i18n/client';
import { Card } from '@/ui/card';
import { cx } from '@/ui/cx';
import { Why } from '@/ui/margin';
import { WorkingNote } from '../why/working-note';

export interface Before {
  month: YearMonth;
  lines: Partial<Record<PayLineId, Money>>;
}

/** The payslip itself, as a sheet of paper. Every amount on it can explain itself. */
export function PayslipPaper({
  slip,
  before,
  opensItself,
}: {
  slip: Payslip;
  before: Before | null;
  /** The line whose note is open from the start. */
  opensItself?: PayLineId;
}) {
  const t = useTranslations('payroll');
  const format = useFormat();
  const earnings = slip.lines.filter((line) => line.group === 'earning');
  const deductions = slip.lines.filter((line) => line.group === 'deduction');
  const company = slip.lines.find((line) => line.group === 'employer');
  // A total is worked out from the lines above it, so its working is the lines themselves.
  const sumOf = (lines: readonly PayLine[], start: Money | null, total: Money): Working => ({
    lines: [
      ...(start === null
        ? []
        : [{ label: { key: 'martyrs.gross' }, quantity: { kind: 'money' as const, amount: start } }]),
      ...lines.map((line) => ({
        label: { key: `line.${line.id}` },
        quantity: { kind: 'money' as const, amount: line.amount },
      })),
    ],
    total: { kind: 'money', amount: total },
    sources: [],
  });

  return (
    <Card aria-label={t('net')} className="overflow-hidden print:rounded-none print:border-x-0">
      <Lines title={t('earnings')}>
        {earnings.map((line) => (
          <Line key={line.id} line={line} before={before} opensItself={line.id === opensItself} />
        ))}
        <Row label={t('gross')} strong>
          <Why
            title={t('gross')}
            note={<WorkingNote title={t('gross')} working={sumOf(earnings, null, slip.gross)} />}
          >
            {format.money(slip.gross)}
          </Why>
        </Row>
      </Lines>
      <Lines title={t('deductions')}>
        {deductions.map((line) => (
          <Line key={line.id} line={line} before={before} opensItself={line.id === opensItself} />
        ))}
      </Lines>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="voice text-lead">{t('net')}</h2>
          <p className="text-small text-muted">{t('slip.netIs')}</p>
        </div>
        <p className="voice text-[2rem] leading-tight sm:text-total">
          <Why
            title={t('net')}
            note={<WorkingNote title={t('net')} working={sumOf(deductions, slip.gross, slip.net)} />}
          >
            {format.money(slip.net)}
          </Why>
          <span className="ms-3 font-sans text-small font-medium tracking-normal text-muted">
            {t('currency')}
          </span>
        </p>
      </div>
      {company && (
        <dl className="border-t border-line bg-canvas/60 px-5 py-1.5 text-small sm:px-6">
          <Line line={company} before={before} label={t('slip.companyPays')} />
        </dl>
      )}
    </Card>
  );
}

function Lines({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="px-5 py-3.5 not-first:border-t not-first:border-line sm:px-6">
      <h2 className="mb-1 text-note font-semibold text-muted">{title}</h2>
      <dl>{children}</dl>
    </div>
  );
}

function Row({ label, strong = false, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div
      className={cx(
        '-mx-2.5 flex items-baseline justify-between gap-6 rounded-tag px-2.5 py-2 transition-colors hover:bg-canvas/70',
        strong && 'mt-1.5 rounded-t-none border-t border-line pt-3 font-semibold',
      )}
    >
      <dt>{label}</dt>
      <dd className="font-medium figures">
        <bdi>{children}</bdi>
      </dd>
    </div>
  );
}

function Line({
  line,
  before,
  label,
  opensItself,
}: {
  line: PayLine;
  before: Before | null;
  label?: string;
  opensItself?: boolean;
}) {
  const t = useTranslations('payroll');
  const format = useFormat();
  const title = useTranslations('phrases.line')(line.id);
  const then = before?.lines[line.id];
  const compare =
    before &&
    (then === undefined
      ? t('slip.itWasNone', { month: format.monthName(before.month) })
      : then === line.amount
        ? t('slip.itWasSame', { month: format.monthName(before.month) })
        : t('slip.itWas', { month: format.monthName(before.month), amount: format.money(Math.abs(then)) }));
  return (
    <Row label={label ?? title}>
      <Why
        title={title}
        opensItself={opensItself}
        note={
          <WorkingNote title={title} working={line.working}>
            {compare}
          </WorkingNote>
        }
      >
        {format.money(line.amount)}
      </Why>
    </Row>
  );
}
