'use client';

import { useId, type ReactNode } from 'react';
import { cx } from './cx';

/** Two or three views of the same list. A radio group, so the arrow keys work and a screen reader counts them. */
export function Segmented<Value extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: Value;
  onChange: (value: Value) => void;
  options: readonly { value: Value; label: ReactNode; count?: string }[];
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset
      className={cx('inline-flex rounded-control border border-control/55 bg-surface p-0.5', className)}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="flex min-h-9 items-center gap-1.5 rounded-[7px] px-3 text-small font-medium text-muted transition-colors select-none hover:text-ink has-checked:bg-ink has-checked:text-canvas has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
        >
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
          {option.count !== undefined && <span className="font-normal tabular-nums">{option.count}</span>}
        </label>
      ))}
    </fieldset>
  );
}

export function SearchField({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onChange('');
      }}
      className={cx(
        'min-h-10 w-full rounded-control border border-control/55 bg-surface px-3 text-small transition-colors placeholder:text-muted hover:border-ink sm:w-56',
        className,
      )}
    />
  );
}
