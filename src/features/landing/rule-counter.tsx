'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import type { YearMonth } from '@/domain/date';
import { rulesFor, type RuleChange } from '@/domain/law/rules';
import { egp, LARGEST_AMOUNT, type Money } from '@/domain/money';
import { ordinaryMonth } from '@/domain/payroll/offer';
import type { PayLineId, Payslip } from '@/domain/payroll/payslip';
import { useFormat } from '@/i18n/client';
import { cx } from '@/ui/cx';
import { MoneyField } from '@/ui/field';
import { Icon } from '@/ui/icon';
import { MarginFrame, Why } from '@/ui/margin';
import { NoteHead } from '@/ui/note';
import { LawLinks, WorkingNote } from '../why/working-note';
import { bigTitle } from './big-title';

const FIRST_PAY = egp(18_000);
const SLIDER = { max: egp(40_000), step: egp(250) } as const;
const rows: readonly PayLineId[] = ['insurance', 'tax', 'martyrs'];

/** One salary under the old and the new rules, worked out in the browser by the engine that runs the payroll. */
export function RuleCounter({
  title,
  before,
  after,
  changes,
}: {
  title: string;
  before: YearMonth;
  after: YearMonth;
  changes: readonly RuleChange[];
}) {
  const t = useTranslations('landing.rules');
  const tPayroll = useTranslations('payroll');
  const tLine = useTranslations('phrases.line');
  const format = useFormat();
  const [oldMinimum, newMinimum] = [rulesFor(before).minimumWage, rulesFor(after).minimumWage];
  const [typed, setTyped] = useState<Money | null>(FIRST_PAY);
  // While the field holds something that cannot be a salary, the table keeps the last one that could.
  const [pay, setPay] = useState<Money>(FIRST_PAY);
  const isPay = (value: Money | null): value is Money =>
    value !== null && value >= oldMinimum && value <= LARGEST_AMOUNT;
  const change = (value: Money | null) => {
    setTyped(value);
    if (isPay(value)) setPay(value);
  };

  const { slips, difference } = useMemo(() => {
    const [then, now] = [
      ordinaryMonth({ basic: pay, allowances: 0 }, before),
      ordinaryMonth({ basic: Math.max(pay, newMinimum), allowances: 0 }, after),
    ];
    return { slips: [then, now] as const, difference: now.net - then.net };
  }, [pay, before, after, newMinimum]);

  const months = [before, after] as const;
  const amountOf = (slip: Payslip, id: PayLineId) => slip.lines.find((line) => line.id === id);
  const cell = (slip: Payslip, index: 0 | 1, id: PayLineId) => {
    const line = amountOf(slip, id);
    if (!line) return format.money(0);
    const name = `${tLine(id)}, ${format.month(months[index])}`;
    return (
      <Why title={name} note={<WorkingNote title={name} total={tLine(id)} working={line.working} />}>
        {format.money(line.amount)}
      </Why>
    );
  };

  return (
    <MarginFrame
      margin={
        <div className="max-w-md">
          <NoteHead ask={useTranslations('law')('newRules')} title={format.month(after)} />
          <Changes changes={changes} />
          <LawLinks ids={['insurance', 'minimum-wage']} />
        </div>
      }
    >
      <h2 className={`max-w-3xl ${bigTitle}`}>{title}</h2>
      <p className="mt-3 max-w-2xl text-lead text-muted">{t('about')}</p>

      <div className="mt-8 grid items-start gap-x-14 gap-y-8 rail:grid-cols-[17rem_minmax(0,1fr)]">
        <div>
          <MoneyField
            label={t('pay')}
            value={typed}
            onChange={change}
            error={
              isPay(typed)
                ? null
                : t(typed !== null && typed > LARGEST_AMOUNT ? 'high' : 'low', {
                    minimum: format.pounds(oldMinimum),
                    most: format.pounds(LARGEST_AMOUNT),
                  })
            }
          />
          <input
            type="range"
            aria-label={t('slide')}
            aria-valuetext={format.pounds(pay)}
            min={oldMinimum}
            max={SLIDER.max}
            step={SLIDER.step}
            value={Math.min(pay, SLIDER.max)}
            onChange={(event) => change(Number(event.target.value))}
            className="mt-4 h-8 w-full"
          />
          <p aria-live="polite" className="mt-6 voice text-[1.625rem] leading-(--lh-title)">
            {difference === 0
              ? t('same')
              : t(difference < 0 ? 'less' : 'more', { amount: format.money(Math.abs(difference)) })}
          </p>
          <p className="mt-2 text-small text-muted">
            {pay < newMinimum ? t('raised', { minimum: format.pounds(newMinimum) }) : t('assumes')}
          </p>
        </div>

        <table className="w-full max-w-2xl border-collapse text-small sm:text-base">
          <thead>
            <tr className="border-b border-ink text-note text-muted sm:text-small">
              <th scope="col" className="py-2 text-start font-medium">
                <span className="sr-only">{t('item')}</span>
              </th>
              {months.map((month) => (
                <th key={month} scope="col" className="py-2 ps-3 text-end font-medium">
                  {format.month(month)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <Row label={tPayroll('gross')}>{slips.map((slip) => format.money(slip.gross))}</Row>
            {rows.map((id) => (
              <Row key={id} label={tLine(id)}>
                {slips.map((slip, index) => cell(slip, index === 0 ? 0 : 1, id))}
              </Row>
            ))}
            <Row label={tPayroll('net')} total>
              {slips.map((slip) => format.money(slip.net))}
            </Row>
            <Row label={t('pays')} quiet>
              {slips.map((slip, index) => cell(slip, index === 0 ? 0 : 1, 'employerInsurance'))}
            </Row>
          </tbody>
        </table>
      </div>
    </MarginFrame>
  );
}

function Row({
  label,
  children,
  total = false,
  quiet = false,
}: {
  label: string;
  children: ReactNode[];
  total?: boolean;
  quiet?: boolean;
}) {
  return (
    <tr
      data-wire="under"
      className={cx(total ? 'font-semibold closing-line' : quiet ? 'text-muted' : 'border-b border-line')}
    >
      <th scope="row" className={cx('py-3 text-start', total ? 'font-semibold' : 'font-normal')}>
        {label}
      </th>
      {children.map((child, index) => (
        <td key={index} className="py-3 ps-3 text-end figures">
          <bdi>{child}</bdi>
        </td>
      ))}
    </tr>
  );
}

/** The old and the new number of each rule. */
function Changes({ changes }: { changes: readonly RuleChange[] }) {
  const t = useTranslations('law');
  const format = useFormat();
  const show = (change: RuleChange, value: number) =>
    change.kind === 'rate' ? format.rate(value) : format.pounds(value);
  return (
    <dl>
      {changes.map((change) => (
        <div key={change.id} className="border-t border-line py-2 text-small">
          <dt>{t(`rules.${change.id}`)}</dt>
          <dd className="mt-0.5 flex items-center gap-2 tabular-nums">
            <s className="text-muted decoration-1">
              <span className="sr-only">{t('was')} </span>
              {show(change, change.before)}
            </s>
            <Icon name="arrow" className="size-4 text-muted" />
            <span className="text-base font-semibold">
              <span className="sr-only">{t('becomes')} </span>
              {show(change, change.after)}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
