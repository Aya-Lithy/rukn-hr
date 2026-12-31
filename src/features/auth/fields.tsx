'use client';

import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';
import { cx } from '@/ui/cx';
import { controlStyle, Field, focusFirstMistake, TextField } from '@/ui/field';
import { useWhenLeft } from '@/ui/use-when-left';
import { useFormat } from '@/i18n/client';
import { useAct, useRefusal } from '../use-act';
import type { Answer } from '@/server/act';
import { looksLikeEmail, PASSWORD_LENGTH } from './rules';

export function EmailField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  const t = useTranslations('auth');
  return (
    <TextField
      label={t('email')}
      type="email"
      autoComplete="username"
      dir="ltr"
      maxLength={254}
      value={value}
      onChange={onChange}
      error={error}
    />
  );
}

/** People may look at what they type. That prevents more trouble than a row of dots does. */
export function PasswordField({
  isNew = false,
  value,
  onChange,
  error,
}: {
  isNew?: boolean;
  value: string;
  onChange: (value: string) => void;
  error: string | null;
}) {
  const t = useTranslations('auth');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const [isShown, setShown] = useState(false);
  useWhenLeft(() => setShown(false));
  return (
    <Field label={t('password')} hint={isNew && !error && format.text(t('passwordHint'))} error={error}>
      {(control) => (
        <span className="relative block">
          <input
            {...control}
            type={isShown ? 'text' : 'password'}
            autoComplete={isNew ? 'new-password' : 'current-password'}
            autoCapitalize="none"
            spellCheck={false}
            dir="ltr"
            maxLength={200}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className={cx(controlStyle, 'pe-20 rtl:ps-20 rtl:pe-3')}
          />
          <button
            type="button"
            aria-pressed={isShown}
            aria-label={t('showPassword')}
            onClick={() => setShown(!isShown)}
            className="absolute inset-y-1 end-1 min-w-14 rounded-tag px-2.5 text-small font-medium text-muted transition-colors hover:bg-ink/7 hover:text-ink"
          >
            {tCommon(isShown ? 'hide' : 'show')}
          </button>
        </span>
      )}
    </Field>
  );
}

/** What is wrong with a login, or null. Shown only after the first try: nobody likes to be corrected while typing. */
export function useLoginErrors({ email, password }: { email: string; password: string }, isNew: boolean) {
  const t = useTranslations('auth');
  const format = useFormat();
  return {
    email: looksLikeEmail(email) ? null : t('emailBad'),
    password: isNew
      ? password.length >= PASSWORD_LENGTH
        ? null
        : format.text(t('passwordShort'))
      : password
        ? null
        : t('passwordEmpty'),
  };
}

/**
 * The way every form out here works: check, send, and say what is wrong next to the form. A form that is sent
 * goes on to another page, so success needs no message.
 */
export function useEntry(errors: Record<string, string | null>, send: () => Promise<Answer>) {
  const { busy, run } = useAct();
  const say = useRefusal();
  const [wasTried, setTried] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  useWhenLeft(() => {
    setTried(false);
    setRefusal(null);
  });
  const isReady = Object.values(errors).every((error) => error === null);
  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    setRefusal(null);
    if (busy) return;
    if (isReady) {
      run(send, undefined, (code) => setRefusal(say(code)));
    } else {
      focusFirstMistake(event.currentTarget);
    }
  };
  return { busy, onSubmit, refusal, errorOf: (key: string) => (wasTried ? (errors[key] ?? null) : null) };
}
