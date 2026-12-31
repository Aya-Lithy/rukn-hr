'use server';

import { z } from 'zod';
import { isIsoDate, partsOf, type IsoDate } from '@/domain/date';
import { leaveKinds } from '@/domain/leave/kinds';
import { act, type Answer } from '@/server/act';
import { today } from '@/server/clock';
import { adjustBalance, answerLeave, askForLeave, cancelLeave, reopenLeave } from '@/server/leave/commands';
import { getBalance } from '@/server/leave/queries';

const id = z.uuid();
const note = z.string().max(500).optional();
const date = z.custom<IsoDate>(isIsoDate);

const request = z.object({ employeeId: id, kind: z.enum(leaveKinds), start: date, end: date, note });
export type RequestInput = z.input<typeof request>;

export async function ask(input: RequestInput): Promise<Answer<{ id: string; approved: boolean }>> {
  return act(({ scope }) => askForLeave(scope, request.parse(input)));
}

export async function answerRequest(input: {
  id: string;
  answer: 'approved' | 'declined';
  note?: string;
}): Promise<Answer> {
  return act(async ({ scope }) => {
    const { answer, ...rest } = z.object({ id, answer: z.enum(['approved', 'declined']), note }).parse(input);
    await answerLeave(scope, rest.id, answer, rest.note);
  });
}

export async function reopenRequest(input: string): Promise<Answer> {
  return act(async ({ scope }) => reopenLeave(scope, id.parse(input)));
}

export async function cancelRequest(input: string): Promise<Answer> {
  return act(async ({ scope }) => cancelLeave(scope, id.parse(input)));
}

const adjustment = z.object({
  employeeId: id,
  days: z.int().min(-60).max(60),
  kind: z.enum(['carriedOver', 'manual']),
  reason: z.string().max(200),
});

/** Changes this year's balance and answers with the days that are left now. */
export async function adjust(input: z.input<typeof adjustment>): Promise<Answer<{ left: number }>> {
  return act(async ({ scope }) => {
    const change = adjustment.parse(input);
    const { year } = partsOf(today());
    await adjustBalance(scope, { ...change, year });
    return { left: (await getBalance(scope, change.employeeId, year))?.left ?? 0 };
  });
}
