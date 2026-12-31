'use server';

import { z } from 'zod';
import { isIsoDate, type IsoDate } from '@/domain/date';
import { fileItems, type FileItem } from '@/domain/deadlines/find';
import { governorates, type Governorate } from '@/domain/people/national-id';
import { act, type Answer } from '@/server/act';
import {
  addPerson,
  changePay,
  confirmPerson,
  editPerson,
  putBack,
  raiseToMinimum,
  renewContract,
  setFileItem,
  setLastDay,
  undoPayChange,
} from '@/server/people/commands';

const id = z.uuid();
const date = z.custom<IsoDate>(isIsoDate);
const words = z.string().max(120);
const places = new Set<unknown>(Object.values(governorates));

const details = z.object({
  nameEn: words,
  nameAr: words,
  jobEn: words,
  jobAr: words,
  departmentId: id.nullable(),
  newDepartment: words.nullable(),
  managerId: id.nullable(),
  hireDate: date,
  contractEnd: date.nullable(),
  nationalId: z.string().max(20).nullable(),
  birthDate: date,
  gender: z.enum(['female', 'male']),
  governorate: z.custom<Governorate>((value) => places.has(value)).nullable(),
  phone: z.string().max(30).nullable(),
  priorServiceMonths: z.int().min(0).max(720),
  hasDisability: z.boolean(),
  hazardousWork: z.boolean(),
});
export type DetailsInput = z.input<typeof details>;

const pay = z.object({ basic: z.int(), allowances: z.int() });
export type PayInput = z.input<typeof pay>;

export async function add(input: {
  details: DetailsInput;
  probation: number;
  pay: PayInput;
}): Promise<Answer<{ id: string }>> {
  return act(({ scope }) =>
    addPerson(scope, details.parse(input.details), z.int().parse(input.probation), pay.parse(input.pay)),
  );
}

export async function edit(input: { id: string; details: DetailsInput }): Promise<Answer> {
  return act(async ({ scope }) => editPerson(scope, id.parse(input.id), details.parse(input.details)));
}

const change = pay.extend({ from: date, reason: z.enum(['raise', 'minimumWage', 'correction']) });

export async function setPay(
  employeeId: string,
  input: z.input<typeof change>,
): Promise<Answer<{ undo: string[] }>> {
  return act(({ scope }) => changePay(scope, id.parse(employeeId), change.parse(input)));
}

export async function raiseEveryoneToMinimum(
  from: IsoDate,
): Promise<Answer<{ people: number; undo: string[] }>> {
  return act(({ scope }) => raiseToMinimum(scope, date.parse(from)));
}

export async function undoRaise(ids: string[]): Promise<Answer> {
  return act(async ({ scope }) => undoPayChange(scope, z.array(z.uuid()).min(1).max(500).parse(ids)));
}

export async function confirm(employeeId: string): Promise<Answer> {
  return act(async ({ scope }) => confirmPerson(scope, id.parse(employeeId)));
}

export async function renew(employeeId: string, until: IsoDate | null): Promise<Answer> {
  return act(async ({ scope }) => renewContract(scope, id.parse(employeeId), date.nullable().parse(until)));
}

export async function undoConfirm(employeeId: string, probationEnd: IsoDate): Promise<Answer> {
  return act(async ({ scope }) =>
    putBack(scope, id.parse(employeeId), { probationEnd: date.parse(probationEnd) }),
  );
}

export async function undoRenewal(employeeId: string, contractEnd: IsoDate): Promise<Answer> {
  return act(async ({ scope }) =>
    putBack(scope, id.parse(employeeId), { contractEnd: date.parse(contractEnd) }),
  );
}

export async function receive(employeeId: string, item: FileItem, received: boolean): Promise<Answer> {
  return act(async ({ scope }) =>
    setFileItem(scope, id.parse(employeeId), z.enum(fileItems).parse(item), z.boolean().parse(received)),
  );
}

export async function endWork(employeeId: string, lastDay: IsoDate | null): Promise<Answer> {
  return act(async ({ scope }) => setLastDay(scope, id.parse(employeeId), date.nullable().parse(lastDay)));
}
