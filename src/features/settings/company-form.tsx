'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type SubmitEvent } from 'react';
import { useFormat } from '@/i18n/client';
import { Button } from '@/ui/button';
import { Card, CardHead } from '@/ui/card';
import { cx } from '@/ui/cx';
import { FieldError, NumberField, TextField } from '@/ui/field';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { saveCompany, type CompanyDraft } from './actions';

/** In Egypt a week on a calendar starts with Saturday. */
const week = [6, 0, 1, 2, 3, 4, 5] as const;
const MOST_REST_DAYS = 3;
const MOST_EXTRA_DAYS = 30;

const isSame = (a: CompanyDraft, b: CompanyDraft) =>
  a.nameEn === b.nameEn &&
  a.nameAr === b.nameAr &&
  a.extraLeaveDays === b.extraLeaveDays &&
  a.restDays.length === b.restDays.length &&
  a.restDays.every((day) => b.restDays.includes(day));

/** The name of the company, and the two rules it can choose for itself. */
export function CompanyForm({ saved }: { saved: CompanyDraft }) {
  const t = useTranslations('settings.company');
  const tSettings = useTranslations('settings');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const { busy, run } = useAct();
  const [known, setKnown] = useState(saved);
  const [draft, setDraft] = useState(saved);
  const form = useRef<HTMLFormElement>(null);

  // The server sent something newer: our own change, or one that a colleague made meanwhile.
  if (!isSame(known, saved)) {
    setKnown(saved);
    setDraft(saved);
  }

  const set =
    <Key extends keyof CompanyDraft>(key: Key) =>
    (value: CompanyDraft[Key]) =>
      setDraft((now) => ({ ...now, [key]: value }));
  const hasChanged = !isSame(draft, saved);
  const { restDays, extraLeaveDays } = draft;
  const errors = {
    name: draft.nameEn.trim() || draft.nameAr.trim() ? null : t('nameBad'),
    rest: restDays.length >= 1 && restDays.length <= MOST_REST_DAYS ? null : t('restBad'),
    extra:
      Number.isNaN(extraLeaveDays) || extraLeaveDays < 0 || extraLeaveDays > MOST_EXTRA_DAYS
        ? format.text(t('extraBad'))
        : null,
  };

  const save = (next: CompanyDraft, before: CompanyDraft | null) =>
    run(
      () => saveCompany(next),
      ({ recounted }) =>
        toast.done(
          [
            before ? tCommon('saved') : tCommon('undone'),
            recounted > 0 && tSettings('recounted', format.count(recounted)),
          ]
            .filter(Boolean)
            .join(' '),
          before ? { label: tCommon('undo'), run: () => save(before, null) } : undefined,
        ),
    );

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (errors.name || errors.rest || errors.extra)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    else if (hasChanged) save(draft, saved);
  };

  const names = (['En', 'Ar'] as const).map((language, index) => (
    <TextField
      key={language}
      label={t(`name${language}`)}
      lang={language === 'Ar' ? 'ar' : 'en'}
      dir={language === 'Ar' ? 'rtl' : 'ltr'}
      maxLength={120}
      value={draft[`name${language}`]}
      onChange={set(`name${language}`)}
      error={errors.name && ((format.locale === 'ar') === (index === 1) ? errors.name : true)}
    />
  ));

  return (
    <Card>
      <CardHead title={t('title')} />
      <form ref={form} onSubmit={submit} noValidate className="px-5 pt-2 pb-6 sm:px-6">
        <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
          {format.locale === 'ar' ? names.toReversed() : names}
          <fieldset aria-describedby="rest-hint" className="sm:col-span-2">
            <legend className="mb-1.5 font-medium">{t('rest')}</legend>
            <div className="flex flex-wrap gap-2">
              {week.map((day) => (
                <label
                  key={day}
                  className={cx(
                    'grid min-h-11 min-w-16 flex-1 place-items-center rounded-control border border-control bg-surface px-3 font-medium transition-colors select-none hover:border-ink sm:flex-none',
                    'has-checked:border-ink has-checked:bg-ink has-checked:text-canvas has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
                    errors.rest && 'border-late',
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={restDays.includes(day)}
                    aria-invalid={errors.rest ? true : undefined}
                    onChange={(event) =>
                      set('restDays')(
                        event.target.checked
                          ? [...restDays, day].sort()
                          : restDays.filter((one) => one !== day),
                      )
                    }
                  />
                  {format.weekdayName(day)}
                </label>
              ))}
            </div>
            <p id="rest-hint" className="mt-1.5 text-small text-muted">
              {t('restHint')}
            </p>
            <FieldError>{errors.rest}</FieldError>
          </fieldset>
          <NumberField
            label={t('extra')}
            hint={t('extraHint')}
            className="[&_input]:max-w-28"
            value={extraLeaveDays}
            onChange={(value) => set('extraLeaveDays')(value ?? 0)}
            error={errors.extra}
          />
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="submit" busy={busy} aria-disabled={!hasChanged || undefined}>
            {tCommon('save')}
          </Button>
          {hasChanged && (
            <>
              <Button look="plain" onClick={() => setDraft(saved)}>
                {t('reset')}
              </Button>
              <span className="text-small text-muted">{t('unsaved')}</span>
            </>
          )}
        </div>
      </form>
    </Card>
  );
}
