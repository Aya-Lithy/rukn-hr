'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import { addDays, addYears, maxDate, type IsoDate } from '@/domain/date';
import { useFormat } from '@/i18n/client';
import { Button } from '@/ui/button';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { Choices, DateField, focusFirstMistake, noDate, readDate } from '@/ui/field';
import { LawLinks } from '../why/working-note';
import { useAct } from '../use-act';
import { renew } from './actions';

type Choice = 'year' | 'open' | 'other';

interface Props {
  onClose: () => void;
  employeeId: string;
  name: string;
  contractEnd: IsoDate;
  today: IsoDate;
  onSaved: (until: IsoDate | null) => void;
}

/** What happens after a contract ends. When it already has, the law has answered, and the dialog says so. */
export function RenewDialog({ open, ...form }: Props & { open: boolean }) {
  const t = useTranslations('deadlines.renew');
  return (
    <Dialog open={open} onClose={form.onClose} title={t('title', { name: form.name })}>
      <RenewForm {...form} />
    </Dialog>
  );
}

function RenewForm({ onClose, employeeId, contractEnd, today, onSaved }: Props) {
  const t = useTranslations('deadlines.renew');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const form = useId();
  const { busy, run } = useAct();
  const hasEnded = contractEnd < today;
  const [choice, setChoice] = useState<Choice>(hasEnded ? 'open' : 'year');
  const [other, setOther] = useState(noDate);
  const [tried, setTried] = useState(false);

  // A year is counted from the old end, or from today when that has passed.
  const inYear = addYears(maxDate(contractEnd, addDays(today, -1)), 1);
  const otherDay = readDate(other);
  const isBad = choice === 'other' && (!otherDay || otherDay <= today);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (isBad) return focusFirstMistake(event.currentTarget);
    const until = { year: inYear, open: null, other: otherDay }[choice];
    run(
      () => renew(employeeId, until),
      () => {
        onClose();
        onSaved(until);
      },
    );
  };

  return (
    <>
      <DialogText className="text-muted">
        {t(hasEnded ? 'ended' : 'ends', { date: format.date(contractEnd) })}
      </DialogText>
      {hasEnded && <LawLinks ids={['labour.88']} />}
      <form id={form} onSubmit={submit} noValidate className="mt-5 grid gap-5">
        <Choices<Choice>
          label={t('choose')}
          value={choice}
          onChange={setChoice}
          columns=""
          options={[
            { value: 'year', label: t('year'), about: t('until', { date: format.date(inYear) }) },
            { value: 'open', label: t('open'), about: t('openAbout') },
            { value: 'other', label: t('other') },
          ]}
        />
        {choice === 'other' && (
          <DateField
            label={t('day')}
            value={other}
            onChange={setOther}
            error={tried && isBad ? t('bad') : null}
          />
        )}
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
