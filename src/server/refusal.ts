/** The reasons Rukn may say no. Each one has a sentence in messages/, under `refusal`. */
export const refusalCodes = [
  'notAllowed',
  'notFound',
  'invalid',
  'alreadyAnswered',
  'alreadyStarted',
  'leaveRefused',
  'detailsMissing',
  'monthLocked',
  'monthNotReady',
  'earlierMonthOpen',
  'belowMinimumWage',
  'tooYoung',
  'idTaken',
  'dayTaken',
  'emailTaken',
  'wrongPassword',
  'accessEnded',
  'lastAdmin',
  'linkExpired',
  'tooMany',
] as const;
export type RefusalCode = (typeof refusalCodes)[number];

/** A "no" that the person should read. Any other error is a bug, and they get a general message instead. */
export class Refusal extends Error {
  constructor(readonly code: RefusalCode) {
    super(code);
    this.name = 'Refusal';
  }
}

export function insist(condition: unknown, code: RefusalCode): asserts condition {
  if (!condition) throw new Refusal(code);
}
