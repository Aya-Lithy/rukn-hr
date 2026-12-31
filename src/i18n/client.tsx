'use client';

import { useLocale, useTranslations } from 'next-intl';
import { createContext, use, type ReactNode } from 'react';
import { createFormat, type Digits, type Format } from './format';
import { createSay, type Say, type Translate } from './say';

const DigitsContext = createContext<Digits | Promise<Digits>>('arab');

/**
 * Tells the page which digits to use. The app passes a promise, because the answer is in a cookie: only the
 * parts of the page that show a number wait for it.
 */
export function DigitsProvider({
  digits,
  children,
}: {
  digits: Digits | Promise<Digits>;
  children: ReactNode;
}) {
  return <DigitsContext value={digits}>{children}</DigitsContext>;
}

export function useFormat(): Format {
  const locale = useLocale();
  const digits = use(DigitsContext);
  if (locale !== 'ar') return createFormat(locale, 'latn');
  return createFormat(locale, typeof digits === 'string' ? digits : use(digits));
}

export function useSay(): Say {
  const translate = useTranslations('phrases');
  return createSay(translate as unknown as Translate, useFormat());
}

export function useNameOf(): (thing: { nameEn: string; nameAr: string }) => string {
  const locale = useLocale();
  return (thing) => (locale === 'ar' ? thing.nameAr : thing.nameEn);
}

export function useJobOf(): (person: { jobEn: string; jobAr: string }) => string {
  const locale = useLocale();
  return (person) => (locale === 'ar' ? person.jobAr : person.jobEn);
}
