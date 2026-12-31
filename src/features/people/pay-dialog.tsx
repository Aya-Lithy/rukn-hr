'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import { firstDay, shiftMonth, type YearMonth } from '@/domain/date';
import { rulesFor } from '@/domain/law/rules';
import type { Money } from '@/domain/money';
import { monthlyPay } from '@/domain/payroll/month';
import { ordinaryMonth } from '@/domain/payroll/offer';
import { useFormat } from '@/i18n/client';
import { Button } from '@/ui/button';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { cx } from '@/ui/cx';
import { Choices, focusFirstMistake, MoneyField, SelectField } from '@/ui/field';
import { useAct } from '../use-act';
import { setPay } from './actions';

export interface CurrentPay {
  basic: Money;
  allowances: Money;
}

type Reason = 'raise' | 'correction';
const MONTHS_AHEAD = 4;

interface Props {
  onClose: () => void;
  employeeId: string;
  name: string;
  /** What someone earns in a month, with the changes that are already planned. Null for no pay yet. */
  payIn: (month: YearMonth) => CurrentPay | null;
  openMonth: YearMonth;
  hasDisability?: boolean;
  /** The lowest pay that the yearly raise allows, when one is due. */
  atLeast?: Money;
  onSaved: (saved: { amount: Money; month: YearMonth; undo: string[] }) => void;
}

/** A new salary, with what it does to the money that arrives, before anything is saved. */
export function PayDialog({ open, ...form }: Props & { open: boolean }) {
  const t = useTranslations('people.pay.dialog');
  return (
    <Dialog open={open} onClose={form.onClose} title={t('title', { name: form.name })} wide>
      <PayForm {...form} />
    </Dialog>
  );
}

function PayForm({ onClose, employeeId, payIn, openMonth, hasDisability = false, atLeast, onSaved }: Props) {
  const t = useTranslations('people.pay.dialog');
  const tPay = useTranslations('people.pay');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const form = useId();
  const { busy, run } = useAct();
  const [month, setMonth] = useState(openMonth);
  // A raise can already be planned for a later month. The comparison is with the pay of the chosen month.
  const now = payIn(month);
  const [basic, setBasic] = useState<Money | null>(now?.basic ?? null);
  const [allowances, setAllowances] = useState<Money | null>(now?.allowances ?? null);
  const [reason, setReason] = useState<Reason>('raise');
  // While an amount is being typed it is wrong most of the time. Rukn waits until the field is left.
  const [isTyping, setTyping] = useState(false);
  const [tried, setTried] = useState(false);

  const isReadable = basic !== null && !Number.isNaN(basic) && !Number.isNaN(allowances);
  const pay = isReadable ? { basic, allowances: allowances ?? 0 } : null;
  const total = pay ? monthlyPay(pay) : 0;
  const minimum = rulesFor(month).minimumWage;
  const missing = pay ? minimum - total : 0;
  const months = Array.from({ length: MONTHS_AHEAD }, (_, index) => shiftMonth(openMonth, index));
  // A correction may move money between the basic salary and the allowances. A raise has to raise the total.
  const isSame =
    pay !== null &&
    now !== null &&
    (reason === 'raise'
      ? total === monthlyPay(now)
      : pay.basic === now.basic && pay.allowances === now.allowances);
  const isLess = pay !== null && now !== null && total < monthlyPay(now);

  const problem = (): string | null => {
    if (Number.isNaN(basic)) return tCommon('notNumber');
    if (tried && basic === null) return tCommon('notNumber');
    if (!pay || isTyping) return null;
    if (missing > 0)
      return t('minimum', {
        minimum: format.pounds(minimum),
        month: format.month(month),
        missing: format.pounds(missing),
      });
    if (isLess && reason === 'raise') return t('less');
    return tried && isSame ? t('same') : null;
  };

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setTyping(false);
    if (!pay || missing > 0 || isSame || (isLess && reason === 'raise'))
      return focusFirstMistake(event.currentTarget);
    run(
      () => setPay(employeeId, { ...pay, from: firstDay(month), reason: now ? reason : 'correction' }),
      ({ undo }) => {
        onClose();
        onSaved({ amount: total, month, undo });
      },
    );
  };

  return (
    <>
      <DialogText className="text-muted">{t('about')}</DialogText>
      <form
        id={form}
        onSubmit={submit}
        onChange={(event) =>
          setTyping(event.target instanceof HTMLInputElement && event.target.type === 'text')
        }
        onBlur={() => setTyping(false)}
        noValidate
        className="mt-5 grid gap-5 sm:grid-cols-2"
      >
        <SelectField
          label={t('month')}
          value={month}
          onChange={(value) => setMonth(value as YearMonth)}
          options={months.map((one) => ({ value: one, label: format.month(one) }))}
          className="sm:max-w-60"
        />
        {now && (
          <Choices<Reason>
            label={t('why')}
            value={reason}
            onChange={setReason}
            columns="grid-cols-2"
            options={[
              { value: 'raise', label: t('raise') },
              { value: 'correction', label: t('correction') },
            ]}
          />
        )}
        <MoneyField
          label={t('basic')}
          value={basic}
          onChange={setBasic}
          className="sm:col-start-1"
          error={problem()}
        />
        <MoneyField
          label={t('allowances')}
          optional
          value={allowances}
          onChange={setAllowances}
          error={Number.isNaN(allowances) ? tCommon('notNumber') : null}
        />
        {atLeast !== undefined && now && total < atLeast && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-muted sm:col-span-2">
            {t('legalRaise', {
              raise: format.pounds(atLeast - monthlyPay(now)),
              total: format.pounds(atLeast),
            })}
            <Button
              size="small"
              look="quiet"
              onClick={() => setBasic(atLeast - (pay?.allowances ?? now.allowances))}
            >
              {t('useIt', { total: format.pounds(atLeast) })}
            </Button>
          </p>
        )}
      </form>
      {pay && <Outcome now={now} after={pay} month={month} hasDisability={hasDisability} />}
      <p className="mt-2 text-note text-muted">{tPay('netRemark', { month: format.month(month) })}</p>
      <DialogActions>
        <Button look="quiet" onClick={onClose}>
          {tCommon('cancel')}
        </Button>
        <Button type="submit" form={form} busy={busy}>
          {tCommon('save')}
        </Button>
      </DialogActions>
    </>
  );
}

/** The old pay and the new pay side by side, worked out by the same engine that makes the payslips. */
function Outcome({
  now,
  after,
  month,
  hasDisability,
}: {
  now: CurrentPay | null;
  after: CurrentPay;
  month: YearMonth;
  hasDisability: boolean;
}) {
  const t = useTranslations('people.pay.dialog');
  const tPayroll = useTranslations('payroll');
  const format = useFormat();
  const next = ordinaryMonth(after, month, hasDisability);
  const old = now && ordinaryMonth(now, month, hasDisability);
  const rows = [
    { label: tPayroll('gross'), old: old?.gross, next: next.gross },
    { label: t('takeHome'), old: old?.net, next: next.net, strong: true },
    { label: t('cost'), old: old?.employerCost, next: next.employerCost },
  ];
  return (
    <table className="mt-6 w-full border-collapse text-small">
      <thead>
        <tr className="border-b border-line text-note text-muted">
          <td />
          {old && (
            <th scope="col" className="py-1.5 ps-3 text-end font-medium">
              {t('before')}
            </th>
          )}
          <th scope="col" className="py-1.5 ps-3 text-end font-medium">
            {t('after')}
          </th>
        </tr>
      </thead>
      <tbody aria-live="polite" className="divide-y divide-line">
        {rows.map((row) => (
          <tr key={row.label} className={row.strong ? 'font-semibold' : undefined}>
            <th scope="row" className={cx('py-2 text-start', !row.strong && 'font-normal')}>
              {row.label}
            </th>
            {old && (
              <td className="py-2 ps-3 text-end font-normal figures text-muted">
                {format.money(row.old ?? 0)}
              </td>
            )}
            <td className="py-2 ps-3 text-end figures">{format.money(row.next)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
