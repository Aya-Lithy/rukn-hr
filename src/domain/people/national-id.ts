import { isIsoDate, makeDate, type IsoDate } from '../date';

/**
 * The Egyptian national ID has 14 digits, and it already says when and where a person was born.
 * Reading it saves HR three fields, and three chances to mistype one.
 *
 *   3 010412 02 0124 5
 *   | |      |  |    └ check digit. Its formula is not public, so Rukn does not judge it.
 *   | |      |  └ serial. An odd last digit means male.
 *   | |      └ governorate
 *   | └ birth date, YYMMDD
 *   └ century: 2 is the 1900s, 3 is the 2000s
 */
export const governorates = {
  '01': 'cairo', '02': 'alexandria', '03': 'portSaid', '04': 'suez',
  '11': 'damietta', '12': 'dakahlia', '13': 'sharqia', '14': 'qalyubia', '15': 'kafrElSheikh',
  '16': 'gharbia', '17': 'monufia', '18': 'beheira', '19': 'ismailia',
  '21': 'giza', '22': 'beniSuef', '23': 'fayoum', '24': 'minya', '25': 'asyut', '26': 'sohag',
  '27': 'qena', '28': 'aswan', '29': 'luxor',
  '31': 'redSea', '32': 'newValley', '33': 'matrouh', '34': 'northSinai', '35': 'southSinai',
  '88': 'abroad',
} as const; // prettier-ignore

export type Governorate = (typeof governorates)[keyof typeof governorates];

export interface NationalId {
  value: string;
  birthDate: IsoDate;
  gender: 'female' | 'male';
  governorate: Governorate;
}

export type NationalIdProblem = 'length' | 'century' | 'birthDate' | 'governorate';
export type NationalIdResult = { ok: true; id: NationalId } | { ok: false; problem: NationalIdProblem };

/** Accepts Arabic digits, spaces and dashes, because people paste all of them. */
export const cleanDigits = (text: string): string =>
  text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-\u200e\u200f]/g, '');

export function readNationalId(text: string): NationalIdResult {
  const value = cleanDigits(text);
  if (!/^\d{14}$/.test(value)) return { ok: false, problem: 'length' };

  const century = { '2': 1900, '3': 2000 }[value.charAt(0)];
  if (!century) return { ok: false, problem: 'century' };

  const birthDate = makeDate(
    century + Number(value.slice(1, 3)),
    Number(value.slice(3, 5)),
    Number(value.slice(5, 7)),
  );
  if (!isIsoDate(birthDate)) return { ok: false, problem: 'birthDate' };

  const governorate = governorates[value.slice(7, 9) as keyof typeof governorates];
  if (!governorate) return { ok: false, problem: 'governorate' };

  const gender = Number(value.charAt(12)) % 2 === 1 ? 'male' : 'female';
  return { ok: true, id: { value, birthDate, gender, governorate } };
}
