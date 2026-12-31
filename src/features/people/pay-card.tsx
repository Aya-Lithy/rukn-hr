'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { divideRounded } from '@/domain/money';
import { lastDay, monthOf, type IsoDate, type YearMonth } from '@/domain/date';
import { monthlyPay, salaryOn } from '@/domain/payroll/month';
import { ordinaryMonth } from '@/domain/payroll/offer';
import { useFormat } from '@/i18n/client';
import type { SalaryRecord } from '@/server/people/queries';
import { Button } from '@/ui/button';
import { Card } from '@/ui/card';
import { Why } from '@/ui/margin';
import { Table } from '@/ui/table';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { undoRaise } from './actions';
import { PayDialog } from './pay-dialog';
import { TakeHomeNote } from './pay-notes';

/** What someone earns, what arrives of it, and how it got here. */
export function PayCard({
  employeeId,
  name,
  salaries,
  hasDisability,
  today,
  openMonth,
}: {
  employeeId: string;
  name: string;
  /** The newest first. */
  salaries: readonly SalaryRecord[];
  hasDisability: boolean;
  today: IsoDate;
  /** Null for someone who may look but not change. */
  openMonth: YearMonth | null;
}) {
  const t = useTranslations('people.pay');
  const format = useFormat();
  // Someone who starts next week already has an agreed pay.
  const now = salaryOn(salaries, today) ?? salaries.at(-1) ?? null;
  const month = monthOf(now && now.from > today ? now.from : today);
  const slip = now && ordinaryMonth(now, month, hasDisability);

  return (
    <Card className="pt-4">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-5 pb-4 sm:px-6">
        <div>
          <h2 className="font-medium text-muted">{t('title')}</h2>
          {now && slip ? (
            <>
              <p className="voice text-[2rem] leading-tight">
                {t('monthly', { amount: format.pounds(monthlyPay(now)) })}
              </p>
              <p data-wire="under" className="mt-1 text-small text-muted">
                {t.rich('net', {
                  amount: format.money(slip.net),
                  why: (amount) => (
                    <Why title={t('netTitle')} note={<TakeHomeNote slip={slip} month={month} />}>
                      {amount}
                    </Why>
                  ),
                })}
              </p>
            </>
          ) : (
            <>
              <p className="voice text-heading">{t('none')}</p>
              <p className="text-small text-muted">{t('noneAbout')}</p>
            </>
          )}
        </div>
        {openMonth && <ChangePay {...{ employeeId, name, salaries, openMonth, hasDisability }} />}
      </div>
      {salaries.length > 0 && <PayHistory salaries={salaries} />}
    </Card>
  );
}

function PayHistory({ salaries }: { salaries: readonly SalaryRecord[] }) {
  const t = useTranslations('people.pay');
  const format = useFormat();
  return (
    <Table className="border-t border-line text-small">
      <caption className="sr-only">{t('title')}</caption>
      <tbody className="divide-y divide-line">
        {salaries.map((salary, index) => {
          const before = salaries[index + 1];
          const total = monthlyPay(salary);
          const growth = before && divideRounded((total - monthlyPay(before)) * 10_000, monthlyPay(before));
          const startsMonth = salary.from.endsWith('-01');
          return (
            <tr key={salary.id}>
              <th scope="row" className="py-2.5 text-start font-normal">
                {startsMonth
                  ? t('from', { month: format.month(monthOf(salary.from)) })
                  : t('fromDay', { date: format.date(salary.from) })}
                <span className="block text-note text-muted sm:hidden">{t(`reasons.${salary.reason}`)}</span>
              </th>
              <td className="py-2.5 text-muted max-sm:hidden">{t(`reasons.${salary.reason}`)}</td>
              <td className="py-2.5 text-end figures text-muted">
                {growth !== undefined && growth !== 0 && (
                  <bdi>{`${growth > 0 ? '+' : ''}${format.rate(Math.round(growth / 10) * 10)}`}</bdi>
                )}
              </td>
              <td className="py-2.5 text-end font-medium figures">{format.money(total)}</td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

function ChangePay({
  employeeId,
  name,
  salaries,
  openMonth,
  hasDisability,
}: {
  employeeId: string;
  name: string;
  salaries: readonly SalaryRecord[];
  openMonth: YearMonth;
  hasDisability: boolean;
}) {
  const t = useTranslations('people.pay');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const { run } = useAct();
  // Before the first day at work, the agreed pay is what there is to compare with.
  const payIn = (month: YearMonth) => salaryOn(salaries, lastDay(month)) ?? salaries.at(-1) ?? null;
  return (
    <>
      <Button look="quiet" onClick={() => setOpen(true)}>
        {t(salaries.length > 0 ? 'change' : 'set')}
      </Button>
      <PayDialog
        open={open}
        onClose={() => setOpen(false)}
        {...{ employeeId, name, payIn, openMonth, hasDisability }}
        onSaved={({ amount, month, undo }) =>
          toast.done(
            t('dialog.saved', { name, amount: format.pounds(amount), month: format.month(month) }),
            undo.length > 0
              ? { label: tCommon('undo'), run: () => run(() => undoRaise(undo), () => toast.done(tCommon('undone'))) } // prettier-ignore
              : undefined,
          )
        }
      />
    </>
  );
}
