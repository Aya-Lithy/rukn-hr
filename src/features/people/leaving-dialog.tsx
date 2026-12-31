'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import type { IsoDate } from '@/domain/date';
import { Button } from '@/ui/button';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { DateField, focusFirstMistake, partsFrom, readDate } from '@/ui/field';
import { useAct } from '../use-act';
import { endWork } from './actions';

interface Props {
  onClose: () => void;
  employeeId: string;
  name: string;
  /** The first day at work, where the page knows it. The server checks it in any case. */
  hireDate?: IsoDate;
  suggested: IsoDate;
  onSaved: (lastDay: IsoDate) => void;
}

/** Someone is leaving. It only sets a date, so it can be taken back until that month is paid. */
export function LeavingDialog({ open, ...form }: Props & { open: boolean }) {
  const t = useTranslations('people.leaving');
  return (
    <Dialog open={open} onClose={form.onClose} title={t('title', { name: form.name })}>
      <LeavingForm {...form} />
    </Dialog>
  );
}

function LeavingForm({ onClose, employeeId, name, hireDate, suggested, onSaved }: Props) {
  const t = useTranslations('people.leaving');
  const tForm = useTranslations('people.form');
  const tCommon = useTranslations('common');
  const form = useId();
  const { busy, run } = useAct();
  const [parts, setParts] = useState(partsFrom(suggested));
  const [tried, setTried] = useState(false);
  const day = readDate(parts);
  const error = !day ? tForm('badDate') : hireDate && day < hireDate ? t('tooEarly') : null;

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (error || !day) return focusFirstMistake(event.currentTarget);
    run(
      () => endWork(employeeId, day),
      () => {
        onClose();
        onSaved(day);
      },
    );
  };

  return (
    <>
      <DialogText className="text-muted">{t('about', { name })}</DialogText>
      <form id={form} onSubmit={submit} noValidate className="mt-5">
        <DateField label={t('day')} value={parts} onChange={setParts} error={tried ? error : null} />
      </form>
      <DialogActions>
        <Button look="quiet" onClick={onClose}>
          {tCommon('cancel')}
        </Button>
        <Button type="submit" form={form} busy={busy}>
          {t('save')}
        </Button>
      </DialogActions>
    </>
  );
}
