import 'server-only';
import { and, eq, isNull, ne } from 'drizzle-orm';
import type { Database, Transaction } from '../db/client';
import * as t from '../db/schema';

/**
 * A company always keeps one HR account. Is there another one, besides this person?
 *
 * An account of someone who has a last day at work does not count: it stops working on its own. The function
 * `app.is_last_hr` in the database asks the same for the code that cannot read accounts. Take `lockAccess`
 * first, or two HR people can remove each other at the same moment.
 */
export async function hrStaysWithout(
  db: Database | Transaction,
  companyId: string,
  employeeId: string,
): Promise<boolean> {
  const others = await db
    .select({ id: t.accounts.id })
    .from(t.accounts)
    .innerJoin(t.employees, eq(t.employees.id, t.accounts.employeeId))
    .where(
      and(
        eq(t.accounts.companyId, companyId),
        eq(t.accounts.role, 'admin'),
        ne(t.accounts.employeeId, employeeId),
        isNull(t.employees.endDate),
      ),
    )
    .limit(1);
  return others.length > 0;
}
