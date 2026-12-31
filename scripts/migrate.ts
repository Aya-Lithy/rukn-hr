import { existsSync } from 'node:fs';
import { Client } from 'pg';
import { applyMigrations } from '../src/server/db/migrate';

/*
 * `pnpm db:migrate` prepares the Postgres in DATABASE_URL, or brings it up to date. Run it before each deploy,
 * with the same login that the app uses. It is safe to run it again, and safe to run it twice at the same time.
 */

async function main(): Promise<void> {
  // Next.js reads these files by itself, and a script does not. The first value wins, as in Next.js: the
  // shell, then .env.local, then .env. Otherwise this could prepare another database than the app uses.
  for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file);
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL is missing. The built-in database needs no script: it updates itself when it opens.',
    );
  }
  const client = new Client({ connectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    const applied = await applyMigrations(client);
    console.log(
      applied === 0
        ? 'The database is up to date.'
        : `Applied ${applied} migration${applied === 1 ? '' : 's'}.`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  // One line is enough here. A refused connection has no message of its own, only a code.
  const { message, code } = error as { message?: string; code?: string };
  console.error(message || code || error);
  process.exitCode = 1;
});
