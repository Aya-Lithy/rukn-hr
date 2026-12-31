import { sql } from 'drizzle-orm';
import { connection } from 'next/server';
import { asSystem } from '@/server/db/scope';

/** For an uptime check: the server answers, and so does its database. */
export async function GET() {
  await connection();
  try {
    await asSystem((db) => db.execute(sql`select 1`));
    return Response.json({ ok: true });
  } catch (error) {
    console.error(error);
    return Response.json({ ok: false }, { status: 503 });
  }
}
