import { describe, expect, it } from 'vitest';
import { toCsv } from './sheet';

describe('the sheet for the accountant', () => {
  it('starts with the mark that makes Excel read Arabic', () => {
    expect(toCsv([['الاسم']])).toBe('\ufeffالاسم\r\n');
  });

  it('keeps numbers plain and quotes text that would break a row', () => {
    expect(toCsv([['Adel, Salma', 8404, 'say "hi"']]).slice(1)).toBe('"Adel, Salma",8404,"say ""hi"""\r\n');
  });

  it('never lets a name run as a formula', () => {
    expect(toCsv([['=HYPERLINK("http://x")', '+20 100', '@me', '-1']]).slice(1)).toBe(
      `"'=HYPERLINK(""http://x"")",'+20 100,'@me,'-1\r\n`,
    );
    // A real negative number is a number.
    expect(toCsv([[-5]]).slice(1)).toBe('-5\r\n');
  });
});
