'use server';

import { z } from 'zod';
import { roles, type Role } from '@/domain/access/can';
import { isIsoDate, type IsoDate } from '@/domain/date';
import { act, type Answer } from '@/server/act';
import { invite, setRole } from '@/server/auth/access';
import {
  addHoliday,
  confirmHoliday,
  removeHoliday,
  undoHolidayChange,
  updateCompany,
  type HolidayChange,
  type HolidayUndo,
} from '@/server/company/commands';

const id = z.uuid();
const ids = z.array(id).min(1).max(14);
const date = z.custom<IsoDate>(isIsoDate);
const name = z.string().max(120);

const company = z.object({
  nameEn: name,
  nameAr: name,
  restDays: z.array(z.int()).max(7),
  extraLeaveDays: z.int(),
});
export type CompanyDraft = z.input<typeof company>;

export async function saveCompany(input: CompanyDraft): Promise<Answer<{ recounted: number }>> {
  return act(async ({ scope }) => updateCompany(scope, company.parse(input)));
}

export async function addDayOff(input: {
  day: IsoDate;
  nameEn: string;
  nameAr: string;
}): Promise<Answer<HolidayChange>> {
  return act(async ({ scope }) =>
    addHoliday(scope, z.object({ day: date, nameEn: name, nameAr: name }).parse(input)),
  );
}

/** Says when a holiday is: on the expected day, or on the one the Cabinet moved it to. */
export async function settleHoliday(input: { ids: string[]; from: IsoDate }): Promise<Answer<HolidayChange>> {
  return act(async ({ scope }) => {
    const holiday = z.object({ ids, from: date }).parse(input);
    return confirmHoliday(scope, holiday.ids, holiday.from);
  });
}

export async function removeDayOff(input: string[]): Promise<Answer<HolidayChange>> {
  return act(async ({ scope }) => removeHoliday(scope, ids.parse(input)));
}

const undo = z.object({
  remove: z.array(id).max(14),
  restore: z.array(z.object({ day: date, nameEn: name, nameAr: name, confirmed: z.boolean() })).max(14),
});

export async function undoHoliday(input: HolidayUndo): Promise<Answer> {
  return act(async ({ scope }) => undoHolidayChange(scope, undo.parse(input)));
}

const role = z.enum(roles);

export async function invitePerson(input: {
  employeeId: string;
  role: Role;
}): Promise<Answer<{ token: string; until: string }>> {
  return act(async ({ scope }) => invite(scope, id.parse(input.employeeId), role.parse(input.role)));
}

/** `null` takes the access away. */
export async function changeAccess(input: { employeeId: string; role: Role | null }): Promise<Answer> {
  return act(async ({ scope }) =>
    setRole(scope, id.parse(input.employeeId), role.nullable().parse(input.role)),
  );
}
