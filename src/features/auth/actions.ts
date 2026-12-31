'use server';

import { z } from 'zod';
import { redirect } from '@/i18n/navigation';
import { isLocale, type Locale } from '@/i18n/routing';
import { answer, type Answer } from '@/server/act';
import { acceptInvite, signIn, signUp } from '@/server/auth/accounts';
import { clientIp, rememberSession } from '@/server/auth/session';
import { isAppPath, PASSWORD_LENGTH } from './rules';

const text = z.string().trim().min(1).max(120);
const email = z.email().max(254);
/** The upper limit keeps a stranger from giving the server a megabyte to hash. */
const newPassword = z.string().min(PASSWORD_LENGTH).max(200);

/** Checks the form, opens the session and goes into the app. */
async function enter(locale: Locale, open: (ip: string) => Promise<string>, to = '/home'): Promise<Answer> {
  const result = await answer(async () => rememberSession(await open(await clientIp())));
  return result.ok
    ? redirect({ href: to, locale: isLocale(locale) ? locale : 'en' })
    : { ok: false, code: result.code };
}

/** `next` is the page that someone wanted before they were asked to sign in. */
export async function signInWith(
  input: { email: string; password: string },
  locale: Locale,
  next: string | null,
): Promise<Answer> {
  return enter(
    locale,
    (ip) => signIn(z.object({ email, password: z.string().min(1).max(200) }).parse(input), ip),
    isAppPath(next) ? next : undefined,
  );
}

const company = z.object({ company: text, name: text, job: text, email, password: newPassword });
export type CompanyStart = z.input<typeof company>;

export async function startCompany(input: CompanyStart, locale: Locale): Promise<Answer> {
  return enter(locale, (ip) => signUp(company.parse(input), ip));
}

export async function join(
  input: { token: string; email: string; password: string },
  locale: Locale,
): Promise<Answer> {
  return enter(locale, (ip) =>
    acceptInvite(z.object({ token: z.string().max(200), email, password: newPassword }).parse(input), ip),
  );
}
