'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import type { YearMonth } from '@/domain/date';
import { percentOf, type Money } from '@/domain/money';
import type { MonthExtras } from '@/domain/payroll/run';
import { useFormat } from '@/i18n/client';
import { Button } from '@/ui/button';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { focusFirstMistake, MoneyField, NumberField } from '@/ui/field';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { savePayItems } from './actions';

type Items = Pick<MonthExtras, 'bonus' | 'overtimeDay' | 'overtimeNight' | 'advance'>;
type Draft = Record<keyof Items, number | null>;

const only = ({ bonus, overtimeDay, overtimeNight, advance }: MonthExtras): Items => ({
  bonus,
  overtimeDay,
  overtimeNight,
  advance,
});

interface Props {
  employeeId: string;
  name: string;
  month: YearMonth;
  extras: MonthExtras;
  gross: Money;
}

/** What belongs to one month only: a bonus, overtime, or an advance to take back. */
export function ExtrasDialog(props: Props) {
  const t = useTranslations('payroll.extras');
  const tSlip = useTranslations('payroll.slip');
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button look="quiet" icon="plus" onClick={() => setOpen(true)}>
        {tSlip('edit')}
      </Button>
      <Dialog
        open={open}
        onClose={close}
        title={t('title', { name: props.name, month: format.month(props.month) })}
      >
        <ExtrasForm {...props} onClose={close} />
      </Dialog>
    </>
  );
}

function ExtrasForm({ employeeId, name, month, extras, gross, onClose }: Props & { onClose: () => void }) {
  const t = useTranslations('payroll.extras');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const form = useId();
  const [draft, setDraft] = useState<Draft>(only(extras));
  const { busy, run } = useAct();
  const before = only(extras);

  const save = (items: Items, undoable: boolean) =>
    run(
      () => savePayItems({ employeeId, month, items }),
      ({ net }) => {
        onClose();
        toast.done(
          t('saved', { name, amount: format.pounds(net), month: format.monthName(month) }),
          undoable ? { label: tCommon('undo'), run: () => save(before, false) } : undefined,
        );
      },
    );

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (Object.values(draft).some(Number.isNaN)) return focusFirstMistake(event.currentTarget);
    save(
      {
        bonus: draft.bonus ?? 0,
        overtimeDay: draft.overtimeDay ?? 0,
        overtimeNight: draft.overtimeNight ?? 0,
        advance: draft.advance ?? 0,
      },
      true,
    );
  };

  const fieldFor = (name: keyof Items) => ({
    value: draft[name] === 0 ? null : draft[name],
    onChange: (value: number | null) => setDraft((now) => ({ ...now, [name]: value })),
    error: Number.isNaN(draft[name]) ? tCommon('notNumber') : null,
  });

  return (
    <>
      <DialogText className="text-muted">{t('about')}</DialogText>
      <form id={form} onSubmit={submit} className="mt-5 grid gap-5 sm:grid-cols-2">
        <MoneyField label={t('bonus')} className="sm:col-span-2" {...fieldFor('bonus')} />
        <NumberField
          label={t('overtimeDay')}
          hint={format.text(t('overtimeDayHint'))}
          suffix={t('hours')}
          {...fieldFor('overtimeDay')}
        />
        <NumberField
          label={t('overtimeNight')}
          hint={format.text(t('overtimeNightHint'))}
          suffix={t('hours')}
          {...fieldFor('overtimeNight')}
        />
        <MoneyField
          label={t('advance')}
          className="sm:col-span-2"
          hint={t('advanceHint', { limit: format.pounds(percentOf(gross, 1000)) })}
          {...fieldFor('advance')}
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
