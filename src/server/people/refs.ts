import 'server-only';
import { eq } from 'drizzle-orm';
import type { Subject } from '@/domain/access/can';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import { insist } from '../refusal';

/** What anyone in a company may know about a colleague. */
export interface PersonRef {
  id: string;
  nameEn: string;
  nameAr: string;
  jobEn: string;
  jobAr: string;
}

export const refColumns = {
  id: t.employees.id,
  nameEn: t.employees.nameEn,
  nameAr: t.employees.nameAr,
  jobEn: t.employees.jobEn,
  jobAr: t.employees.jobAr,
};

export async function loadRefs(tx: Transaction): Promise<Map<string, PersonRef>> {
  const rows = await tx.select(refColumns).from(t.employees);
  return new Map(rows.map((row) => [row.id, row]));
}

/** The person that an action is about, for `can()`. */
export async function findSubject(tx: Transaction, employeeId: string): Promise<Subject> {
  const [row] = await tx
    .select({ employeeId: t.employees.id, managerId: t.employees.managerId })
    .from(t.employees)
    .where(eq(t.employees.id, employeeId));
  insist(row, 'notFound');
  return row;
}
