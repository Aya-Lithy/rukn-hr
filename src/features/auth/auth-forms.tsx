'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/ui/button';
import { FieldError, TextField } from '@/ui/field';
import { useWhenLeft } from '@/ui/use-when-left';
import { join, signInWith, startCompany } from './actions';
import { EmailField, PasswordField, useEntry, useLoginErrors } from './fields';

function EntryForm({
  submit,
  busy,
  refusal,
  children,
  onSubmit,
}: {
  submit: string;
  busy: boolean;
  refusal: string | null;
  children: ReactNode;
  onSubmit: ComponentProps<'form'>['onSubmit'];
}) {
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {children}
      <div>
        <div role="alert" className="*:mt-0 not-empty:mb-4">
          {refusal && <FieldError>{refusal}</FieldError>}
        </div>
        <Button type="submit" busy={busy} className="w-full">
          {submit}
        </Button>
      </div>
    </form>
  );
}

/** A password must not wait in the page for the next person at this computer. */
function useDraft<Draft>(empty: Draft): [Draft, (draft: Draft) => void] {
  const [draft, setDraft] = useState(empty);
  useWhenLeft(() => setDraft(empty));
  return [draft, setDraft];
}

export function SignInForm() {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [draft, setDraft] = useDraft({ email: '', password: '' });
  // The address is read when it is needed. Reading it while drawing would keep this page from being built ahead.
  const { errorOf, ...form } = useEntry(useLoginErrors(draft, false), () =>
    signInWith(draft, locale, new URLSearchParams(location.search).get('next')),
  );
  return (
    <EntryForm submit={t('signIn.submit')} {...form}>
      <EmailField
        value={draft.email}
        onChange={(email) => setDraft({ ...draft, email })}
        error={errorOf('email')}
      />
      <PasswordField
        value={draft.password}
        onChange={(password) => setDraft({ ...draft, password })}
        error={errorOf('password')}
      />
    </EntryForm>
  );
}

export function SignUpForm() {
  const t = useTranslations('auth');
  const tCommon = useTranslations('common');
  const locale = useLocale();
  const [draft, setDraft] = useDraft({ company: '', name: '', job: '', email: '', password: '' });
  const needed = (value: string) => (value.trim() ? null : tCommon('required'));
  const { errorOf, ...form } = useEntry(
    {
      company: needed(draft.company),
      name: needed(draft.name),
      job: needed(draft.job),
      ...useLoginErrors(draft, true),
    },
    () => startCompany(draft, locale),
  );
  const text = (key: 'company' | 'name' | 'job', autoComplete: string) => (
    <TextField
      label={t(`signUp.${key}`)}
      autoComplete={autoComplete}
      maxLength={120}
      value={draft[key]}
      onChange={(value) => setDraft({ ...draft, [key]: value })}
      error={errorOf(key)}
    />
  );
  return (
    <EntryForm submit={t('signUp.submit')} {...form}>
      {text('company', 'organization')}
      <div className="grid gap-5 sm:grid-cols-2">
        {text('name', 'name')}
        {text('job', 'organization-title')}
      </div>
      <EmailField
        value={draft.email}
        onChange={(email) => setDraft({ ...draft, email })}
        error={errorOf('email')}
      />
      <PasswordField
        isNew
        value={draft.password}
        onChange={(password) => setDraft({ ...draft, password })}
        error={errorOf('password')}
      />
    </EntryForm>
  );
}

export function JoinForm({ token }: { token: string }) {
  const t = useTranslations('auth');
  const locale = useLocale();
  const [draft, setDraft] = useDraft({ email: '', password: '' });
  const { errorOf, ...form } = useEntry(useLoginErrors(draft, true), () => join({ token, ...draft }, locale));
  return (
    <EntryForm submit={t('join.submit')} {...form}>
      <EmailField
        value={draft.email}
        onChange={(email) => setDraft({ ...draft, email })}
        error={errorOf('email')}
      />
      <PasswordField
        isNew
        value={draft.password}
        onChange={(password) => setDraft({ ...draft, password })}
        error={errorOf('password')}
      />
    </EntryForm>
  );
}
