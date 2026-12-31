'use server';

import { z } from 'zod';
import { isYearMonth, type YearMonth } from '@/domain/date';
import { act, type Answer } from '@/server/act';
import { payItemKinds } from '@/server/db/schema';
import { approvePayroll, setPayItems } from '@/server/payroll/commands';
import { getPayslip } from '@/server/payroll/queries';

const month = z.custom<YearMonth>(isYearMonth);
const items = z.partialRecord(z.enum(payItemKinds), z.int().min(0));

/** Returns the new net pay, so the message can say what the change did. */
export async function savePayItems(input: {
  employeeId: string;
  month: YearMonth;
  items: z.infer<typeof items>;
}): Promise<Answer<{ net: number }>> {
  return act(async ({ scope }) => {
    const change = z.object({ employeeId: z.uuid(), month, items }).parse(input);
    await setPayItems(scope, change.employeeId, change.month, change.items);
    return { net: (await getPayslip(scope, change.employeeId, change.month)).slip.net };
  });
}

export async function approveMonth(input: YearMonth): Promise<Answer<{ people: number }>> {
  return act(({ scope }) => approvePayroll(scope, month.parse(input)));
}
