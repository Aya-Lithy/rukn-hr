'use client';

import { useTranslations } from 'next-intl';
import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { daysInMonth, isIsoDate, makeDate, type IsoDate } from '@/domain/date';
import { readMoney, type Money } from '@/domain/money';
import { cleanDigits } from '@/domain/people/national-id';
import { useFormat } from '@/i18n/client';
import { cx } from './cx';
import { Icon } from './icon';

export interface Labelled {
  label: string;
  /** For a field inside a group that already says what it is. A screen reader still hears the label. */
  hideLabel?: boolean;
  /** Help that is always visible. Never a placeholder, which disappears when it is needed. */
  hint?: ReactNode;
  /** `true` marks a field as wrong while the words stand at the field beside it. */
  error?: string | true | null;
  optional?: boolean;
  className?: string;
}

interface ControlProps {
  id: string;
  'aria-describedby': string | undefined;
  'aria-invalid': true | undefined;
}

export const controlStyle =
  'min-h-11 w-full rounded-control border border-control bg-surface px-3 py-2 text-base text-ink transition-colors hover:border-ink aria-invalid:border-late aria-invalid:bg-late-soft/40 disabled:opacity-60';

/** A label, a control, its help and its error, tied together for the eye and for a screen reader. */
export function Field({
  label,
  hideLabel = false,
  hint,
  error,
  optional = false,
  className,
  children,
}: Labelled & { children: (control: ControlProps) => ReactNode }) {
  const id = useId();
  const t = useTranslations('common');
  const words = error === true ? null : error;
  const describedBy = [hint && `${id}-hint`, words && `${id}-error`].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1.5 block font-medium'}>
        {label}
        {optional && <span className="ms-1.5 text-small font-normal text-muted">({t('optional')})</span>}
      </label>
      {children({
        id,
        'aria-describedby': describedBy || undefined,
        'aria-invalid': error ? true : undefined,
      })}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-small text-muted">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`}>{words}</FieldError>
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1.5 flex items-start gap-1.5 text-small font-medium text-late-ink">
      <Icon name="warning" className="mt-0.5 size-4.5" />
      <span>{children}</span>
    </p>
  );
}

type InputProps = Omit<ComponentProps<'input'>, 'className' | 'onChange' | 'value'> & {
  value: string;
  onChange: (value: string) => void;
};

export function TextField({
  label,
  hint,
  error,
  optional,
  className,
  value,
  onChange,
  ...input
}: Labelled & InputProps) {
  return (
    <Field {...{ label, hint, error, optional, className }}>
      {(control) => (
        <input
          {...input}
          {...control}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={controlStyle}
        />
      )}
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  optional,
  className,
  value,
  onChange,
  ...input
}: Labelled &
  Omit<ComponentProps<'textarea'>, 'className' | 'onChange' | 'value'> & {
    value: string;
    onChange: (value: string) => void;
  }) {
  return (
    <Field {...{ label, hint, error, optional, className }}>
      {(control) => (
        <textarea
          rows={2}
          {...input}
          {...control}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className={cx(controlStyle, 'field-sizing-content')}
        />
      )}
    </Field>
  );
}

export interface Option {
  value: string;
  label: string;
}

/** A real select: the phone shows its own list, and the keyboard works as people expect. */
export function SelectField({
  label,
  hint,
  error,
  optional,
  className,
  value,
  onChange,
  options,
  ...select
}: Labelled &
  Omit<ComponentProps<'select'>, 'className' | 'onChange' | 'value'> & {
    value: string;
    onChange: (value: string) => void;
    options: readonly Option[];
  }) {
  return (
    <Field {...{ label, hint, error, optional, className }}>
      {(control) => (
        <SelectBox {...select} {...control} value={value} onChange={onChange} options={options} />
      )}
    </Field>
  );
}

export function SelectBox({
  value,
  onChange,
  options,
  className,
  ...select
}: Omit<ComponentProps<'select'>, 'onChange' | 'value'> & {
  value: string;
  onChange: (value: string) => void;
  options: readonly Option[];
}) {
  return (
    <span className={cx('relative block', className)}>
      <select
        {...select}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cx(controlStyle, 'appearance-none pe-10')}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      <Icon
        name="down"
        className="pointer-events-none absolute inset-y-0 end-3 my-auto size-4.5 text-muted"
      />
    </span>
  );
}

/**
 * An amount in pounds. It takes Arabic or Latin digits, with or without commas, and tidies up when the person
 * moves on.
 *
 * Something unreadable stays on the screen as it was typed. Then `onChange` gives NaN, which is not the same
 * as an empty field (null): a form must never save "12a" as nothing.
 */
export function MoneyField({
  label,
  hint,
  error,
  optional,
  className,
  value,
  onChange,
  ...input
}: Labelled &
  Omit<ComponentProps<'input'>, 'className' | 'onChange' | 'value'> & {
    value: Money | null;
    onChange: (value: Money | null) => void;
  }) {
  const t = useTranslations('common');
  const format = useFormat();
  const [typing, setTyping] = useState<string | null>(null);
  const isUnreadable = (text: string | null) =>
    text !== null && text.trim() !== '' && readMoney(text) === null;
  // A form can put a new amount here from outside. Then the unreadable text of before must not hide it.
  const typed = isUnreadable(typing) && !Number.isNaN(value) ? null : typing;
  return (
    <Field {...{ label, hint, error, optional, className }}>
      {(control) => (
        <span className="relative block">
          <input
            {...input}
            {...control}
            inputMode="decimal"
            autoComplete="off"
            value={typed ?? (value === null || Number.isNaN(value) ? '' : format.pounds(value))}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              setTyping(event.target.value);
              onChange(event.target.value.trim() === '' ? null : (readMoney(event.target.value) ?? NaN));
            }}
            onBlur={() => setTyping((text) => (isUnreadable(text) ? text : null))}
            className={cx(controlStyle, 'pe-14 figures')}
          />
          <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-small text-muted">
            {t('currency')}
          </span>
        </span>
      )}
    </Field>
  );
}

/** A small whole number, such as hours or days. It treats unreadable text the way `MoneyField` does. */
export function NumberField({
  label,
  hideLabel,
  hint,
  error,
  optional,
  className,
  value,
  onChange,
  suffix,
  allowMinus = false,
  ...input
}: Labelled &
  Omit<ComponentProps<'input'>, 'className' | 'onChange' | 'value'> & {
    value: number | null;
    onChange: (value: number | null) => void;
    suffix?: string;
    allowMinus?: boolean;
  }) {
  const format = useFormat();
  const [typing, setTyping] = useState<string | null>(null);
  const readNumber = (text: string): number | null => {
    if (text.trim() === '') return null;
    const plain = text.trim().replace(/^[\u2212\u061c\u200e-]+/, '-');
    const digits = cleanDigits(plain.replace(/^-/, ''));
    if (!/^\d{1,6}$/.test(digits) || (plain.startsWith('-') && !allowMinus)) return NaN;
    return plain.startsWith('-') ? -Number(digits) : Number(digits);
  };
  const isUnreadable = (text: string | null) => text !== null && Number.isNaN(readNumber(text));
  const typed = isUnreadable(typing) && !Number.isNaN(value) ? null : typing;
  return (
    <Field {...{ label, hideLabel, hint, error, optional, className }}>
      {(control) => (
        <span className="relative block">
          <input
            {...input}
            {...control}
            inputMode={allowMinus ? 'text' : 'numeric'}
            autoComplete="off"
            value={typed ?? (value === null || Number.isNaN(value) ? '' : format.number(value))}
            onFocus={(event) => event.target.select()}
            onChange={(event) => {
              setTyping(event.target.value);
              onChange(readNumber(event.target.value));
            }}
            onBlur={() => setTyping((text) => (isUnreadable(text) ? text : null))}
            className={cx(controlStyle, 'figures', suffix && 'pe-16')}
          />
          {suffix && (
            <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-small text-muted">
              {suffix}
            </span>
          )}
        </span>
      )}
    </Field>
  );
}

/** Moves the focus to the first thing to fix. The fields are marked first, so it waits for the next frame. */
export function focusFirstMistake(form: HTMLFormElement): void {
  requestAnimationFrame(() => {
    const wrong = form.querySelector<HTMLElement>('[aria-invalid="true"]');
    // A group of choices cannot take the focus itself.
    (wrong?.matches('fieldset') ? wrong.querySelector('input') : wrong)?.focus();
  });
}

export interface DateParts {
  day: string;
  month: string;
  year: string;
}
export const noDate: DateParts = { day: '', month: '', year: '' };
export const partsFrom = (date: IsoDate | null): DateParts =>
  date
    ? { day: String(Number(date.slice(8))), month: String(Number(date.slice(5, 7))), year: date.slice(0, 4) }
    : noDate;

/** A finished date, or null while something is missing or impossible. */
export function readDate({ day, month, year }: DateParts): IsoDate | null {
  const [d, m, y] = [day, month, year].map((part) => Number(cleanDigits(part))) as [number, number, number];
  if (!day || !month || !year || !Number.isInteger(d) || !Number.isInteger(y)) return null;
  // "98" is someone in the middle of typing, not the year 98.
  if (y < 1900) return null;
  const date = makeDate(y, m, d);
  return isIsoDate(date) ? date : null;
}

/**
 * A date that people know by heart, such as a birthday. Three parts are quicker than paging back through a
 * calendar, and the month has a name, so 03/04 can never mean two different days.
 */
export function DateField({
  label,
  hint,
  error,
  optional = false,
  className,
  value,
  onChange,
}: Labelled & { value: DateParts; onChange: (value: DateParts) => void }) {
  const id = useId();
  const t = useTranslations('common');
  const format = useFormat();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const year = Number(cleanDigits(value.year)) || 2000;
  const most = value.month ? daysInMonth(year, Number(value.month)) : 31;
  const months = Array.from({ length: 12 }, (_, index) => ({
    value: String(index + 1),
    label: format.monthName(`2000-${String(index + 1).padStart(2, '0')}` as `${number}-${number}`),
  }));
  return (
    <fieldset className={className} aria-describedby={describedBy}>
      <legend className="mb-1.5 font-medium">
        {label}
        {optional && <span className="ms-1.5 text-small font-normal text-muted">({t('optional')})</span>}
      </legend>
      <div className="grid grid-cols-[4rem_minmax(0,1fr)_5.5rem] gap-2">
        <input
          aria-label={t('date.day')}
          aria-invalid={error || Number(cleanDigits(value.day)) > most ? true : undefined}
          inputMode="numeric"
          maxLength={2}
          autoComplete="off"
          value={format.text(cleanDigits(value.day))}
          onFocus={(event) => event.target.select()}
          onChange={(event) => onChange({ ...value, day: cleanDigits(event.target.value) })}
          className={cx(controlStyle, 'text-center')}
        />
        <SelectBox
          aria-label={t('date.month')}
          aria-invalid={error ? true : undefined}
          value={value.month}
          onChange={(month) => onChange({ ...value, month })}
          options={[{ value: '', label: t('date.month') }, ...months]}
        />
        <input
          aria-label={t('date.year')}
          aria-invalid={error ? true : undefined}
          inputMode="numeric"
          maxLength={4}
          autoComplete="off"
          value={format.text(cleanDigits(value.year))}
          onFocus={(event) => event.target.select()}
          onChange={(event) => onChange({ ...value, year: cleanDigits(event.target.value) })}
          className={cx(controlStyle, 'text-center')}
        />
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-small text-muted">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </fieldset>
  );
}

export function Checkbox({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label className={cx('flex items-start gap-3 py-1.5', disabled && 'opacity-60')}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        aria-describedby={hint ? id : undefined}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-tag border border-control bg-surface text-transparent transition-colors peer-checked:border-ink peer-checked:bg-ink peer-checked:text-canvas peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink"
      >
        <Icon name="check" className="size-4" />
      </span>
      <span>
        <span className="font-medium">{label}</span>
        {hint && (
          <span id={id} className="block text-small text-muted">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
}

/** A handful of choices that are all worth seeing at once. */
export function Choices<Value extends string>({
  label,
  hint,
  value,
  onChange,
  options,
  className,
  columns = 'sm:grid-cols-2',
  error,
}: {
  label: string;
  hint?: ReactNode;
  error?: string | null;
  value: Value | null;
  onChange: (value: Value) => void;
  options: readonly { value: Value; label: string; about?: string }[];
  className?: string;
  columns?: string;
}) {
  const name = useId();
  return (
    // The error belongs to the question. One answer alone cannot be wrong, so ARIA does not allow it there.
    <fieldset
      role="radiogroup"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${name}-error` : undefined}
      className={className}
    >
      <legend className="mb-1.5 font-medium">{label}</legend>
      {hint && <p className="mb-2 text-small text-muted">{hint}</p>}
      <div className={cx('grid gap-2', columns)}>
        {options.map((option) => (
          <label
            key={option.value}
            className={cx(
              'flex min-h-11 items-start gap-3 rounded-control border border-control bg-surface px-3 py-2.5 transition-colors hover:border-ink',
              'has-checked:border-ink has-checked:shadow-[inset_0_0_0_1px_var(--color-ink)]',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink',
              error && 'border-late',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span
              aria-hidden="true"
              className="mt-1 grid size-4 shrink-0 place-items-center rounded-full border border-control transition-colors peer-checked:border-ink peer-checked:*:bg-ink"
            >
              <span className="size-2 rounded-full bg-transparent" />
            </span>
            <span className="min-w-0">
              <span className="font-medium">{option.label}</span>
              {option.about && <span className="block text-small text-muted">{option.about}</span>}
            </span>
          </label>
        ))}
      </div>
      <FieldError id={`${name}-error`}>{error}</FieldError>
    </fieldset>
  );
}
