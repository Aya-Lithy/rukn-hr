import type { SourceId } from '../law/sources';

export const leaveKinds = [
  'annual',
  'casual',
  'sick',
  'maternity',
  'birth',
  'hajj',
  'exam',
  'unpaid',
] as const;
export type LeaveKind = (typeof leaveKinds)[number];

export interface LeaveRule {
  /** Working days skip rest days and holidays. Calendar days count every day. */
  counts: 'working' | 'calendar';
  /** Comes out of the annual balance. */
  usesBalance: boolean;
  paid: boolean;
  source?: SourceId;
}

export const leaveRules: Record<LeaveKind, LeaveRule> = {
  annual: { counts: 'working', usesBalance: true, paid: true, source: 'labour.124' },
  casual: { counts: 'working', usesBalance: true, paid: true, source: 'labour.128' },
  sick: { counts: 'calendar', usesBalance: false, paid: true, source: 'labour.131' },
  maternity: { counts: 'calendar', usesBalance: false, paid: true, source: 'labour.54' },
  birth: { counts: 'calendar', usesBalance: false, paid: true, source: 'labour.128' },
  hajj: { counts: 'calendar', usesBalance: false, paid: true, source: 'labour.130' },
  exam: { counts: 'calendar', usesBalance: false, paid: true, source: 'labour.126' },
  unpaid: { counts: 'calendar', usesBalance: false, paid: false },
};

export const isLeaveKind = (value: unknown): value is LeaveKind => leaveKinds.includes(value as LeaveKind);
