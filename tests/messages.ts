import type { Locale } from 'next-intl';
import { createTranslator } from 'next-intl';
import ar from '@messages/ar';
import en from '@messages/en';
import { createFormat, type Digits } from '@/i18n/format';
import { createSay, type Say, type Translate } from '@/i18n/say';

export const allMessages = { en, ar };

/*
 * Lists that live on the server, for the tests that check that each entry has a sentence. The tests of the
 * lower layers may not import from src/server, so the lists come through here.
 */
export { historyEvents } from '@/server/history/record';
export { refusalCodes } from '@/server/refusal';

/** Every message of a language by its full name, such as `common.why.ask`. */
export function flatten(messages: object, above = ''): Map<string, string> {
  return new Map(
    Object.entries(messages).flatMap(([name, value]: [string, unknown]) => {
      const key = above ? `${above}.${name}` : name;
      return typeof value === 'string' ? [[key, value] as const] : [...flatten(value as object, key)];
    }),
  );
}

/** A translator that fails the test instead of showing the name of a missing message. */
export function translator(locale: Locale, namespace?: string): Translate {
  const translate = createTranslator({
    locale,
    messages: allMessages[locale],
    namespace: namespace as never,
    timeZone: 'Africa/Cairo',
    onError: (error) => {
      throw error;
    },
  });
  return translate as unknown as Translate;
}

export const sayIn = (locale: Locale, digits: Digits = 'arab'): Say =>
  createSay(translator(locale, 'phrases'), createFormat(locale, digits));
