import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addMonths, addYears, fromDayNumber, toDayNumber } from '../date';
import { isOldEnough, PROBATION_MONTHS, probationEnd } from './employment';
import { cleanDigits, governorates, readNationalId } from './national-id';
import { whatsAppNumber } from './phone';

const anyDay = fc
  .integer({ min: toDayNumber('1950-01-01'), max: toDayNumber('2030-12-31') })
  .map(fromDayNumber);

describe('probation (Article 90)', () => {
  it('ends the day before the same day of a later month', () => {
    expect(probationEnd('2027-01-03', 3)).toBe('2027-04-02');
    expect(probationEnd('2027-01-01', 1)).toBe('2027-01-31');
    // There is no 31 February, so the last day is counted from the end of that month.
    expect(probationEnd('2026-12-31', 2)).toBe('2027-02-27');
  });

  it('does not exist for someone who starts for good', () => {
    expect(probationEnd('2027-01-03', 0)).toBeNull();
  });

  it('is never longer than three months', async () => {
    await fc.assert(
      fc.property(anyDay, fc.integer({ min: 1, max: PROBATION_MONTHS }), (hired, months) => {
        const end = probationEnd(hired, months)!;
        expect(end >= hired && end < addMonths(hired, 3)).toBe(true);
      }),
    );
  });
});

describe('the youngest age for work (Article 62)', () => {
  it('is reached on the fifteenth birthday, not a day before', () => {
    expect(isOldEnough('2012-01-03', '2027-01-03')).toBe(true);
    expect(isOldEnough('2012-01-04', '2027-01-03')).toBe(false);
  });

  it('treats someone born on 29 February like everyone else', () => {
    expect(isOldEnough('2012-02-29', '2027-02-28')).toBe(true);
    expect(isOldEnough('2012-02-29', '2027-02-27')).toBe(false);
  });

  it('is never reached by someone younger, such as a birthday typed with the wrong year', async () => {
    const age = fc.integer({ min: 0, max: 14 });
    await fc.assert(
      fc.property(anyDay, age, (hired, years) => {
        expect(isOldEnough(addYears(hired, -years), hired)).toBe(false);
        expect(isOldEnough(addYears(hired, -years - 16), hired)).toBe(true);
      }),
    );
  });
});

describe('a national ID', () => {
  it('gives back the birthday and the gender it was made from', async () => {
    const codes = Object.keys(governorates);
    const written = fc.record({
      birth: anyDay,
      code: fc.constantFrom(...codes),
      serial: fc.integer({ min: 0, max: 9999 }),
      check: fc.integer({ min: 0, max: 9 }),
    });
    await fc.assert(
      fc.property(written, ({ birth, code, serial, check }) => {
        const number = `${birth < '2000-01-01' ? 2 : 3}${birth.slice(2).replaceAll('-', '')}${code}${String(serial).padStart(4, '0')}${check}`;
        const arabic = number.replace(/\d/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]!);
        for (const text of [number, arabic, `${number.slice(0, 7)} ${number.slice(7)}`]) {
          expect(readNationalId(text)).toMatchObject({
            ok: true,
            id: { value: number, birthDate: birth, gender: serial % 2 === 1 ? 'male' : 'female' },
          });
        }
      }),
    );
  });

  it('is cleaned of the marks that a paste brings along', () => {
    expect(cleanDigits('\u200f۳۰۱-۰۴ ١٢\u200e')).toBe('3010412');
  });
});

describe('a phone number for WhatsApp', () => {
  it.each([
    ['01001234567', '201001234567'],
    ['٠١٠٠ ١٢٣ ٤٥٦٧', '201001234567'],
    ['0020 100-123-4567', '201001234567'],
    ['00966 50 123 4567', '966501234567'],
  ])('reads %s', (typed, number) => {
    expect(whatsAppNumber(typed)).toBe(number);
  });

  it.each([
    ['+20 100 123 4567', '201001234567'],
    ['+966 50 123 4567', '966501234567'],
  ])('reads %s', (typed, number) => {
    expect(whatsAppNumber(typed)).toBe(number);
  });

  it.each(['', '03 1234567', '0130 1234567', '0100 123 456', 'ask Mona', '+20'])(
    'gives up on "%s", instead of guessing',
    (typed) => {
      expect(whatsAppNumber(typed)).toBeNull();
    },
  );
});
