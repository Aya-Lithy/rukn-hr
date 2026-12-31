import 'server-only';
import { sql } from 'drizzle-orm';
import type { Transaction } from './client';

/*
 * Two people can press a button at the same moment. These locks make the second one wait for the first, and
 * then decide with fresh facts. Postgres frees them when the transaction ends, whatever happens.
 */

const lock = (tx: Transaction, name: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${name}, 0))`);

/** One change at a time to a person's leave, so two requests cannot spend the same days. */
export const lockLeave = (tx: Transaction, employeeId: string) => lock(tx, `leave:${employeeId}`);

/** The same lock for everyone in a company, always in the same order, so two of these cannot block each other. */
export const lockAllLeave = (tx: Transaction, companyId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('leave:' || id, 0))
    from employees where company_id = ${companyId} order by id`);

/** One change at a time to who can sign in, so two HR people cannot take each other's access away. */
export const lockAccess = (tx: Transaction, companyId: string) => lock(tx, `access:${companyId}`);

/** One change at a time to anything that a payroll reads, so a raise cannot slip in during an approval. */
export const lockPayroll = (tx: Transaction, companyId: string) => lock(tx, `payroll:${companyId}`);
