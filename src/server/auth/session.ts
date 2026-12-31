import 'server-only';
import { io } from 'next/cache';
import { cookies, headers } from 'next/headers';
import { getLocale } from 'next-intl/server';
import { cache } from 'react';
import { redirect } from '@/i18n/navigation';
import { env } from '../env';
import { findSession, SESSION_DAYS, type Session } from './accounts';
import { SESSION_COOKIE } from './cookie';

/** Who is asking. The answer is read once for a request, however many parts of the page need it. */
export const getSession = cache(async (): Promise<Session | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  // Everything after this line depends on the clock and the database, so no prerender may go past it.
  await io();
  return token ? findSession(token) : null;
});

/**
 * For every page and part of the app that shows private data. It is called next to the data and not in a
 * layout, because a layout does not run again when someone moves between pages.
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (session) return session;
  return redirect({ href: '/sign-in', locale: await getLocale() });
}

export const readToken = async (): Promise<string | undefined> =>
  (await cookies()).get(SESSION_COOKIE)?.value;

export async function rememberSession(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function forgetSession(): Promise<void> {
  (await cookies()).delete({
    name: SESSION_COOKIE,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
  });
}

/**
 * The address of the visitor, for rate limits. A visitor can send any of these headers too, so each one counts
 * only where our own proxy writes over it: the first on Vercel, `x-real-ip` behind nginx. The left side of
 * `x-forwarded-for` is whatever the visitor typed, so only its last entry counts. Without any proxy in front,
 * none of them can be trusted, see .env.example.
 */
export async function clientIp(): Promise<string> {
  const list = await headers();
  return (
    (env.VERCEL ? list.get('x-vercel-forwarded-for') : null) ??
    list.get('x-real-ip') ??
    list.get('x-forwarded-for')?.split(',').at(-1)?.trim() ??
    'unknown'
  );
}
