'use server';

import { roles, type Role } from '@/domain/access/can';
import { redirect } from '@/i18n/navigation';
import { isLocale, type Locale } from '@/i18n/routing';
import { answer, type Answer } from '@/server/act';
import { closeSession } from '@/server/auth/accounts';
import { clientIp, forgetSession, getSession, readToken, rememberSession } from '@/server/auth/session';
import { becomePersona, startDemo } from '@/server/demo/start';
import { insist } from '@/server/refusal';

const languageOf = (value: unknown): Locale => (isLocale(value) ? value : 'en');

export async function openDemo(locale: Locale): Promise<Answer> {
  const result = await answer(async () =>
    rememberSession(await startDemo(await clientIp(), languageOf(locale))),
  );
  return result.ok
    ? redirect({ href: '/home', locale: languageOf(locale) })
    : { ok: false, code: result.code };
}

export async function switchPersona(role: Role, locale: Locale): Promise<Answer> {
  const result = await answer(async () => {
    const session = await getSession();
    insist(session && roles.includes(role), 'notAllowed');
    await rememberSession(await becomePersona(session.scope, role));
  });
  return result.ok
    ? redirect({ href: '/home', locale: languageOf(locale) })
    : { ok: false, code: result.code };
}

export async function signOut(locale: Locale): Promise<Answer> {
  const token = await readToken();
  if (token) await closeSession(token);
  await forgetSession();
  return redirect({ href: '/', locale: languageOf(locale) });
}
