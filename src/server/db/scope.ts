import 'server-only';
import { sql } from 'drizzle-orm';
import type { Actor } from '@/domain/access/can';
import { database, type Database, type Transaction } from './client';

/** Whose eyes a query looks through. */
export interface Scope extends Actor {
  companyId: string;
}

/**
 * Runs work inside one company, as one person.
 *
 * Everything happens in a single transaction that has stepped down to the `rukn_app` role, so row-level
 * security applies to every statement in it. All settings are local to the transaction: the next user of
 * the same connection starts clean.
 */
export async function inCompany<T>(
  scope: Scope,
  work: (tx: Transaction) => Promise<T>,
  mode: 'read' | 'write' = 'read',
): Promise<T> {
  const db = await database();
  return db.transaction(
    async (tx) => {
      await tx.execute(sql`select
        set_config('app.company_id', ${scope.companyId}, true),
        set_config('app.employee_id', ${scope.employeeId ?? ''}, true),
        set_config('app.is_hr', ${scope.role === 'admin' ? 'on' : 'off'}, true),
        set_config('app.is_manager', ${scope.role === 'manager' ? 'on' : 'off'}, true),
        set_config('role', 'rukn_app', true)`);
      return work(tx);
    },
    // Every number of one call comes from the same moment, even while someone else is saving.
    mode === 'read' ? { isolationLevel: 'repeatable read', accessMode: 'read only' } : undefined,
  );
}

/**
 * Looks through HR's eyes for one narrow question that the person may have answered, but may not see the
 * reasons for. Example: a manager needs a balance, and the balance depends on a birth date. The caller must
 * return the answer only.
 *
 * It is a switch inside the same transaction, so the answer comes from the same moment as everything else.
 * If the work fails, the transaction ends, and the setting ends with it.
 */
export async function throughHr<T>(tx: Transaction, scope: Scope, work: () => Promise<T>): Promise<T> {
  if (scope.role === 'admin') return work();
  await tx.execute(sql`select set_config('app.is_hr', 'on', true)`);
  const answer = await work();
  await tx.execute(sql`select set_config('app.is_hr', 'off', true)`);
  return answer;
}

/**
 * Work that happens outside any company: signing in, signing up, and preparing a demo. It bypasses
 * row-level security, so ESLint only allows it in src/server/auth, src/server/demo and the health check.
 */
export async function asSystem<T>(work: (db: Database | Transaction) => Promise<T>): Promise<T> {
  return work(await database());
}
