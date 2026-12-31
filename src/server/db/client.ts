import 'server-only';
import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { sql } from 'drizzle-orm';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import type { Client, Pool, PoolClient, PoolConfig } from 'pg';
import { env } from '../env';
import { applyMigrations, migrationsFolder } from './migrate';
import * as schema from './schema';

/** Both drivers speak the same SQL, so the rest of the code never knows which one is behind this. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

const options = { schema, casing: 'snake_case' } as const;

async function connectToPostgres(connectionString: string, settings: PoolConfig = {}): Promise<Database> {
  const [pg, { drizzle }] = await Promise.all([import('pg'), import('drizzle-orm/node-postgres')]);
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    // Without this, a page waits for ever when the database does not answer.
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    ...settings,
  });
  // A hosted Postgres closes connections: it sleeps, restarts and moves. The query in progress fails, and the
  // next one gets a new connection. But an "error" event that nobody listens to ends the whole Node process.
  // The pool listens to a connection only while nobody uses it, so each one gets a listener of its own too.
  pool.on('connect', (client) => {
    client.on('error', (error) => console.error('A database connection was lost:', error.message));
  });
  pool.on('error', () => undefined); // The line above has already written it down.
  const drizzleOn = <Client extends Pool | PoolClient>(client: Client) => drizzle({ client, ...options });
  const db = drizzleOn(pool);

  // Drizzle takes a connection from the pool, and does not give it back when `begin` fails. That is what
  // happens on a connection that has just died. After ten of those the pool is empty for good, and every page
  // fails until a restart. So the connection is taken and given back here. The pool throws away a dead one.
  const onConnection = new WeakMap<PoolClient, ReturnType<typeof drizzleOn<PoolClient>>>();
  db.transaction = async (work, config) => {
    const client = await pool.connect();
    try {
      const own = onConnection.get(client) ?? drizzleOn(client);
      onConnection.set(client, own);
      return await own.transaction(work, config);
    } finally {
      client.release();
    }
  };
  return db;
}

/**
 * An empty database of its own for one test file, on the server in TEST_DATABASE_URL. The login needs CREATEDB
 * and CREATEROLE. Files take turns while they prepare, because roles belong to the whole server.
 *
 * Nobody has to clean up: a database without connections belongs to a file that is done, and later files
 * remove it. That can take a second each, so it happens in the background and nobody waits for it.
 */
async function openThrowAway(serverUrl: string): Promise<Database> {
  const pg = await import('pg');
  const server = new pg.Client({ connectionString: serverUrl });
  await server.connect();
  let done: { name: string }[] = [];
  try {
    await server.query(`SELECT pg_advisory_lock(hashtextextended('rukn:test', 0))`);
    ({ rows: done } = await server.query<{ name: string }>(`
      SELECT datname AS name FROM pg_database d
      WHERE datname LIKE 'rukn\\_test\\_%' AND NOT EXISTS (SELECT FROM pg_stat_activity a WHERE a.datid = d.oid)
      ORDER BY random()`)); // So that files that start together do not all remove the same one first.

    const name = `rukn_test_${randomUUID().replaceAll('-', '')}`;
    await server.query(`CREATE DATABASE "${name}"`);
    const url = new URL(serverUrl);
    url.pathname = `/${name}`;
    const client = new pg.Client({ connectionString: url.href });
    await client.connect();
    await applyMigrations(client);
    // Connections stay open until the test file ends. They are the sign that the database is in use.
    const db = await connectToPostgres(url.href, { idleTimeoutMillis: 0 });
    await db.execute(sql`select 1`);
    await client.end();
    return db;
  } finally {
    await server.query('SELECT pg_advisory_unlock_all()');
    void removeAll(server, done);
  }
}

async function removeAll(server: Client, databases: { name: string }[]): Promise<void> {
  try {
    for (const { name } of databases) await server.query(`DROP DATABASE IF EXISTS "${name}"`);
  } catch {
    // Another file is removing the same one. Whatever is left goes next time.
  } finally {
    await server.end();
  }
}

/**
 * A real Postgres, compiled to WebAssembly. `pnpm dev` needs no server, no Docker and no account.
 *
 * Tests ask for `memory://`. With TEST_DATABASE_URL set they get a database on that server instead, so the
 * same tests also run on the driver and the server that production uses.
 */
export async function openBuiltIn(dataDir: string): Promise<Database> {
  const testServer = process.env.TEST_DATABASE_URL;
  if (testServer && dataDir === 'memory://') return openThrowAway(testServer);
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ]);
  if (!dataDir.startsWith('memory://')) await mkdir(path.dirname(dataDir), { recursive: true });
  const db = drizzle({ client: new PGlite(dataDir), ...options });
  await migrate(db, { migrationsFolder });
  return db;
}

function connect(): Promise<Database> {
  if (env.DATABASE_URL) return connectToPostgres(env.DATABASE_URL);
  if (env.VERCEL) {
    throw new Error(
      'DATABASE_URL is missing. The built-in database lives in one process, so it cannot run on Vercel.',
    );
  }
  return openBuiltIn(env.RUKN_DATA);
}

// Next.js reloads modules while you edit. The connection has to survive that, so it lives outside them.
const shared = globalThis as typeof globalThis & { ruknDatabase?: Promise<Database> };

export function database(): Promise<Database> {
  shared.ruknDatabase ??= connect().catch((error: unknown) => {
    shared.ruknDatabase = undefined;
    throw error;
  });
  return shared.ruknDatabase;
}

/** Tests hand in a database of their own. */
export const useDatabase = (db: Database): void => {
  shared.ruknDatabase = Promise.resolve(db);
};
