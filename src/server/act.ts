import 'server-only';
import { refresh } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';
import { ZodError } from 'zod';
import type { Session } from './auth/accounts';
import { getSession } from './auth/session';
import { Refusal, type RefusalCode } from './refusal';

/** `offline` never comes from the server. The browser says it when no answer came back at all. */
export type AnswerCode = RefusalCode | 'signedOut' | 'broken' | 'offline';
/** What a Server Action sends back. Never a sentence: the page knows the language, and the server does not. */
export type Answer<Value = void> = { ok: true; value: Value } | { ok: false; code: AnswerCode };

/** Turns a refusal into an answer. Anything else is a bug: it goes to the log, and nothing leaks out. */
export async function answer<Value>(work: () => Promise<Value>): Promise<Answer<Value>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof Refusal) return { ok: false, code: error.code };
    if (error instanceof ZodError) return { ok: false, code: 'invalid' };
    console.error(error);
    return { ok: false, code: 'broken' };
  }
}

/**
 * Runs a change for the person who is signed in, and sends the fresh page back in the same response.
 *
 * It refreshes after a refusal too: "someone already answered this" means that the page is out of date.
 */
export async function act<Value>(work: (session: Session) => Promise<Value>): Promise<Answer<Value>> {
  const session = await getSession();
  if (!session) return { ok: false, code: 'signedOut' };
  const result = await answer(() => work(session));
  refresh();
  return result;
}
