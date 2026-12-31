import { days, phrase, type Working, type WorkingLine } from '../working';
import type { Entitlement } from './entitlement';

export interface LeaveUse {
  carriedOver: number;
  /** Days that HR added or took away by hand, each with a written reason. */
  adjusted: number;
  taken: number;
  /** Approved, but still ahead. */
  planned: number;
  /** In requests that nobody has answered yet. */
  waiting: number;
}

export interface LeaveBalance extends LeaveUse {
  year: number;
  entitled: number;
  /** What the person can still ask for. */
  left: number;
  working: Working;
}

export const noUse: LeaveUse = { carriedOver: 0, adjusted: 0, taken: 0, planned: 0, waiting: 0 };

export function leaveBalance(entitlement: Entitlement, use: LeaveUse): LeaveBalance {
  const left = entitlement.days + use.carriedOver + use.adjusted - use.taken - use.planned - use.waiting;
  const lines: WorkingLine[] = [
    ...entitlement.working.lines,
    ...(entitlement.segments.length > 1 || use.carriedOver || use.adjusted
      ? [
          {
            label: phrase('leave.entitled', { year: String(entitlement.year) }),
            quantity: days(entitlement.days),
          },
        ]
      : []),
  ];
  const add = (key: string, value: number) => {
    if (value !== 0) lines.push({ label: phrase(key), quantity: days(value) });
  };
  add('leave.carriedOver', use.carriedOver);
  add('leave.adjusted', use.adjusted);
  add('leave.taken', -use.taken);
  add('leave.planned', -use.planned);
  add('leave.waiting', -use.waiting);
  return {
    ...use,
    year: entitlement.year,
    entitled: entitlement.days,
    left,
    working: { lines, total: days(left), sources: ['labour.124', 'labour.125'] },
  };
}

/** The law makes every worker rest at least 15 days a year, six of them in a row. */
export const MINIMUM_REST = { days: 15, inARow: 6 } as const;
