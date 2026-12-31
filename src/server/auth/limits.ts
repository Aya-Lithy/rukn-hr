import 'server-only';
import { lt, sql } from 'drizzle-orm';
import type { Database, Transaction } from '../db/client';
import { env } from '../env';
import * as t from '../db/schema';
import { insist } from '../refusal';
import { tokenId } from './tokens';

/**
 * Counts attempts in the database, so the limit holds on every server at once. The key is hashed: this table
 * must not become a list of email addresses.
 */
export async function insistNotTooMany(
  db: Database | Transaction,
  attempt: { what: string; who: string; most: number; minutes: number },
): Promise<void> {
  if (env.RUKN_NO_LIMITS) return;
  const resetsAt = new Date(Date.now() + attempt.minutes * 60_000);
  const [row] = await db
    .insert(t.rateLimits)
    .values({ key: tokenId(`${attempt.what}:${attempt.who}`), count: 1, resetsAt })
    .onConflictDoUpdate({
      target: t.rateLimits.key,
      set: {
        count: sql`case when ${t.rateLimits.resetsAt} < now() then 1 else ${t.rateLimits.count} + 1 end`,
        resetsAt: sql`case when ${t.rateLimits.resetsAt} < now() then excluded.resets_at else ${t.rateLimits.resetsAt} end`,
      },
    })
    .returning({ count: t.rateLimits.count });
  insist(row && row.count <= attempt.most, 'tooMany');
}

export const forgetOldLimits = (db: Database | Transaction) =>
  db.delete(t.rateLimits).where(lt(t.rateLimits.resetsAt, new Date()));
