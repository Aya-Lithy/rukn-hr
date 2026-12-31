import { describe, expect, it } from 'vitest';
import { deadlineKinds, fileItems } from '@/domain/deadlines/find';
import { sources } from '@/domain/law/sources';
import { leaveKinds } from '@/domain/leave/kinds';
import { governorates } from '@/domain/people/national-id';
import { everyPart, readMessage, wordsOf, type Part } from '../../tests/icu';
import { allMessages, flatten, historyEvents, refusalCodes, translator } from '../../tests/messages';
import { findUses, isUseOf } from '../../tests/uses';
import { locales, type Locale } from './routing';

const flat = { en: flatten(allMessages.en), ar: flatten(allMessages.ar) };
const names = (parts: readonly Part[], ...types: Part['type'][]): string[] =>
  [
    ...new Set(
      everyPart(parts).flatMap((part) =>
        part.type !== 'text' && types.includes(part.type) ? [part.name] : [],
      ),
    ),
  ].sort();
const pluralsOf = (message: string) =>
  everyPart(readMessage(message)).flatMap((part) => (part.type === 'plural' ? [part] : []));

const choicesOf = (parts: readonly Part[]): string[] => [
  'other',
  ...everyPart(parts).flatMap((part) => (part.type === 'select' ? Object.keys(part.forms) : [])),
];

/** Values for every place in a message. Numbers where the message counts, words everywhere else. */
const valuesFor = (
  parts: readonly Part[],
  count: number,
  choice: string,
): Record<string, string | number> => ({
  ...Object.fromEntries(names(parts, 'value').map((name) => [name, `«${name}»`])),
  ...Object.fromEntries(names(parts, 'plural').map((name) => [name, count])),
  ...Object.fromEntries(names(parts, 'select').map((name) => [name, choice])),
});

describe('the messages of both languages', () => {
  it('have the same names', () => {
    expect([...flat.ar.keys()].sort()).toEqual([...flat.en.keys()].sort());
  });

  it('are never empty, and have no spaces at the ends', () => {
    for (const locale of locales) {
      const untidy = [...flat[locale]].filter(([, message]) => message === '' || message !== message.trim());
      expect(untidy, locale).toEqual([]);
    }
  });

  it('use the same values and tags', () => {
    const places = (locale: Locale, key: string) =>
      names(readMessage(flat[locale].get(key)!), 'value', 'plural', 'select', 'tag');
    // A plural needs `count` and `n`. Which of the two a language writes is its own business.
    const others = (list: string[]) => list.filter((name) => name !== 'count' && name !== 'n');
    const different = [...flat.en.keys()].filter(
      (key) => String(others(places('ar', key))) !== String(others(places('en', key))),
    );
    // These two say it in Arabic without the name, because the verb would have to know if it is a man or a woman.
    expect(different).toEqual(['people.leaving.about', 'settings.access.dialog.what']);
  });

  // 0, 1, 2, 3, 11 and 100 stand for the six forms of Arabic.
  it.each(locales)('can all be written in %s, for every number', (locale) => {
    const t = translator(locale) as unknown as { markup: (key: string, values: object) => string };
    const inBold = (chunks: string) => chunks;
    for (const [key, message] of flat[locale]) {
      const parts = readMessage(message);
      const tags = Object.fromEntries(names(parts, 'tag').map((tag) => [tag, inBold]));
      for (const choice of new Set(choicesOf(parts))) {
        for (const count of [0, 1, 2, 3, 11, 100]) {
          const text = t.markup(key, { ...valuesFor(parts, count, choice), ...tags });
          expect(text.trim(), `${key} with ${count}, ${choice}`).not.toBe('');
          expect(text, `${key} with ${count}, ${choice}`).not.toMatch(/[{}<>]|undefined/);
        }
      }
    }
  });
});

describe('plurals', () => {
  /** In Arabic the number stands at the end, after "how many:", so the words around it never change. */
  const sameForAnyNumber = ['payroll.run.minimum.raised'];

  it('are plurals in Arabic too', () => {
    const lost = [...flat.en].filter(
      ([key, english]) => pluralsOf(english).length > 0 && pluralsOf(flat.ar.get(key)!).length === 0,
    );
    expect(lost.map(([key]) => key)).toEqual(sameForAnyNumber);
  });

  it('have every form that Arabic needs', () => {
    for (const [key, message] of flat.ar) {
      for (const { forms } of pluralsOf(message)) {
        const showsNumber = Object.values(forms).some((form) => names(form, 'value').includes('n'));
        // One sentence for every number: "the weekly rest: Friday and Saturday". It may not show the number.
        if (Object.keys(forms).join() === 'other' && !showsNumber) continue;
        expect('one' in forms || '=1' in forms, `${key}: one`).toBe(true);
        expect('two' in forms || '=2' in forms, `${key}: two`).toBe(true);
        // The noun after a number changes its shape at 3 and again at 11. Without a number it does not.
        if (showsNumber)
          expect(Object.keys(forms), key).toEqual(expect.arrayContaining(['few', 'many', 'other']));
      }
    }
  });

  it('show the number in every form that does not say it in words', () => {
    for (const locale of locales) {
      for (const [key, message] of flat[locale]) {
        for (const { forms } of pluralsOf(message)) {
          const showsIt = (form: readonly Part[]) => names(form, 'value').includes('n');
          if (!Object.values(forms).some(showsIt)) continue;
          const silent = Object.keys(forms).filter(
            (form) => ['few', 'many', 'other'].includes(form) && !showsIt(forms[form] ?? []),
          );
          expect(silent, `${locale} ${key}`).toEqual([]);
        }
      }
    }
  });
});

describe('everything the code can name has words', () => {
  const has = (key: string) => {
    for (const locale of locales) expect(flat[locale].has(key), `${locale}: ${key}`).toBe(true);
  };

  it('each refusal and each answer of a Server Action', () => {
    const codes = [...refusalCodes, 'signedOut', 'broken', 'offline'];
    codes.forEach((code) => has(`refusal.${code}`));
    // And nothing is left over from a code that is gone.
    expect(Object.keys(allMessages.en.refusal).sort()).toEqual(['title', ...codes].sort());
  });

  it('each event of the history', () => {
    const events = [...historyEvents, 'pay.set'];
    events.forEach((event) => has(`history.events.${event}`));
    expect([...flatten(allMessages.en.history.events).keys()].sort()).toEqual(events.sort());
  });

  it('each law, kind of leave, deadline, paper and governorate', () => {
    for (const { law } of Object.values(sources)) has(`phrases.law.${law}`);
    for (const kind of leaveKinds) [`leave.kinds.${kind}`, `leave.about.${kind}`].forEach(has);
    for (const kind of deadlineKinds) has(`deadlines.kinds.${kind}`);
    for (const item of fileItems) has(`people.file.${item}`);
    for (const place of Object.values(governorates)) has(`people.places.${place}`);
  });
});

describe('digits in Arabic', () => {
  const digitsIn = (pattern: RegExp, except?: string) =>
    [...flat.ar]
      .filter(
        ([key, message]) => !key.startsWith(`${except}.`) && pattern.test(wordsOf(readMessage(message))),
      )
      .map(([key]) => key);
  /** This one is about the digits themselves, and shows both kinds. */
  const bothKinds = 'landing.more.arabic.about';
  const uses = findUses();

  it('are always written as 123 in a message', () => {
    expect(digitsIn(/[٠-٩۰-۹]/)).toEqual([bothKinds]);
  });

  it('turn into the digits of the reader wherever the message is written', () => {
    // `say.phrase` does it for every phrase of the engine. The other uses of a phrase still have to do it.
    const engine = digitsIn(/[0-9]/).filter((key) => key.startsWith('phrases.'));
    const own = digitsIn(/[0-9]/, 'phrases').filter((key) => key !== bothKinds);
    const usesOf = (key: string) => uses.filter((use) => isUseOf(use, key));
    expect(
      own.filter((key) => usesOf(key).length === 0),
      'no use was found, so nothing was checked',
    ).toEqual([]);
    const forgotten = [...own, ...engine].flatMap((key) =>
      usesOf(key)
        .filter((use) => !use.inReadersDigits)
        .map((use) => `${key} in ${use.at}`),
    );
    expect(forgotten).toEqual([]);
  });
});
