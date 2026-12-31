import 'server-only';
import { cookies } from 'next/headers';
import { getLocale, getTranslations } from 'next-intl/server';
import { cache } from 'react';
import { createFormat, isDigits, type Digits, type Format } from './format';
import { DIGITS_COOKIE } from './preferences';
import type { Locale } from './routing';
import { createSay, type Say, type Translate } from './say';

/** Which digits this reader wants in Arabic. Reads a cookie, so it can only run inside a Suspense. */
export const getDigits = cache(async (): Promise<Digits> => {
  const value = (await cookies()).get(DIGITS_COOKIE)?.value;
  return isDigits(value) ? value : 'arab';
});

export const getFormat = cache(async (): Promise<Format> => {
  const locale = await getLocale();
  return createFormat(locale, locale === 'ar' ? await getDigits() : 'latn');
});

/** The format of a page that is built ahead of time, before anyone has chosen anything. */
export async function getStaticFormat(): Promise<Format> {
  return createFormat(await getLocale(), 'arab');
}

export const getSay = cache(async (): Promise<Say> => {
  const [translate, format] = await Promise.all([getTranslations('phrases'), getFormat()]);
  return createSay(translate as unknown as Translate, format);
});

type Named = { nameEn: string; nameAr: string };

/** People, teams and companies have a name in both languages. */
export async function getNameOf(): Promise<(thing: Named) => string> {
  const locale: Locale = await getLocale();
  return (thing) => (locale === 'ar' ? thing.nameAr : thing.nameEn);
}
