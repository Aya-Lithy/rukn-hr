import path from 'node:path';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { ClientBase } from 'pg';

/*
 * Brings a real Postgres up to date. `pnpm db:migrate` uses it, and so do the tests on a real Postgres. The
 * built-in database updates itself when it opens, see client.ts.
 *
 * This file does not import `server-only`, because the script runs it outside Next.js.
 */

export const migrationsFolder = path.join(process.cwd(), 'src/server/db/migrations');

/** The foreign keys in 0001_security.sql use `ON DELETE SET NULL (column)`, which is new in 15. */
const OLDEST_VERSION = 150_000;

/**
 * Applies what is missing, and returns how many migrations were new.
 *
 * Everything happens in one transaction. If a step fails, nothing has changed. If two deploys run at the same
 * time, the second waits for the first, and then finds nothing to do. The lock belongs to the transaction, so
 * this also works through a connection pooler such as PgBouncer.
 *
 * The bookkeeping is the same as Drizzle's own, so `drizzle-kit` can read it. Drizzle's `migrate()` is not
 * used here, because it looks at what is missing before any lock.
 */
export async function applyMigrations(client: ClientBase, folder = migrationsFolder): Promise<number> {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended('rukn:migrate', 0))`);
    // A page that is still reading must not make everybody else wait behind this deploy. Better to fail, and try again.
    await client.query(`SET LOCAL lock_timeout = '15s'`);
    await insistVersion(client);
    await client.query('CREATE SCHEMA IF NOT EXISTS drizzle');
    await client.query(
      'CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id serial PRIMARY KEY, hash text NOT NULL, created_at bigint)',
    );
    const { rows } = await client.query<{ last: string | null }>(
      'SELECT max(created_at) AS last FROM drizzle.__drizzle_migrations',
    );
    const last = Number(rows[0]?.last ?? 0);
    const missing = readMigrationFiles({ migrationsFolder: folder }).filter(
      (migration) => migration.folderMillis > last,
    );
    for (const { sql, hash, folderMillis } of missing) {
      for (const statement of sql) await client.query(statement);
      await client.query('INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)', [
        hash,
        folderMillis,
      ]);
    }
    await insistSafeRole(client);
    await client.query('COMMIT');
    return missing.length;
  } catch (error) {
    // The first error is the one to read. If the connection is gone, there is nothing left to roll back.
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

async function insistVersion(client: ClientBase): Promise<void> {
  const { rows } = await client.query<{ version: number }>(
    `SELECT current_setting('server_version_num')::int AS version`,
  );
  const version = rows[0]?.version ?? 0;
  if (version < OLDEST_VERSION)
    throw new Error(`Rukn needs Postgres 15 or newer. This server is ${Math.floor(version / 10_000)}.`);
}

/**
 * Checks what every page depends on: this login can step down to `rukn_app`, and row-level security applies to
 * that role.
 *
 * The owner of a table skips row-level security. That is why the app never reads company data as the owner,
 * and why the tables do not use FORCE ROW LEVEL SECURITY: sign-in and sign-up run as the owner, before there
 * is a company. FORCE would lock them out for every owner that is not a superuser and has no BYPASSRLS.
 */
async function insistSafeRole(client: ClientBase): Promise<void> {
  const { rows } = await client.query<{ problem: string }>(`
    SELECT 'rukn_app skips row-level security, because it is a superuser or has BYPASSRLS' AS problem
    FROM pg_roles WHERE rolname = 'rukn_app' AND (rolsuper OR rolbypassrls)
    UNION ALL
    SELECT 'rukn_app is a member of ' || r.rolname || ', so it can do more than the migrations allow'
    FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid WHERE m.member = 'rukn_app'::regrole
    UNION ALL
    SELECT 'rukn_app owns the table ' || c.relname || ', and an owner skips row-level security'
    FROM pg_class c WHERE c.relkind IN ('r', 'p') AND c.relowner = 'rukn_app'::regrole
    UNION ALL
    SELECT 'rukn_app can read the table ' || c.relname || ', which has no row-level security'
    FROM pg_class c
    WHERE c.relkind IN ('r', 'p') AND c.relnamespace = 'public'::regnamespace AND NOT c.relrowsecurity
      AND has_table_privilege('rukn_app', c.oid, 'SELECT')`);
  if (rows.length > 0) throw new Error(rows.map((row) => row.problem).join('\n'));

  // The real thing: step down, and look at a table with no company chosen.
  await client.query(`SELECT set_config('role', 'rukn_app', true)`);
  const seen = await client.query('SELECT FROM employees LIMIT 1');
  if (seen.rowCount !== 0)
    throw new Error('rukn_app sees employees without a company. Row-level security does not work.');
  await client.query(`SELECT set_config('role', 'none', true)`);
}
