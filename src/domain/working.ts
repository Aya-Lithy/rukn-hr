import type { IsoDate, YearMonth } from './date';
import type { SourceId } from './law/sources';
import type { BasisPoints, Money } from './money';

/**
 * The working behind a number, the way an accountant writes it on paper: a few lines, then a total.
 *
 * The rule engine returns this as data and never as text. The interface turns it into words, so the same
 * working reads properly in Arabic and in English, and a test can check it without parsing a sentence.
 */
export interface Working {
  lines: readonly WorkingLine[];
  total: Quantity;
  sources: readonly SourceId[];
}

export interface WorkingLine {
  label: Phrase;
  /** What stands at the end of the line. A line without one is a remark. */
  quantity?: Quantity;
  note?: Phrase;
}

export type Quantity =
  | { kind: 'money'; amount: Money }
  | { kind: 'rate'; rate: BasisPoints }
  | { kind: 'share'; top: number; bottom: number }
  | { kind: 'days'; days: number }
  | { kind: 'hours'; hours: number };

/** A sentence that has not been written yet: which one, and what goes into it. */
export interface Phrase {
  key: string;
  values?: Record<string, PhraseValue>;
}

export type PhraseValue =
  | string
  | number
  | { money: Money }
  | { rate: BasisPoints }
  | { date: IsoDate }
  | { month: YearMonth }
  | { days: number };

export const phrase = (key: string, values?: Record<string, PhraseValue>): Phrase =>
  values ? { key, values } : { key };

export const money = (amount: Money): Quantity => ({ kind: 'money', amount });
export const rate = (value: BasisPoints): Quantity => ({ kind: 'rate', rate: value });
export const share = (top: number, bottom: number): Quantity => ({ kind: 'share', top, bottom });
export const days = (value: number): Quantity => ({ kind: 'days', days: value });
export const hours = (value: number): Quantity => ({ kind: 'hours', hours: value });
