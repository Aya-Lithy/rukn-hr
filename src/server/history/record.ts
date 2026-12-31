import 'server-only';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';

/** Everything that Rukn writes down. Each one has a sentence in messages/, under `history.events`. */
export const historyEvents = [
  'company.created',
  'company.updated',
  'holiday.yearAdded',
  'holiday.added',
  'holiday.confirmed',
  'holiday.moved',
  'holiday.removed',
  'holiday.changeUndone',
  'person.added',
  'person.updated',
  'person.confirmed',
  'person.contractRenewed',
  'person.contractOpen',
  'person.fileReceived',
  'person.fileTakenBack',
  'person.left',
  'person.returned',
  'person.changeUndone',
  'access.invited',
  'access.joined',
  'access.changed',
  'access.removed',
  'pay.changed',
  'pay.changeUndone',
  'pay.itemSet',
  'payroll.approved',
  'leave.asked',
  'leave.recorded',
  'leave.approved',
  'leave.declined',
  'leave.reopened',
  'leave.cancelled',
  'leave.adjusted',
] as const;
export type HistoryEvent = (typeof historyEvents)[number];

/** Writes to the history in the same transaction as the change, so neither can exist without the other. */
export async function record(
  tx: Transaction,
  scope: Scope,
  event: HistoryEvent,
  about: {
    subjectId?: string;
    details?: Record<string, string | number>;
    /** Rukn did it on its own, and not the person who happened to be there. */
    byRukn?: boolean;
  } = {},
): Promise<void> {
  await tx.insert(t.history).values({
    companyId: scope.companyId,
    actorId: about.byRukn ? null : scope.employeeId,
    event,
    subjectId: about.subjectId ?? null,
    details: about.details ?? {},
  });
}
