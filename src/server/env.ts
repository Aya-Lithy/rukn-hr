import 'server-only';
import { z } from 'zod';

const schema = z.object({
  /** A Postgres address. Without one, Rukn runs its own Postgres inside the Node process. */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  /** Where the built-in database keeps its files. `memory://` keeps nothing. */
  RUKN_DATA: z.string().default('.data/db'),
  /** Fixes "today" to one date, for tests and screenshots. */
  RUKN_TODAY: z.iso.date().optional(),
  /** Lets a test open many demos and sign in many times. Never set it on a real server. */
  RUKN_NO_LIMITS: z.stringbool().default(false),
  /** Set by Vercel itself. Only there can its own address header be trusted. */
  VERCEL: z.string().optional(),
});

const blankIsMissing = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));

export const env = schema.parse(blankIsMissing);
