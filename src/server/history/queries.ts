import 'server-only';
import { and, desc, eq, inArray, lt } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { TIME_ZONE, todayIn, type IsoDate } from '@/domain/date';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { loadRefs, type PersonRef } from '../people/refs';
import { insist } from '../refusal';
import { historyEvents, type HistoryEvent } from './record';

export interface HistoryEntry {
  id: number;
  at: string;
  /** The day it happened, by the clock of the company. */
  day: IsoDate;
  event: HistoryEvent;
  actor: PersonRef | null;
  subject: PersonRef | null;
  details: Record<string, string | number>;
}

const isKnown = (event: string): event is HistoryEvent => historyEvents.includes(event as HistoryEvent);

export async function loadHistory(
  tx: Transaction,
  filter: { subjectId?: string; before?: number; limit: number },
): Promise<HistoryEntry[]> {
  const rows = await tx
    .select()
    .from(t.history)
    .where(
      and(
        // An older or newer version of Rukn may have written events that this one has no sentence for.
        inArray(t.history.event, [...historyEvents]),
        filter.subjectId ? eq(t.history.subjectId, filter.subjectId) : undefined,
        filter.before ? lt(t.history.id, filter.before) : undefined,
      ),
    )
    .orderBy(desc(t.history.id))
    .limit(filter.limit);
  const refs = await loadRefs(tx);
  return rows.flatMap((row) =>
    isKnown(row.event)
      ? {
          id: row.id,
          at: row.at.toISOString(),
          day: todayIn(TIME_ZONE, row.at),
          event: row.event,
          actor: (row.actorId && refs.get(row.actorId)) || null,
          subject: (row.subjectId && refs.get(row.subjectId)) || null,
          details: row.details,
        }
      : [],
  );
}

const PAGE = 40;

export interface HistoryPage {
  entries: HistoryEntry[];
  /** Where the next page starts, or null at the end. */
  next: number | null;
  /** The person it is about, when only one was asked for. */
  subject: PersonRef | null;
  today: IsoDate;
}

/** Who did what, newest first. `before` is the id of the last entry on the page above. */
export async function listHistory(
  scope: Scope,
  { before, subjectId }: { before?: number; subjectId?: string } = {},
): Promise<HistoryPage> {
  insist(can(scope, 'history.read'), 'notAllowed');
  return inCompany(scope, async (tx) => {
    const subject = subjectId ? ((await loadRefs(tx)).get(subjectId) ?? null) : null;
    insist(subject || !subjectId, 'notFound');
    const found = await loadHistory(tx, { before, subjectId, limit: PAGE + 1 });
    const entries = found.slice(0, PAGE);
    return {
      entries,
      next: found.length > PAGE ? (entries.at(-1)?.id ?? null) : null,
      subject,
      today: today(),
    };
  });
}
