import { cleanDigits } from './national-id';

/**
 * A phone number the way wa.me wants it: the code of the country, then the number, and only digits. Egyptian
 * mobile numbers are written without the country. Anything we cannot read becomes null, because a message to
 * a wrong number is worse than one more tap.
 */
export function whatsAppNumber(phone: string): string | null {
  const typed = cleanDigits(phone);
  const isInternational = /^\s*\+/.test(phone) || typed.startsWith('00');
  const digits = isInternational ? typed.replace(/^\+?0*/, '') : typed;
  if (isInternational) return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
  return /^01[0125]\d{8}$/.test(digits) ? `2${digits}` : null;
}
