import 'server-only';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { Refusal } from './refusal';

/**
 * Loads the data of a page. When the viewer may not see it, or it is not there, they get the same "not found"
 * page: the difference between the two would already tell them something.
 */
export async function orNotFound<Value>(work: Promise<Value>): Promise<Value> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof Refusal && (error.code === 'notFound' || error.code === 'notAllowed')) notFound();
    throw error;
  }
}

/** An id from the address bar. Anything else ends as "not found", and never reaches the database. */
export function idFrom(value: string): string {
  return z.uuid().safeParse(value).success ? value : notFound();
}
