/**
 * Money is a whole number of piasters. 1 EGP is 100 piasters.
 *
 * Decimals such as 0.1 cannot be stored exactly in binary, so a payroll built on them drifts by a piaster
 * here and there. Whole numbers never drift.
 */
export type Money = number;

/** A rate in hundredths of a percent. 11.5% is 1150. */
export type BasisPoints = number;

export const BASIS = 10_000;

export const egp = (pounds: number): Money => Math.round(pounds * 100);

/** Divides and rounds to the nearest whole number. Halves go away from zero, as on paper. */
export function divideRounded(numerator: number, denominator: number): number {
  const quotient = Math.abs(numerator) / Math.abs(denominator);
  const rounded = Math.floor(quotient + 0.5);
  // `|| 0` turns -0 into 0, so two equal amounts always compare as equal.
  return Math.sign(numerator) * Math.sign(denominator) * rounded || 0;
}

/** A share of an amount, to the nearest piaster. */
export const percentOf = (amount: Money, rate: BasisPoints): Money => divideRounded(amount * rate, BASIS);

export const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

export const sum = (values: Iterable<number>): number => {
  let total = 0;
  for (const value of values) total += value;
  return total;
};

/** More than anyone earns in a month, and small enough to catch a slipped finger. */
export const LARGEST_AMOUNT: Money = egp(10_000_000);

/**
 * Reads an amount the way people type it: "12,500", "١٢٬٥٠٠٫٥٠" or "12500 ". Returns null for anything that
 * is not an amount, so a typo can never become a salary.
 */
export function readMoney(text: string): Money | null {
  const plain = text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, '.')
    .replace(/[\s,٬،\u200e\u200f]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const amount = egp(Number(plain));
  return amount <= LARGEST_AMOUNT ? amount : null;
}
