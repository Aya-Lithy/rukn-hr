'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import { useFormat, useJobOf, useNameOf } from '@/i18n/client';
import { Link } from '@/i18n/navigation';
import type { BalanceRow } from '@/server/leave/queries';
import { Button } from '@/ui/button';
import { Card, CardHead } from '@/ui/card';
import { cx } from '@/ui/cx';
import { Dialog, DialogActions, useSubject } from '@/ui/dialog';
import { Choices, focusFirstMistake, NumberField, TextField } from '@/ui/field';
import { Why } from '@/ui/margin';
import { Head, Heads, NumberCell, rowStyle, Table } from '@/ui/table';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { WorkingNote } from '../why/working-note';
import { adjust } from './actions';

/** Everyone's days for one year, and the working behind each of them. */
export function BalancesTable({ year, rows }: { year: number; rows: readonly BalanceRow[] }) {
  const t = useTranslations('timeOff.balances');
  const tBalance = useTranslations('timeOff.balance');
  const format = useFormat();
  const nameOf = useNameOf();
  const jobOf = useJobOf();
  const changing = useSubject<BalanceRow['person']>();
  const yearText = format.text(String(year));
  const small = 'max-sm:hidden text-muted';

  return (
    <Card>
      <CardHead title={t('title', { year: yearText })}>
        <p className="text-small text-muted">{t('about')}</p>
      </CardHead>
      <Table>
        <Heads>
          <Head>{t('person')}</Head>
          <Head end>{t('entitled')}</Head>
          <Head end className="max-sm:hidden">
            {t('taken')}
          </Head>
          <Head end className="max-sm:hidden">
            {t('planned')}
          </Head>
          <Head end className="max-sm:hidden">
            {t('waiting')}
          </Head>
          <Head end>{t('left')}</Head>
          <Head end>
            <span className="sr-only">{t('adjust')}</span>
          </Head>
        </Heads>
        <tbody className="divide-y divide-line">
          {rows.map((row) => {
            const { person, balance } = row;
            const name = nameOf(person);
            const title = tBalance('leftTitle', { year: yearText });
            return (
              <tr key={person.id} data-wire="under" className={rowStyle}>
                <th scope="row" className="py-2.5 text-start font-normal">
                  <Link
                    href={`/people/${person.id}`}
                    className="font-medium underline-offset-4 group-hover:underline"
                  >
                    {name}
                  </Link>
                  <span className="block text-note text-muted">{jobOf(person)}</span>
                </th>
                <NumberCell className="text-muted">
                  {format.number(balance.entitled + balance.carriedOver + balance.adjusted)}
                </NumberCell>
                <NumberCell className={small}>{format.number(balance.taken)}</NumberCell>
                <NumberCell className={small}>
                  {balance.planned > 0 && format.number(balance.planned)}
                </NumberCell>
                <NumberCell className={small}>
                  {balance.waiting > 0 && format.number(balance.waiting)}
                </NumberCell>
                <NumberCell className={cx('font-semibold', balance.left < 0 && 'text-late-ink')}>
                  <Why
                    title={`${name}: ${title}`}
                    note={<WorkingNote title={name} total={title} working={balance.working} />}
                  >
                    <bdi>{format.number(balance.left)}</bdi>
                  </Why>
                </NumberCell>
                <td className="py-1 text-end">
                  <Button
                    size="small"
                    look="plain"
                    aria-label={t('adjustFor', { name })}
                    onClick={() => changing.open(person)}
                    className="-me-3 text-muted!"
                  >
                    {t('adjust')}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      <AdjustDialog person={changing.subject} open={changing.isOpen} onClose={changing.close} />
    </Card>
  );
}

type Kind = 'carriedOver' | 'manual';

/** Adds days to a balance or takes some away. The reason is kept, so nobody has to remember it later. */
function AdjustDialog({
  person,
  open,
  onClose,
}: {
  person: BalanceRow['person'] | null;
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations('timeOff.balances');
  const nameOf = useNameOf();
  return (
    <Dialog open={open} onClose={onClose} title={person ? t('adjustFor', { name: nameOf(person) }) : ''}>
      {person && <AdjustForm employeeId={person.id} name={nameOf(person)} onClose={onClose} />}
    </Dialog>
  );
}

function AdjustForm({
  employeeId,
  name,
  onClose,
}: {
  employeeId: string;
  name: string;
  onClose: () => void;
}) {
  const t = useTranslations('timeOff.balances');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const form = useId();
  const { busy, run } = useAct();
  const [kind, setKind] = useState<Kind>('manual');
  const [days, setDays] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const badDays = days === null || Number.isNaN(days) || days === 0;
  const badReason = kind === 'manual' && reason.trim() === '';

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (badDays || badReason) return focusFirstMistake(event.currentTarget);
    run(
      () => adjust({ employeeId, days, kind, reason }),
      ({ left }) => {
        onClose();
        toast.done(t('saved', { name, days: tCommon('days', format.count(left)) }));
      },
    );
  };

  return (
    <>
      <form id={form} onSubmit={submit} noValidate className="mt-2 grid gap-5">
        <Choices<Kind>
          label={t('kind')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'carriedOver', label: t('carriedOver') },
            { value: 'manual', label: t('manual') },
          ]}
        />
        <NumberField
          label={t('days')}
          hint={t('daysHint')}
          allowMinus
          value={days}
          onChange={setDays}
          error={tried && badDays ? tCommon('notNumber') : null}
          className="max-w-40"
        />
        <TextField
          label={t('reason')}
          hint={t('reasonHint')}
          optional={kind === 'carriedOver'}
          maxLength={200}
          value={reason}
          onChange={setReason}
          error={tried && badReason ? tCommon('required') : null}
        />
      </form>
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
