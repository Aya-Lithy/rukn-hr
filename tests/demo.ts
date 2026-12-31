import type { Role } from '@/domain/access/can';
import { openBuiltIn, useDatabase, type Database } from '@/server/db/client';
import * as t from '@/server/db/schema';
import type { Scope } from '@/server/db/scope';
import { findSession } from '@/server/auth/accounts';
import { personas } from '@/server/demo/cast';
import { startDemo } from '@/server/demo/start';

/** A fresh Fanar Coffee in a database of its own, and the people who act in the tests. */
export async function openDemo() {
  const db: Database = await openBuiltIn('memory://');
  useDatabase(db);
  const token = await startDemo('test');
  const session = await findSession(token);
  if (!session) throw new Error('The demo did not open a session.');
  const { companyId } = session.scope;
  const people = await db.select({ id: t.employees.id, code: t.employees.code }).from(t.employees);
  const idOf = (code: number): string => {
    const person = people.find((row) => row.code === code);
    if (!person) throw new Error(`Nobody has code ${code}.`);
    return person.id;
  };
  const as = (role: Role, code: number = personas[role]): Scope & { employeeId: string } => ({
    companyId,
    role,
    employeeId: idOf(code),
  });
  return {
    db,
    token,
    session,
    companyId,
    idOf,
    as,
    mona: as('admin'),
    karim: as('manager'),
    salma: as('employee'),
  };
}

export type Demo = Awaited<ReturnType<typeof openDemo>>;
