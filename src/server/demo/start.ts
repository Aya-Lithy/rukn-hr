import 'server-only';
import { randomUUID } from 'node:crypto';
import { and, count, eq, gt, gte, inArray, isNotNull, isNull, lt, or } from 'drizzle-orm';
import type { Role } from '@/domain/access/can';
import { openSession } from '../auth/accounts';
import { forgetOldLimits, insistNotTooMany } from '../auth/limits';
import { today } from '../clock';
import * as t from '../db/schema';
import { asSystem, type Scope } from '../db/scope';
import { insist } from '../refusal';
import { personas } from './cast';
import { seedDemo, type DemoLanguage } from './seed';

export const DEMO_HOURS = 24;
/** Enough for a busy day, and few enough that nobody can fill the disk by pressing a button. */
const MOST_DEMOS = 500;

/**
 * Opens a private company for one visitor, full of made-up people. Nothing is shared: two visitors can both
 * approve the same request. It disappears after a day.
 */
export async function startDemo(ip: string, language: DemoLanguage = 'en'): Promise<string> {
  return asSystem(async (db) => {
    await insistNotTooMany(db, { what: 'demo', who: ip, most: 20, minutes: 60 });
    // Each new demo clears a few old ones, so no scheduled job is needed.
    const over = await db
      .select({ id: t.companies.id })
      .from(t.companies)
      .where(lt(t.companies.demoUntil, new Date()))
      .limit(10);
    if (over.length > 0) await db.delete(t.companies).where(inArray(t.companies.id, over.map((row) => row.id))); // prettier-ignore
    await forgetOldLimits(db);
    const [open] = await db
      .select({ demos: count() })
      .from(t.companies)
      .where(gt(t.companies.demoUntil, new Date()));
    insist((open?.demos ?? 0) < MOST_DEMOS, 'tooMany');

    return db.transaction(async (tx) => {
      const { companyId, ids } = await seedDemo(
        tx,
        today(),
        new Date(Date.now() + DEMO_HOURS * 3_600_000),
        language,
      );
      const accounts = (Object.entries(personas) as [Role, number][]).map(([role, code]) => ({
        id: randomUUID(),
        companyId,
        employeeId: ids.get(code)!,
        role,
      }));
      await tx.insert(t.accounts).values(accounts);
      return openSession(tx, accounts.find((account) => account.role === 'admin')!.id);
    });
  });
}

/**
 * Looks at the same demo company as someone else. Works in a demo only.
 *
 * The session before this one stays open. If the visitor clicks on before the answer arrives, the new cookie
 * is lost, and the old one still has to work. All sessions of a demo end with the demo.
 */
export async function becomePersona(scope: Scope, role: Role): Promise<string> {
  return asSystem(async (db) => {
    const [account] = await db
      .select({ id: t.accounts.id })
      .from(t.accounts)
      .innerJoin(t.companies, eq(t.companies.id, t.accounts.companyId))
      .innerJoin(t.employees, eq(t.employees.id, t.accounts.employeeId))
      .where(
        and(
          // The visitor may have given this person a last day. Their session would end the whole demo.
          or(isNull(t.employees.endDate), gte(t.employees.endDate, today())),
          eq(t.accounts.companyId, scope.companyId),
          eq(t.accounts.role, role),
          isNotNull(t.companies.demoUntil),
        ),
      )
      .orderBy(t.accounts.createdAt)
      .limit(1);
    insist(account, 'notAllowed');
    return openSession(db, account.id);
  });
}
