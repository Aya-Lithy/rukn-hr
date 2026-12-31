import 'server-only';
import { and, between, eq, gte, inArray } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { addDays, daysBetween, makeDate, minDate, partsOf, type IsoDate } from '@/domain/date';
import { holidayNames, nationalHolidays } from '@/domain/law/holidays';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import { isDuplicate } from '../db/errors';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { record } from '../history/record';
import { recountLeave } from '../leave/commands';
import { insist, Refusal } from '../refusal';

async function asOwnerOf<T>(scope: Scope, work: (tx: Transaction) => Promise<T>): Promise<T> {
  insist(can(scope, 'company.edit'), 'notAllowed');
  try {
    return await inCompany(scope, work, 'write');
  } catch (error) {
    if (isDuplicate(error)) throw new Refusal('dayTaken');
    throw error;
  }
}

export interface CompanyInput {
  nameEn: string;
  nameAr: string;
  restDays: number[];
  extraLeaveDays: number;
}

/** Returns how many people have a different number of leave days booked because of the change. */
export async function updateCompany(scope: Scope, input: CompanyInput): Promise<{ recounted: number }> {
  const names = [input.nameEn.trim(), input.nameAr.trim()] as const;
  const restDays = [...new Set(input.restDays)].sort((a, b) => a - b);
  insist(names[0] || names[1], 'invalid');
  // The law gives at least one rest day a week, and a company with no working days has no payroll.
  insist(
    restDays.length >= 1 &&
      restDays.length <= 3 &&
      restDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    'invalid',
  );
  insist(
    Number.isInteger(input.extraLeaveDays) && input.extraLeaveDays >= 0 && input.extraLeaveDays <= 30,
    'invalid',
  );
  return asOwnerOf(scope, async (tx) => {
    await tx
      .update(t.companies)
      .set({
        nameEn: names[0] || names[1],
        nameAr: names[1] || names[0],
        restDays,
        extraLeaveDays: input.extraLeaveDays,
      })
      .where(eq(t.companies.id, scope.companyId));
    await record(tx, scope, 'company.updated');
    // Days that have already passed stay as they were booked.
    return { recounted: await recountLeave(tx, scope.companyId, today()) };
  });
}

export interface HolidayDay {
  day: IsoDate;
  nameEn: string;
  nameAr: string;
  confirmed: boolean;
}

/** What the Undo button needs to put the calendar back: these days go, and those return. */
export interface HolidayUndo {
  remove: string[];
  restore: HolidayDay[];
}

export interface HolidayChange {
  /** How many people have a different number of leave days booked because of the change. */
  recounted: number;
  undo: HolidayUndo;
}

const asDay = ({ day, nameEn, nameAr, confirmed }: HolidayDay): HolidayDay => ({
  day,
  nameEn,
  nameAr,
  confirmed,
});

const holidayDetails = (holiday: { day: IsoDate; nameEn: string; nameAr: string }) => ({
  day: holiday.day,
  nameEn: holiday.nameEn,
  nameAr: holiday.nameAr,
});

/**
 * Every New Year opens a year that no calendar here reaches yet, and leave can be asked for that far ahead. So
 * the first time HR looks, Rukn adds what is known of the year after. A national name in that year says that
 * this has already happened; a day that HR gave away by hand does not.
 */
export async function addComingHolidays(scope: Scope): Promise<void> {
  if (!can(scope, 'company.edit')) return;
  const year = partsOf(today()).year + 1;
  const start = makeDate(year, 1, 1);
  const national = Object.values(holidayNames).map((name) => name.nameEn);
  const isThere = await inCompany(scope, async (tx) => {
    const [known] = await tx
      .select({ id: t.holidays.id })
      .from(t.holidays)
      .where(
        and(between(t.holidays.day, start, makeDate(year, 12, 31)), inArray(t.holidays.nameEn, national)),
      )
      .limit(1);
    return known !== undefined;
  });
  if (isThere) return;
  await asOwnerOf(scope, async (tx) => {
    const added = await tx
      .insert(t.holidays)
      .values(
        nationalHolidays(year).map(({ id, day, announced }) => ({
          companyId: scope.companyId,
          day,
          ...holidayNames[id],
          confirmed: announced,
        })),
      )
      // Two people of HR can open Rukn in the same moment. Then the second one finds nothing left to add.
      .onConflictDoNothing()
      .returning({ id: t.holidays.id });
    if (added.length === 0) return;
    await record(tx, scope, 'holiday.yearAdded', { details: { year }, byRukn: true });
    await recountLeave(tx, scope.companyId, start);
  });
}

/** A holiday that has passed stays as it was: people were off on that day, whatever anyone clicks later. */
const comingDays = (ids: readonly string[]) =>
  and(inArray(t.holidays.id, [...ids]), gte(t.holidays.day, today()));

export async function addHoliday(
  scope: Scope,
  input: { day: IsoDate; nameEn: string; nameAr: string },
): Promise<HolidayChange> {
  const nameEn = input.nameEn.trim() || input.nameAr.trim();
  const nameAr = input.nameAr.trim() || nameEn;
  insist(nameEn && input.day >= today(), 'invalid');
  return asOwnerOf(scope, async (tx) => {
    const holiday = { day: input.day, nameEn, nameAr };
    const [row] = await tx
      .insert(t.holidays)
      .values({ companyId: scope.companyId, ...holiday, confirmed: true })
      .returning();
    insist(row, 'invalid');
    await record(tx, scope, 'holiday.added', { details: holidayDetails(holiday) });
    return {
      recounted: await recountLeave(tx, scope.companyId, input.day),
      undo: { remove: [row.id], restore: [] },
    };
  });
}

/**
 * Confirms an expected holiday, on the expected days or on the days the Cabinet moved it to. All the days of
 * one holiday move together: when Eid starts a day later, it also ends a day later.
 */
export async function confirmHoliday(
  scope: Scope,
  ids: readonly string[],
  from?: IsoDate,
): Promise<HolidayChange> {
  insist(!from || from >= today(), 'invalid');
  return asOwnerOf(scope, async (tx) => {
    const { companyId } = scope;
    const days = await tx.select().from(t.holidays).where(comingDays(ids)).orderBy(t.holidays.day);
    const [first] = days;
    insist(first && days.length === ids.length, 'notFound');
    const by = from ? daysBetween(first.day, from) : 0;
    // Written again as a whole, because a shift by one day would run into its own neighbours.
    const gone = await tx
      .delete(t.holidays)
      .where(inArray(t.holidays.id, [...ids]))
      .returning({ id: t.holidays.id });
    // Someone else may have moved the holiday a moment ago. Then there is nothing left to write again.
    insist(gone.length === days.length, 'notFound');
    const moved = await tx
      .insert(t.holidays)
      .values(
        days.map(({ nameEn, nameAr, day }) => ({
          companyId,
          nameEn,
          nameAr,
          day: addDays(day, by),
          confirmed: true,
        })),
      )
      .returning({ id: t.holidays.id });
    await record(tx, scope, by === 0 ? 'holiday.confirmed' : 'holiday.moved', {
      details: { ...holidayDetails(first), to: addDays(first.day, by) },
    });
    return {
      recounted: by === 0 ? 0 : await recountLeave(tx, companyId, minDate(first.day, addDays(first.day, by))),
      undo: { remove: moved.map((row) => row.id), restore: days.map(asDay) },
    };
  });
}

export async function removeHoliday(scope: Scope, ids: readonly string[]): Promise<HolidayChange> {
  return asOwnerOf(scope, async (tx) => {
    const removed = await tx.delete(t.holidays).where(comingDays(ids)).returning();
    const first = removed.sort((a, b) => a.day.localeCompare(b.day))[0];
    insist(first && removed.length === ids.length, 'notFound');
    await record(tx, scope, 'holiday.removed', { details: holidayDetails(first) });
    return {
      recounted: await recountLeave(tx, scope.companyId, first.day),
      undo: { remove: [], restore: removed.map(asDay) },
    };
  });
}

/** Takes back the last change to the holidays, for the Undo button. */
export async function undoHolidayChange(scope: Scope, { remove, restore }: HolidayUndo): Promise<void> {
  insist(
    restore.every(({ day }) => day >= today()),
    'invalid',
  );
  await asOwnerOf(scope, async (tx) => {
    const { companyId } = scope;
    const removed =
      remove.length > 0 ? await tx.delete(t.holidays).where(comingDays(remove)).returning() : [];
    insist(removed.length === remove.length, 'notFound');
    if (restore.length > 0)
      await tx.insert(t.holidays).values(restore.map((day) => ({ companyId, ...asDay(day) })));
    const [first] = [...restore, ...removed].sort((a, b) => a.day.localeCompare(b.day));
    insist(first, 'invalid');
    await record(tx, scope, 'holiday.changeUndone', { details: holidayDetails(restore[0] ?? first) });
    await recountLeave(tx, companyId, first.day);
  });
}
