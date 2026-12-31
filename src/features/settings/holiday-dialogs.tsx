'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type SubmitEvent } from 'react';
import { addDays, daysBetween, type IsoDate } from '@/domain/date';
import { thursdayAfter, type HolidayGroup } from '@/domain/law/holidays';
import { useFormat, useNameOf } from '@/i18n/client';
import type { HolidayChange } from '@/server/company/commands';
import type { HolidayView } from '@/server/company/queries';
import { Button } from '@/ui/button';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { Choices, DateField, focusFirstMistake, noDate, readDate, TextField } from '@/ui/field';
import { useAct } from '../use-act';
import { addDayOff, settleHoliday } from './actions';

export type Holiday = HolidayGroup<HolidayView>;

/** "Thursday 7 January" for one day, "9–11 March" for several. */
export function useDays(): (from: IsoDate, to: IsoDate) => string {
  const format = useFormat();
  return (from, to) => (from === to ? format.date(from, 'weekday') : format.range(from, to));
}

type Choice = 'expected' | 'thursday' | 'other';

interface SettleProps {
  today: IsoDate;
  onClose: () => void;
  onSaved: (holiday: Holiday, from: IsoDate, to: IsoDate, change: HolidayChange) => void;
}

/** The Cabinet has spoken: the holiday is on the expected day, or on another one. */
export function SettleDialog({
  holiday,
  open,
  ...form
}: SettleProps & { holiday: Holiday | null; open: boolean }) {
  const t = useTranslations('settings.holidays.settle');
  const format = useFormat();
  const nameOf = useNameOf();
  return (
    <Dialog
      open={open}
      onClose={form.onClose}
      title={holiday ? t('title', { holiday: format.text(nameOf(holiday.days[0]!)) }) : ''}
    >
      {holiday && <SettleForm holiday={holiday} {...form} />}
    </Dialog>
  );
}

function SettleForm({ holiday, today, onClose, onSaved }: SettleProps & { holiday: Holiday }) {
  const t = useTranslations('settings.holidays.settle');
  const tHolidays = useTranslations('settings.holidays');
  const tCommon = useTranslations('common');
  const sayDays = useDays();
  const form = useId();
  const { busy, run } = useAct();
  const [choice, setChoice] = useState<Choice>('expected');
  const [parts, setParts] = useState(noDate);
  const [tried, setTried] = useState(false);

  const { from, to, days } = holiday;
  const isOne = days.length === 1;
  const isKnown = days.every((day) => day.confirmed);
  const thursday = isOne ? thursdayAfter(from) : null;
  const other = readDate(parts);
  const lastOf = (first: IsoDate) => addDays(first, daysBetween(from, to));
  const isBad = choice === 'other' && (!other || other < today);
  const first = { expected: from, thursday, other }[choice];

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (isBad || !first) return focusFirstMistake(event.currentTarget);
    run(
      () => settleHoliday({ ids: days.map((day) => day.id), from: first }),
      (change) => {
        onClose();
        onSaved(holiday, first, lastOf(first), change);
      },
    );
  };

  return (
    <>
      <form id={form} onSubmit={submit} noValidate className="grid gap-5">
        <Choices<Choice>
          label={t(isOne ? 'choose' : 'chooseMany')}
          value={choice}
          onChange={setChoice}
          columns=""
          options={[
            { value: 'expected', label: sayDays(from, to), about: t(isKnown ? 'now' : 'expected') },
            ...(thursday
              ? [{ value: 'thursday' as const, label: sayDays(thursday, thursday), about: t('thursday') }]
              : []),
            { value: 'other', label: t(isOne ? 'other' : 'otherMany') },
          ]}
        />
        {choice === 'other' && (
          <DateField
            label={t(isOne ? 'day' : 'firstDay')}
            value={parts}
            onChange={setParts}
            hint={other && !isBad ? t('result', { day: sayDays(other, lastOf(other)) }) : undefined}
            error={tried && isBad ? t('bad') : null}
          />
        )}
      </form>
      <DialogActions>
        <Button look="quiet" onClick={onClose}>
          {tCommon('cancel')}
        </Button>
        <Button type="submit" form={form} busy={busy}>
          {isKnown ? tCommon('save') : tHolidays('confirm')}
        </Button>
      </DialogActions>
    </>
  );
}

interface NewHolidayProps {
  today: IsoDate;
  onClose: () => void;
  onSaved: (name: string, day: IsoDate, change: HolidayChange) => void;
}

/** A day that is not in the national calendar: a new holiday, or a present from the company. */
export function NewHolidayDialog({ open, ...form }: NewHolidayProps & { open: boolean }) {
  const t = useTranslations('settings.holidays.new');
  return (
    <Dialog open={open} onClose={form.onClose} title={t('title')}>
      <DialogText className="text-muted">{t('about')}</DialogText>
      <NewHolidayForm {...form} />
    </Dialog>
  );
}

function NewHolidayForm({ today, onClose, onSaved }: NewHolidayProps) {
  const t = useTranslations('settings.holidays.new');
  const tSettle = useTranslations('settings.holidays.settle');
  const tCompany = useTranslations('settings.company');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const form = useId();
  const { busy, run } = useAct();
  const [names, setNames] = useState({ nameEn: '', nameAr: '' });
  const [parts, setParts] = useState(noDate);
  const [tried, setTried] = useState(false);
  const day = readDate(parts);
  const isAhead = day !== null && day >= today;
  const hasName = Boolean(names.nameEn.trim() || names.nameAr.trim());
  const order = format.locale === 'ar' ? (['Ar', 'En'] as const) : (['En', 'Ar'] as const);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (!isAhead || !hasName) return focusFirstMistake(event.currentTarget);
    const name = names[`name${order[0]}`].trim() || names[`name${order[1]}`].trim();
    run(
      () => addDayOff({ day, ...names }),
      (change) => {
        onClose();
        onSaved(name, day, change);
      },
    );
  };

  return (
    <>
      <form id={form} onSubmit={submit} noValidate className="mt-5 grid gap-5">
        {order.map((language, index) => (
          <TextField
            key={language}
            label={t(`name${language}`)}
            optional={index === 1}
            lang={language === 'Ar' ? 'ar' : 'en'}
            dir={language === 'Ar' ? 'rtl' : 'ltr'}
            maxLength={120}
            value={names[`name${language}`]}
            onChange={(value) => setNames((now) => ({ ...now, [`name${language}`]: value }))}
            error={tried && !hasName && index === 0 ? tCompany('nameBad') : null}
          />
        ))}
        <DateField
          label={t('day')}
          value={parts}
          onChange={setParts}
          hint={isAhead ? tSettle('result', { day: format.date(day, 'weekday') }) : undefined}
          error={tried && !isAhead ? tSettle('bad') : null}
        />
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
