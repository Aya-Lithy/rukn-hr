import { describe, expect, it } from 'vitest';
import type { IsoDate } from '@/domain/date';
import { createFormat } from './format';
import { fold, matches } from './search';

const en = createFormat('en', 'arab');
const ar = createFormat('ar', 'arab');
const arLatin = createFormat('ar', 'latn');
const day = (text: string) => text as IsoDate;

describe('numbers and dates', () => {
  it('writes amounts for a column and for a sentence', () => {
    expect(en.money(1_020_000)).toBe('10,200.00');
    expect(en.pounds(1_020_000)).toBe('10,200');
    expect(en.pounds(1_020_050)).toBe('10,200.50');
    expect(ar.money(1_020_050)).toBe('١٠٬٢٠٠٫٥٠');
    expect(arLatin.money(1_020_050)).toBe('10,200.50');
  });

  it('uses a real minus sign, and a plus only when asked', () => {
    expect(en.money(-117_300)).toBe('−1,173.00');
    expect(en.money(5_100, { sign: true })).toBe('+51.00');
    expect(en.money(0, { sign: true })).toBe('0.00');
    expect(ar.money(-117_300)).toContain('−١٬١٧٣٫٠٠');
  });

  it('writes rates without losing the half percent', () => {
    expect(en.rate(1150)).toBe('11.5%');
    expect(en.rate(5)).toBe('0.05%');
    expect(ar.rate(1150)).toContain('١١٫٥');
  });

  it('writes dates in both languages', () => {
    expect(en.date(day('2027-01-01'))).toBe('1 January 2027');
    expect(en.date(day('2026-12-30'), 'weekday')).toBe('Wednesday 30 December');
    expect(ar.date(day('2027-01-01'))).toBe('١ يناير ٢٠٢٧');
    expect(arLatin.date(day('2027-01-01'))).toBe('1 يناير 2027');
    expect(ar.month('2026-12')).toBe('ديسمبر ٢٠٢٦');
  });

  it('shortens a period as far as it stays clear', () => {
    expect(en.range(day('2027-03-09'), day('2027-03-09'))).toBe('9 March');
    expect(en.range(day('2027-03-09'), day('2027-03-11'))).toBe('9–11 March');
    expect(en.range(day('2027-03-30'), day('2027-04-02'))).toBe('30 March – 2 April');
    expect(en.range(day('2026-12-30'), day('2027-01-02'))).toBe('30 December 2026 – 2 January 2027');
  });

  it('shows moments on the clock in Cairo', () => {
    expect(en.moment('2026-12-30T22:30:00Z')).toBe('31 December, 12:30 am');
    expect(en.time('2026-12-30T12:05:00Z')).toBe('2:05 pm');
  });

  it('starts the week on the right names', () => {
    expect(en.weekdayName(0)).toBe('Sunday');
    expect(en.weekdayName(5)).toBe('Friday');
    expect(ar.weekdayName(5)).toBe('الجمعة');
  });

  it('puts the digits of a finished sentence in the digits of the reader', () => {
    expect(ar.text('5 من كل 10,000، أي 0.05%')).toBe('٥ من كل ١٠٬٠٠٠، أي ٠٫٠٥٪');
    expect(arLatin.text('5 من كل 10,000')).toBe('5 من كل 10,000');
    // A comma between words is not part of a number.
    expect(ar.text('في 2026, 3 أيام')).toBe('في ٢٠٢٦, ٣ أيام');
  });
});

describe('search', () => {
  it('forgives the ways people write Arabic', () => {
    expect(fold('أحمد')).toBe(fold('احمد'));
    expect(fold('فاطمة')).toBe(fold('فاطمه'));
    expect(fold('مُحمّد')).toBe('محمد');
  });

  it('finds a person by any part of the name, in either language', () => {
    const salma = ['Salma Adel', 'سلمى عادل', 'Barista'];
    expect(matches('adel', salma)).toBe(true);
    expect(matches('sal ad', salma)).toBe(true);
    expect(matches('سلمي', salma)).toBe(true);
    expect(matches('bar', salma)).toBe(true);
    expect(matches('lma', salma)).toBe(false);
  });

  it('finds a word with or without "al"', () => {
    expect(matches('مرتبات', ['المرتبات'])).toBe(true);
  });
});
