import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { openBuiltIn, useDatabase, type Database } from './client';
import * as t from './schema';
import { inCompany, type Scope } from './scope';

/*
 * These tests go under the app and ask the database directly. They hold even if every permission check in
 * the TypeScript code is wrong.
 */

let db: Database;
const ids = {
  a: randomUUID(),
  b: randomUUID(),
  hrA: randomUUID(),
  bossA: randomUUID(),
  workerA: randomUUID(),
  hrB: randomUUID(),
};
const as = (role: Scope['role'], employeeId: string, companyId = ids.a): Scope => ({
  role,
  employeeId,
  companyId,
});
const hr = as('admin', ids.hrA);
const boss = as('manager', ids.bossA);
const worker = as('employee', ids.workerA);

/** The reason a statement failed, wherever Drizzle wrapped it. */
const refusal = async (work: Promise<unknown>): Promise<string> => {
  try {
    await work;
    return 'it was allowed';
  } catch (error) {
    const cause = (error as Error).cause;
    return cause instanceof Error ? cause.message : String(error);
  }
};

beforeAll(async () => {
  db = await openBuiltIn('memory://');
  useDatabase(db);
  await db.insert(t.companies).values([
    { id: ids.a, nameEn: 'A', nameAr: 'أ' },
    { id: ids.b, nameEn: 'B', nameAr: 'ب' },
  ]);
  const person = (id: string, companyId: string, code: number, managerId: string | null = null) => ({
    id, companyId, code, managerId, nameEn: `P${code}`, nameAr: 'م', jobEn: 'Job', jobAr: 'عمل', hireDate: '2024-01-01' as const,
  }); // prettier-ignore
  const people = [
    person(ids.hrA, ids.a, 1),
    person(ids.bossA, ids.a, 2),
    person(ids.workerA, ids.a, 3, ids.bossA),
    person(ids.hrB, ids.b, 1),
  ];
  await db.insert(t.employees).values(people);
  for (const { id: employeeId, companyId } of people) {
    await db
      .insert(t.employeePrivate)
      .values({ employeeId, companyId, birthDate: '1990-01-01', gender: 'female' });
    await db
      .insert(t.salaries)
      .values({ employeeId, companyId, from: '2024-01-01', basic: 1_000_000, reason: 'hired' });
    await db.insert(t.leaveRequests).values({
      employeeId,
      companyId,
      kind: 'sick',
      start: '2026-05-03',
      end: '2026-05-03',
      note: 'private',
    });
    await db.insert(t.history).values({ companyId, actorId: employeeId, event: 'test' });
    await db
      .insert(t.payrolls)
      .values({ companyId, month: '2026-05', rulesFrom: '2026-01' })
      .onConflictDoNothing();
    await db.insert(t.payslips).values({
      companyId, employeeId, month: '2026-05', input: {} as never, gross: 1, insurance: 0, tax: 0, martyrs: 0, advance: 0, net: 1,
      employerInsurance: 0, employerCost: 1, taxable: 1,
    }); // prettier-ignore
  }
});

describe('one company never sees another', () => {
  it('protects every table that has a company, including tables added later', async () => {
    const { rows } = (await db.execute(sql`
      select c.relname as name, c.relrowsecurity as secured,
             has_table_privilege('rukn_app', c.oid, 'select') as readable
      from pg_class c
      join pg_attribute a on a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped
      where c.relkind = 'r' and c.relnamespace = 'public'::regnamespace`)) as {
      rows: { name: string; secured: boolean; readable: boolean }[];
    };
    expect(rows.length).toBeGreaterThan(12);
    // Either row-level security is on, or the app's role cannot read the table at all.
    expect(rows.filter((row) => !row.secured && row.readable)).toEqual([]);
  });

  it('hides the other company from every query', async () => {
    await inCompany(hr, async (tx) => {
      for (const table of [
        t.employees,
        t.employeePrivate,
        t.salaries,
        t.leaveRequests,
        t.payslips,
        t.history,
      ]) {
        const rows = await tx.select({ companyId: table.companyId }).from(table);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((row) => row.companyId === ids.a)).toBe(true);
      }
      expect(await tx.select().from(t.companies)).toHaveLength(1);
    });
  });

  it('shows nothing when no company is set', async () => {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('role', 'rukn_app', true)`);
      return tx.select().from(t.employees);
    });
    expect(rows).toEqual([]);
  });

  it('refuses to write into the other company', async () => {
    const insert = inCompany(
      hr,
      (tx) => tx.insert(t.departments).values({ companyId: ids.b, nameEn: 'X', nameAr: 'س' }),
      'write',
    );
    expect(await refusal(insert)).toMatch(/row-level security/);
    const changed = await inCompany(
      hr,
      (tx) =>
        tx
          .update(t.employees)
          .set({ nameEn: 'Hacked' })
          .where(sql`true`)
          .returning({ id: t.employees.id }),
      'write',
    );
    expect(changed.map((row) => row.id)).not.toContain(ids.hrB);
  });

  it('refuses a row that points at a person of the other company', async () => {
    const insert = inCompany(
      hr,
      (tx) =>
        tx
          .insert(t.salaries)
          .values({ companyId: ids.a, employeeId: ids.hrB, from: '2027-01-01', basic: 1, reason: 'raise' }),
      'write',
    );
    expect(await refusal(insert)).toMatch(/foreign key/);
  });

  it('forgets the company as soon as the work is done', async () => {
    await inCompany(hr, (tx) => tx.select().from(t.employees));
    const { rows } = (await db.execute(
      sql`select current_user as who, current_setting('app.company_id', true) as company`,
    )) as {
      rows: { who: string; company: string | null }[];
    };
    expect(rows[0]?.who).not.toBe('rukn_app');
    expect(rows[0]?.company || null).toBeNull();
  });
});

describe('inside a company', () => {
  const salariesSeenBy = (scope: Scope) =>
    inCompany(scope, async (tx) =>
      (await tx.select({ id: t.salaries.employeeId }).from(t.salaries)).map((r) => r.id).sort(),
    );

  it('shows a salary to HR and to its owner, and to nobody else', async () => {
    expect(await salariesSeenBy(hr)).toHaveLength(3);
    expect(await salariesSeenBy(worker)).toEqual([ids.workerA]);
    expect(await salariesSeenBy(boss)).toEqual([ids.bossA]);
  });

  it('shows a leave request to HR, to its owner and to their manager', async () => {
    const seenBy = (scope: Scope) =>
      inCompany(scope, async (tx) =>
        (await tx.select({ id: t.leaveRequests.employeeId }).from(t.leaveRequests)).map((r) => r.id).sort(),
      );
    expect(await seenBy(hr)).toHaveLength(3);
    expect(await seenBy(boss)).toEqual([ids.bossA, ids.workerA].sort());
    expect(await seenBy(worker)).toEqual([ids.workerA]);
  });

  it('lets only HR read the history, and lets everyone add to it', async () => {
    await inCompany(
      worker,
      (tx) => tx.insert(t.history).values({ companyId: ids.a, actorId: ids.workerA, event: 'x' }),
      'write',
    );
    expect(await inCompany(worker, (tx) => tx.select().from(t.history))).toEqual([]);
    expect((await inCompany(hr, (tx) => tx.select().from(t.history))).length).toBeGreaterThan(3);
  });

  it('refuses a raise that someone gives themselves', async () => {
    const raise = inCompany(
      worker,
      (tx) =>
        tx.insert(t.salaries).values({
          companyId: ids.a,
          employeeId: ids.workerA,
          from: '2027-01-01',
          basic: 9e6,
          reason: 'raise',
        }),
      'write',
    );
    expect(await refusal(raise)).toMatch(/row-level security/);
  });

  it('refuses to change or delete a locked payslip, even for HR', async () => {
    const change = () => inCompany(hr, (tx) => tx.update(t.payslips).set({ net: 5 }), 'write');
    const remove = () => inCompany(hr, (tx) => tx.delete(t.payslips), 'write');
    const edit = () =>
      inCompany(hr, (tx) => tx.update(t.history).set({ event: 'nothing happened' }), 'write');
    for (const attempt of [change, remove, edit])
      expect(await refusal(attempt())).toMatch(/permission denied/);
  });

  it('refuses an answer to your own leave request', async () => {
    const approve = inCompany(
      worker,
      (tx) => tx.update(t.leaveRequests).set({ status: 'approved', answeredBy: ids.workerA }),
      'write',
    );
    expect(await refusal(approve)).toMatch(/row-level security/);
  });

  it('refuses it without a name too, and for HR as well', async () => {
    for (const [scope, employeeId] of [
      [worker, ids.workerA],
      [boss, ids.bossA],
      [hr, ids.hrA],
    ] as const) {
      const approve = inCompany(
        scope,
        (tx) =>
          tx
            .update(t.leaveRequests)
            .set({ status: 'approved' })
            .where(eq(t.leaveRequests.employeeId, employeeId)),
        'write',
      );
      expect(await refusal(approve)).toMatch(/row-level security/);
    }
    const row = {
      companyId: ids.a,
      employeeId: ids.workerA,
      kind: 'sick',
      start: '2026-06-01',
      end: '2026-06-01',
    } as const;
    const born = inCompany(
      worker,
      (tx) => tx.insert(t.leaveRequests).values({ ...row, status: 'approved' }),
      'write',
    );
    expect(await refusal(born)).toMatch(/row-level security/);
    const day = inCompany(
      worker,
      async (tx) => {
        const [request] = await tx.insert(t.leaveRequests).values(row).returning({ id: t.leaveRequests.id });
        await tx.insert(t.leaveDays).values({
          companyId: ids.a,
          employeeId: ids.workerA,
          day: '2026-06-01',
          requestId: request!.id,
          approved: true,
        });
      },
      'write',
    );
    expect(await refusal(day)).toMatch(/row-level security/);
  });

  it('still lets the manager answer, and lets the person cancel', async () => {
    const setStatus = (scope: Scope, status: 'approved' | 'cancelled') =>
      inCompany(
        scope,
        (tx) =>
          tx
            .update(t.leaveRequests)
            .set({ status })
            .where(eq(t.leaveRequests.employeeId, ids.workerA))
            .returning({ id: t.leaveRequests.id }),
        'write',
      );
    expect(await setStatus(boss, 'approved')).toHaveLength(1);
    expect(await setStatus(worker, 'cancelled')).toHaveLength(1);
  });

  it('never shows a password or a session to the app role', async () => {
    for (const table of [t.accounts, t.sessions, t.invites]) {
      expect(await refusal(inCompany(hr, (tx) => tx.select().from(table as typeof t.accounts)))).toMatch(
        /permission denied/,
      );
    }
  });

  it('keeps read-only work read-only', async () => {
    const write = inCompany(hr, (tx) =>
      tx.insert(t.departments).values({ companyId: ids.a, nameEn: 'X', nameAr: 'س' }),
    );
    expect(await refusal(write)).toMatch(/read-only transaction/);
  });
});
