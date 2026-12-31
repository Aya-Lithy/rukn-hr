import createMiddleware from 'next-intl/middleware';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from './i18n/routing';
import { SESSION_COOKIE } from './server/auth/cookie';

const chooseLanguage = createMiddleware(routing);
const APP = /^\/(en|ar)(\/(?:home|people|time-off|payroll|payslips|deadlines|history|settings)(?:\/.*)?)$/;

/**
 * Sends a visitor to the language of their browser, and someone without a session to the sign-in page.
 *
 * This is a shortcut and not a lock: it only looks whether a cookie is there. The real check happens in each
 * page and each action, next to the data.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const [, locale, page] = APP.exec(pathname) ?? [];
  if (locale && !request.cookies.has(SESSION_COOKIE)) {
    const signIn = new URL(`/${locale}/sign-in`, request.url);
    // After signing in, people land on the page that they asked for.
    if (page !== '/home') signIn.searchParams.set('next', `${page}${search}`);
    return NextResponse.redirect(signIn);
  }
  return chooseLanguage(request);
}

export const config = { matcher: ['/((?!api|_next|.*\\..*).*)'] };
