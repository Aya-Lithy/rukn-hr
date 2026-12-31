import 'server-only';
import { and, eq, gt } from 'drizzle-orm';
import { can, type Role } from '@/domain/access/can';
import { today } from '../clock';
import { lockAccess } from '../db/locks';
import * as t from '../db/schema';
import { asSystem, type Scope } from '../db/scope';
import type { HistoryEvent } from '../history/record';
import type { PersonRef } from '../people/refs';
import { insist } from '../refusal';
import { hrStaysWithout } from './last-hr';
import { newToken, tokenId } from './tokens';

/*
 * HR decides who can sign in. The app's database role cannot read accounts at all, so this file asks outside
 * row-level security. Every query here names the company itself.
 */

const INVITE_DAYS = 7;

export interface AccessRow {
  person: PersonRef;
  /** Null for someone who cannot sign in. */
  role: Role | null;
  email: string | null;
  /** The day an unused invite stops working. */
  invitedUntil: string | null;
  /** What an invite offers first: whoever has a team will need to answer its requests. */
  suggested: Role;
  phone: string | null;
  isSelf: boolean;
}

export async function listAccess(scope: Scope): Promise<AccessRow[]> {
  insist(can(scope, 'company.edit'), 'notAllowed');
  return asSystem(async (db) => {
    const rows = await db
      .select({ person: t.employees, phone: t.employeePrivate.phone })
      .from(t.employees)
      .leftJoin(t.employeePrivate, eq(t.employeePrivate.employeeId, t.employees.id))
      .where(eq(t.employees.companyId, scope.companyId))
      .orderBy(t.employees.code);
    const accounts = await db.select().from(t.accounts).where(eq(t.accounts.companyId, scope.companyId));
    const invites = await db
      .select()
      .from(t.invites)
      .where(and(eq(t.invites.companyId, scope.companyId), gt(t.invites.expiresAt, new Date())));
    const now = today();
    const leads = new Set(rows.map(({ person }) => person.managerId));
    return rows
      .filter(({ person }) => !person.endDate || person.endDate >= now)
      .map(({ person: { id, nameEn, nameAr, jobEn, jobAr }, phone }) => {
        const account = accounts.find((row) => row.employeeId === id);
        const invite = invites.find((row) => row.employeeId === id);
        return {
          person: { id, nameEn, nameAr, jobEn, jobAr },
          role: account?.role ?? null,
          email: account?.email ?? null,
          invitedUntil: invite?.expiresAt.toISOString() ?? null,
          suggested: leads.has(id) ? 'manager' : 'employee',
          phone,
          isSelf: id === scope.employeeId,
        };
      });
  });
}

async function withPerson<T>(
  scope: Scope,
  employeeId: string,
  event: HistoryEvent,
  details: Record<string, string>,
  work: (db: Parameters<Parameters<typeof asSystem>[0]>[0]) => Promise<T>,
): Promise<T> {
  insist(can(scope, 'company.edit'), 'notAllowed');
  const { companyId } = scope;
  return asSystem((db) =>
    db.transaction(async (tx) => {
      await lockAccess(tx, companyId);
      const [person] = await tx
        .select({ id: t.employees.id })
        .from(t.employees)
        .where(and(eq(t.employees.id, employeeId), eq(t.employees.companyId, companyId)));
      insist(person, 'notFound');
      const result = await work(tx);
      await tx
        .insert(t.history)
        .values({ companyId, actorId: scope.employeeId, subjectId: employeeId, event, details });
      return result;
    }),
  );
}

/** Makes a link that works once and for a week. HR sends it however they already talk to the person. */
export async function invite(
  scope: Scope,
  employeeId: string,
  role: Role,
): Promise<{ token: string; until: string }> {
  insist(employeeId !== scope.employeeId, 'notAllowed');
  return withPerson(scope, employeeId, 'access.invited', { role }, async (db) => {
    const token = newToken();
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
    await db.delete(t.invites).where(eq(t.invites.employeeId, employeeId));
    await db.insert(t.invites).values({
      id: tokenId(token),
      companyId: scope.companyId,
      employeeId,
      role,
      expiresAt,
    });
    return { token, until: expiresAt.toISOString() };
  });
}

/** Changes what someone may do, or takes their access away. A company always keeps one HR account. */
export async function setRole(scope: Scope, employeeId: string, role: Role | null): Promise<void> {
  insist(employeeId !== scope.employeeId, 'notAllowed');
  await withPerson(
    scope,
    employeeId,
    role ? 'access.changed' : 'access.removed',
    role ? { role } : {},
    async (db) => {
      insist(role === 'admin' || (await hrStaysWithout(db, scope.companyId, employeeId)), 'lastAdmin');
      // An older link would still give the older role back.
      await db.delete(t.invites).where(eq(t.invites.employeeId, employeeId));
      const own = and(eq(t.accounts.employeeId, employeeId), eq(t.accounts.companyId, scope.companyId));
      if (role) {
        const changed = await db.update(t.accounts).set({ role }).where(own).returning({ id: t.accounts.id });
        insist(changed.length === 1, 'notFound');
      } else {
        await db.delete(t.accounts).where(own);
      }
    },
  );
}
