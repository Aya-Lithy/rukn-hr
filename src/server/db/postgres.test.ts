import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openBuiltIn, type Database } from './client';
import { applyMigrations, migrationsFolder } from './migrate';

/* What only a real server can show: the migration script, its roles, and a connection that breaks. */

const server = process.env.TEST_DATABASE_URL;

let db: Database;
let client: Client;
let url: string;

/** The database of this file, with no tables in it again. */
const empty = () =>
  client.query('drop schema public cascade; create schema public; drop schema app, drizzle cascade');

beforeAll(async () => {
  if (!server) return;
  db = await openBuiltIn('memory://');
  const { rows } = (await db.execute(sql`select current_database() as name`)) as { rows: { name: string }[] };
  const address = new URL(server);
  address.pathname = `/${rows[0]?.name}`;
  url = address.href;
  client = new Client({ connectionString: url });
  await client.connect();
});
beforeEach((context) => {
  context.skip(!server, 'needs a real Postgres: set TEST_DATABASE_URL');
});
afterAll(() => client?.end());

describe('the migration script', () => {
  it('applies everything once, also when two deploys start together', async () => {
    await empty();
    const other = new Client({ connectionString: url });
    await other.connect();
    const { entries } = JSON.parse(
      await readFile(path.join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
    ) as { entries: unknown[] };
    const applied = await Promise.all([applyMigrations(client), applyMigrations(other)]);
    await other.end();
    expect(applied.sort()).toEqual([0, entries.length]);
    expect(await applyMigrations(client)).toBe(0);
    const { rows } = await client.query('select from drizzle.__drizzle_migrations');
    expect(rows).toHaveLength(entries.length);
  });

  it('works for a login that is not a superuser, like the owner on a hosted Postgres', async () => {
    const { rows } = await client.query(
      'select rolsuper, rolbypassrls from pg_roles where rolname = current_user',
    );
    expect(rows, 'Use an ordinary login for these tests, see .env.example.').toEqual([
      { rolsuper: false, rolbypassrls: false },
    ]);
  });

  it('leaves nothing behind when a migration fails', async () => {
    await empty();
    const folder = await mkdtemp(path.join(tmpdir(), 'rukn-migrations-'));
    try {
      await cp(migrationsFolder, folder, { recursive: true });
      const last = path.join(folder, '0001_security.sql');
      await writeFile(last, `${await readFile(last, 'utf8')}--> statement-breakpoint\nselect 1 / 0;`);
      await expect(applyMigrations(client, folder)).rejects.toThrow(/division by zero/);
    } finally {
      await rm(folder, { recursive: true });
    }
    const { rows } = await client.query(`select from pg_tables where schemaname in ('public', 'drizzle')`);
    expect(rows).toHaveLength(0);
    await applyMigrations(client);
  });

  it('stops when the app role could see too much', async () => {
    await client.query('create table later (company_id uuid); grant select on later to rukn_app');
    await expect(applyMigrations(client)).rejects.toThrow(
      /can read the table later, which has no row-level security/,
    );
    await client.query('drop table later');
    await expect(applyMigrations(client)).resolves.toBe(0);
  });
});

describe('a lost connection', () => {
  it('never uses up the pool, even if every connection dies just before its next transaction', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await client.query(`set application_name = 'keep'`);
    const useAll = () =>
      Promise.allSettled(
        Array.from({ length: 10 }, () => db.transaction((tx) => tx.execute(sql`select pg_sleep(0.1)`))),
      );
    await useAll(); // Now the pool holds all the ten connections that it may open.
    const killed = client.query(`select pg_terminate_backend(pid) from pg_stat_activity, pg_sleep(0.2)
      where datname = current_database() and backend_type = 'client backend' and application_name <> 'keep'`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    // Node sleeps while the connections die, like a serverless function between two visits. So the pool does
    // not know it yet, and gives out ten dead connections.
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 600);
    const results = await useAll();
    expect(results.map((result) => result.status)).toEqual(Array(10).fill('rejected'));
    await killed;
    const { rows } = (await db.execute(sql`select 1 as fine`)) as { rows: unknown[] };
    expect(rows).toEqual([{ fine: 1 }]);
    log.mockRestore();
  });

  // Only connections of clients. Postgres cleans up in the background by itself, and we may not stop that.
  const others = sql`select pg_terminate_backend(pid) from pg_stat_activity where datname = current_database()
    and backend_type = 'client backend' and pid <> pg_backend_pid() and application_name <> 'keep'`;

  it('fails the work in progress, and the next work gets a new one', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await client.query(`set application_name = 'keep'`);
    const started = Promise.withResolvers<void>();
    const broken = db.transaction(async (tx) => {
      await tx.execute(sql`select 1`);
      started.resolve();
      await tx.execute(sql`select pg_sleep(20)`);
    });
    const outcome = expect(broken).rejects.toThrow();
    await started.promise;
    await db.execute(others);
    await outcome;
    const { rows } = (await db.execute(sql`select 1 as fine`)) as { rows: unknown[] };
    expect(rows).toEqual([{ fine: 1 }]);
    expect(log).toHaveBeenCalledWith('A database connection was lost:', expect.any(String));
    log.mockRestore();
  });
});
