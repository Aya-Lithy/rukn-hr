import { firstDay, partsOf, TIME_ZONE, type IsoDate, type YearMonth } from '@/domain/date';
import type { BasisPoints, Money } from '@/domain/money';
import type { Locale } from './routing';

/** Arabic is written with ٠١٢ or with 012, and people feel strongly about it. So the reader chooses. */
export const digitSets = ['arab', 'latn'] as const;
export type Digits = (typeof digitSets)[number];
export const isDigits = (value: unknown): value is Digits => digitSets.includes(value as Digits);

export type DateStyle = 'full' | 'short' | 'day' | 'weekday';

/** Every number and date on the screen goes through one of these. */
export interface Format {
  locale: Locale;
  digits: Digits;
  number: (value: number) => string;
  /** What a plural message needs: `count` picks the form, `n` is what the reader sees. */
  count: (value: number) => { count: number; n: string };
  /** Always with piasters, so amounts in a column line up: 10,200.00 */
  money: (amount: Money, options?: { sign?: boolean }) => string;
  /** For sentences. Drops the piasters when there are none: 10,200 */
  pounds: (amount: Money) => string;
  rate: (rate: BasisPoints) => string;
  date: (date: IsoDate, style?: DateStyle) => string;
  range: (from: IsoDate, to: IsoDate) => string;
  month: (month: YearMonth) => string;
  monthName: (month: YearMonth, style?: 'long' | 'short') => string;
  weekdayName: (weekday: number, style?: 'long' | 'short' | 'narrow') => string;
  time: (moment: string) => string;
  moment: (moment: string) => string;
  list: (items: readonly string[]) => string;
  /** Parts of one line, with the comma of the language: 4 days, 3–6 January */
  join: (parts: readonly string[]) => string;
  /** Puts the digits of a ready sentence in the reader's own digits. */
  text: (sentence: string) => string;
  compare: (a: string, b: string) => number;
}

const MINUS = '\u2212';
const NARROW_SPACES = /[\u202f\u2009\u00a0]/g;

/** A date without a time, at a moment that is the same day everywhere. */
const asDate = (date: IsoDate): Date => {
  const { year, month, day } = partsOf(date);
  return new Date(Date.UTC(year, month - 1, day));
};

function build(locale: Locale, digits: Digits): Format {
  const tag = locale === 'ar' ? `ar-EG-u-nu-${digits}` : 'en-GB';
  const numbers = (options: Intl.NumberFormatOptions) => {
    const format = new Intl.NumberFormat(tag, options);
    // A real minus sign is as wide as a digit. The hyphen that Intl uses is not.
    return (value: number) => format.format(value).replace('-', MINUS);
  };
  const dates = (options: Intl.DateTimeFormatOptions) => {
    const format = new Intl.DateTimeFormat(tag, { timeZone: 'UTC', ...options });
    return (date: IsoDate) => format.format(asDate(date)).replace(NARROW_SPACES, ' ');
  };

  const plain = numbers({ maximumFractionDigits: 2 });
  const whole = numbers({ maximumFractionDigits: 0 });
  const exact = numbers({ minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const signed = numbers({ minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
  const percent = numbers({ style: 'percent', maximumFractionDigits: 2 });

  const dayAndMonth = dates({ day: 'numeric', month: 'long' });
  const dayOnly = dates({ day: 'numeric' });
  const longWeekday = dates({ weekday: 'long' });
  const shortWeekday = dates({ weekday: 'short' });
  const narrowWeekday = dates({ weekday: 'narrow' });
  const longMonth = dates({ month: 'long' });
  const shortMonth = dates({ month: 'short' });
  const yearOnly = numbers({ useGrouping: false, maximumFractionDigits: 0 });
  const clock = new Intl.DateTimeFormat(tag, {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h12',
  });
  const wallDay = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
  const lists = new Intl.ListFormat(tag, { style: 'long', type: 'conjunction' });
  const collator = new Intl.Collator(locale);

  const comma = locale === 'ar' ? '، ' : ', ';
  const year = (date: IsoDate) => yearOnly(partsOf(date).year);
  // Put together by hand instead of by Intl: a server and a browser with different versions of the locale
  // data disagree about commas and spaces, and then React finds two different pages.
  const styles: Record<DateStyle, (date: IsoDate) => string> = {
    full: (date) => `${dayAndMonth(date)} ${year(date)}`,
    short: (date) => `${dayOnly(date)} ${shortMonth(date)} ${year(date)}`,
    day: dayAndMonth,
    weekday: (date) => `${longWeekday(date)} ${dayAndMonth(date)}`,
  };

  const format: Format = {
    locale,
    digits,
    number: plain,
    count: (value) => ({ count: value, n: plain(value) }),
    money: (amount, options) => (options?.sign ? signed : exact)(amount / 100),
    pounds: (amount) => (amount % 100 === 0 ? whole : exact)(amount / 100),
    rate: (rate) => percent(rate / 10_000),
    date: (date, style = 'full') => styles[style](date),
    range: (from, to) => {
      if (from === to) return dayAndMonth(from);
      if (from.slice(0, 7) === to.slice(0, 7)) return `${dayOnly(from)}\u2013${dayAndMonth(to)}`;
      const ends = from.slice(0, 4) === to.slice(0, 4) ? dayAndMonth : styles.full;
      return `${ends(from)} \u2013 ${ends(to)}`;
    },
    month: (month) => `${longMonth(firstDay(month))} ${year(firstDay(month))}`,
    monthName: (month, style = 'long') => (style === 'long' ? longMonth : shortMonth)(firstDay(month)),
    // 4 January 1970 was a Sunday.
    weekdayName: (weekday, style = 'long') =>
      ({ long: longWeekday, short: shortWeekday, narrow: narrowWeekday })[style](
        `1970-01-${String(weekday + 4).padStart(2, '0')}` as IsoDate,
      ),
    time: (moment) => clock.format(new Date(moment)).replace(NARROW_SPACES, ' '),
    moment: (moment) =>
      `${dayAndMonth(wallDay.format(new Date(moment)) as IsoDate)}${comma}${format.time(moment)}`,
    list: (items) => lists.format(items),
    join: (parts) => parts.filter(Boolean).join(comma),
    text: (sentence) =>
      digits === 'latn'
        ? sentence
        : sentence
            .replace(/(\d),(?=\d{3})/g, '$1٬')
            .replace(/(\d)\.(?=\d)/g, '$1٫')
            .replace(/(\d)%/g, '$1٪')
            .replace(/\d/g, (digit) => String.fromCharCode(0x0660 + Number(digit))),
    compare: (a, b) => collator.compare(a, b),
  };
  return format;
}

const built = new Map<string, Format>();

/** Making Intl formatters is slow, so there is one set for each language and digit style. */
export function createFormat(locale: Locale, digits: Digits): Format {
  const used = locale === 'ar' ? digits : 'latn';
  const key = `${locale}-${used}`;
  const known = built.get(key) ?? build(locale, used);
  built.set(key, known);
  return known;
}
