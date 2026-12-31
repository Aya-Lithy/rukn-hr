import { and, eq, gte } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { IsoDate } from '@/domain/date';
import { openDemo, type Demo } from '../../../tests/demo';
import { findSession } from '../auth/accounts';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';
import { startDemo } from '../demo/start';
import { listHistory } from '../history/queries';
import { askForLeave } from '../leave/commands';
import { getBalance } from '../leave/queries';
import { env } from '../env';
import {
  addComingHolidays,
  addHoliday,
  confirmHoliday,
  removeHoliday,
  undoHolidayChange,
  updateCompany,
} from './commands';
import { getCompanySettings } from './queries';

/* Today is 30 December 2026. The weekend is Friday and Saturday. */
let demo: Demo;
let mona: Scope & { employeeId: string };
let salma: Scope & { employeeId: string };

beforeAll(async () => {
  demo = await openDemo();
  ({ mona, salma } = demo);
});

const refused = (code: string) => ({ name: 'Refusal', code });
const calendar = async () =>
  (await getCompanySettings(mona)).holidays.map(({ day, nameEn, confirmed }) => ({ day, nameEn, confirmed }));
const idsOf = async (nameEn: string) =>
  (await getCompanySettings(mona)).holidays.filter((row) => row.nameEn === nameEn).map((row) => row.id);
const leftIn2027 = async () => (await getBalance(salma, salma.employeeId, 2027))!.left;
const bookedDays = async (requestId: string) =>
  (await demo.db.select().from(t.leaveDays).where(eq(t.leaveDays.requestId, requestId)))
    .map((row) => row.day)
    .sort();
const ask = (start: IsoDate, end: IsoDate) =>
  askForLeave(salma, { employeeId: salma.employeeId, kind: 'annual', start, end });
const lastEvent = async () => (await listHistory(mona)).entries[0]?.event;

describe('taking back a change to the holidays', () => {
  it('removes a holiday that was just added, and counts the leave on that day again', async () => {
    const before = await calendar();
    const { id } = await ask('2027-04-18', '2027-04-20');
    const { undo, recounted } = await addHoliday(mona, { day: '2027-04-19', nameEn: 'Extra', nameAr: '' });
    expect(recounted).toBe(1);
    expect(await bookedDays(id)).toHaveLength(2);
    await undoHolidayChange(mona, undo);
    expect(await calendar()).toEqual(before);
    expect(await bookedDays(id)).toHaveLength(3);
    expect(await lastEvent()).toBe('holiday.changeUndone');
    // The button works once.
    await expect(undoHolidayChange(mona, undo)).rejects.toMatchObject(refused('notFound'));
  });

  it('moves a whole holiday back to where it was, unconfirmed as it was', async () => {
    const before = await calendar();
    // A leave over Eid al-Fitr, from Sunday 7 to Monday 15 March. Eid takes the 9th to the 11th.
    const { id } = await ask('2027-03-07', '2027-03-15');
    const booked = await bookedDays(id);
    expect(booked).toEqual(['2027-03-07', '2027-03-08', '2027-03-14', '2027-03-15']);
    const { undo, recounted } = await confirmHoliday(mona, await idsOf('Eid al-Fitr'), '2027-03-08');
    expect(recounted).toBe(1);
    expect(await bookedDays(id)).toEqual(['2027-03-07', '2027-03-11', '2027-03-14', '2027-03-15']);
    await undoHolidayChange(mona, undo);
    expect(await calendar()).toEqual(before);
    expect(await bookedDays(id)).toEqual(booked);
  });

  it('brings a removed holiday back, with every day and both names', async () => {
    const before = (await getCompanySettings(mona)).holidays.map(({ id: _id, ...row }) => row);
    const { undo } = await removeHoliday(mona, await idsOf('Eid al-Adha'));
    expect(await idsOf('Eid al-Adha')).toEqual([]);
    expect(undo.restore).toHaveLength(3);
    await undoHolidayChange(mona, undo);
    expect((await getCompanySettings(mona)).holidays.map(({ id: _id, ...row }) => row)).toEqual(before);
  });

  it('makes a confirmed holiday an expected one again', async () => {
    const { undo, recounted } = await confirmHoliday(mona, await idsOf('Coptic Christmas'));
    expect(recounted).toBe(0);
    expect(await calendar()).toContainEqual({
      day: '2027-01-07',
      nameEn: 'Coptic Christmas',
      confirmed: true,
    });
    await undoHolidayChange(mona, undo);
    expect(await calendar()).toContainEqual({
      day: '2027-01-07',
      nameEn: 'Coptic Christmas',
      confirmed: false,
    });
  });

  it('changes nothing when the old day is taken by now', async () => {
    const { undo } = await removeHoliday(mona, await idsOf('Labour Day'));
    await addHoliday(mona, { day: '2027-05-01', nameEn: 'Company day', nameAr: '' });
    const before = await calendar();
    await expect(undoHolidayChange(mona, undo)).rejects.toMatchObject(refused('dayTaken'));
    expect(await calendar()).toEqual(before);
  });

  it('cannot write a holiday into the past, and is for HR only', async () => {
    const restore = [{ day: '2026-12-29' as const, nameEn: 'Yesterday', nameAr: 'أمس', confirmed: true }];
    await expect(undoHolidayChange(mona, { remove: [], restore })).rejects.toMatchObject(refused('invalid'));
    const { undo } = await addHoliday(mona, { day: '2027-09-01', nameEn: 'Extra', nameAr: '' });
    await expect(undoHolidayChange(demo.karim, undo)).rejects.toMatchObject(refused('notAllowed'));
    const other = (await findSession(await startDemo('undo')))!;
    await expect(undoHolidayChange(other.scope, undo)).rejects.toMatchObject(refused('notFound'));
  });
});

describe('a holiday', () => {
  it('that has passed stays as it was', async () => {
    const [past] = await demo.db
      .select()
      .from(t.holidays)
      .where(and(eq(t.holidays.companyId, demo.companyId), eq(t.holidays.day, '2026-10-08')));
    await expect(removeHoliday(mona, [past!.id])).rejects.toMatchObject(refused('notFound'));
    await expect(confirmHoliday(mona, [past!.id], '2027-01-14')).rejects.toMatchObject(refused('notFound'));
    await expect(
      addHoliday(mona, { day: '2026-12-29', nameEn: 'Late idea', nameAr: '' }),
    ).rejects.toMatchObject(refused('invalid'));
  });

  it('cannot move onto another one', async () => {
    const before = await calendar();
    await expect(confirmHoliday(mona, await idsOf('Day of Arafat'), '2027-05-17')).rejects.toMatchObject(
      refused('dayTaken'),
    );
    expect(await calendar()).toEqual(before);
  });

  it('that someone else has just moved is not written twice', async () => {
    const ids = await idsOf('Armed Forces Day');
    await confirmHoliday(mona, ids, '2027-10-07');
    const before = await calendar();
    await expect(confirmHoliday(mona, ids, '2027-10-14')).rejects.toMatchObject(refused('notFound'));
    expect(await calendar()).toEqual(before);
  });

  it('needs a name in one language at least', async () => {
    await expect(addHoliday(mona, { day: '2027-09-09', nameEn: ' ', nameAr: '' })).rejects.toMatchObject(
      refused('invalid'),
    );
    await addHoliday(mona, { day: '2027-09-09', nameEn: '', nameAr: 'يوم الشركة' });
    expect(await calendar()).toContainEqual({ day: '2027-09-09', nameEn: 'يوم الشركة', confirmed: true });
  });
});

describe('a new year', () => {
  const daysOf = async (year: number, companyId = demo.companyId) =>
    (await demo.db.select().from(t.holidays).where(eq(t.holidays.companyId, companyId)))
      .filter((row) => row.day.startsWith(String(year)))
      .map((row) => row.day);

  it('brings the holidays of the year after it, once', async () => {
    env.RUKN_TODAY = '2027-01-02';
    try {
      // A day that HR gave away by hand does not mean that the year is ready.
      await addHoliday(mona, { day: '2028-02-15', nameEn: 'Company day', nameAr: '' });
      // Salma is not HR, so her visit changes nothing.
      await addComingHolidays(salma);
      expect(await daysOf(2028)).toEqual(['2028-02-15']);

      await addComingHolidays(mona);
      const added = await daysOf(2028);
      expect(added).toEqual(expect.arrayContaining(['2028-01-07', '2028-02-15', '2028-05-01']));
      const [entry] = (await listHistory(mona)).entries;
      expect(entry).toMatchObject({ event: 'holiday.yearAdded', actor: null, details: { year: 2028 } });

      await addComingHolidays(mona);
      expect(await daysOf(2028)).toEqual(added);
      expect((await listHistory(mona)).entries[0]?.id).toBe(entry!.id);
    } finally {
      env.RUKN_TODAY = '2026-12-30';
    }
  });

  it('has nothing to do before that, because a company starts with next year', async () => {
    const before = await daysOf(2027);
    await addComingHolidays(mona);
    expect(await daysOf(2027)).toEqual(before);
  });
});

describe('the rest days of the week', () => {
  it('count the leave that is still ahead again, and leave the past alone', async () => {
    const settings = await getCompanySettings(mona);
    const past = async () =>
      (
        await demo.db
          .select({ day: t.leaveDays.day })
          .from(t.leaveDays)
          .where(eq(t.leaveDays.companyId, demo.companyId))
      ).filter((row) => row.day < '2026-12-30').length;
    const [pastBefore, leftBefore] = [await past(), await leftIn2027()];
    // From Thursday 10 to Sunday 13 June, over one weekend.
    const { id } = await ask('2027-06-10', '2027-06-13');
    expect(await bookedDays(id)).toEqual(['2027-06-10', '2027-06-13']);

    const { recounted } = await updateCompany(mona, { ...settings, restDays: [5] });
    expect(recounted).toBeGreaterThanOrEqual(1);
    expect(await bookedDays(id)).toEqual(['2027-06-10', '2027-06-12', '2027-06-13']);
    expect(await past()).toBe(pastBefore);

    await updateCompany(mona, { ...settings, restDays: [6, 5, 5] });
    expect((await getCompanySettings(mona)).restDays).toEqual([5, 6]);
    expect(await bookedDays(id)).toEqual(['2027-06-10', '2027-06-13']);
    expect(await leftIn2027()).toBe(leftBefore - 2);
  });

  it('say that nobody is touched when only a name changes', async () => {
    const settings = await getCompanySettings(mona);
    expect(await updateCompany(mona, { ...settings, nameEn: ' Fanar ', nameAr: '' })).toEqual({
      recounted: 0,
    });
    expect(await getCompanySettings(mona)).toMatchObject({ nameEn: 'Fanar', nameAr: 'Fanar' });
    expect(await lastEvent()).toBe('company.updated');
  });

  it('keep a waiting request waiting when a day is added to it', async () => {
    const waiting = await demo.db
      .select()
      .from(t.leaveDays)
      .where(and(eq(t.leaveDays.approved, false), gte(t.leaveDays.day, '2026-12-30')));
    const settings = await getCompanySettings(mona);
    await updateCompany(mona, { ...settings, restDays: [5] });
    const requests = new Set(waiting.map((row) => row.requestId));
    const now = (await demo.db.select().from(t.leaveDays)).filter((row) => requests.has(row.requestId));
    expect(now.length).toBeGreaterThanOrEqual(waiting.length);
    expect(now.every((row) => !row.approved)).toBe(true);
    await updateCompany(mona, { ...settings, restDays: [5, 6] });
  });
});

describe('the extra days of leave', () => {
  it('reach the balance of everyone at once', async () => {
    const settings = await getCompanySettings(mona);
    const before = await leftIn2027();
    await updateCompany(mona, { ...settings, extraLeaveDays: settings.extraLeaveDays + 2 });
    expect(await leftIn2027()).toBe(before + 2);
  });
});

describe('settings that make no sense', () => {
  it.each([
    ['no name', { nameEn: ' ', nameAr: '' }],
    ['no rest day', { restDays: [] }],
    ['four rest days', { restDays: [0, 1, 2, 3] }],
    ['a day that is not in a week', { restDays: [7] }],
    ['less leave than the law', { extraLeaveDays: -1 }],
    ['half a day', { extraLeaveDays: 1.5 }],
    ['a month more', { extraLeaveDays: 31 }],
  ])('are refused: %s', async (_, wrong) => {
    const settings = await getCompanySettings(mona);
    await expect(updateCompany(mona, { ...settings, ...wrong })).rejects.toMatchObject(refused('invalid'));
    expect(await getCompanySettings(mona)).toEqual(settings);
  });

  it('are for HR only', async () => {
    const settings = await getCompanySettings(mona);
    for (const scope of [demo.karim, salma]) {
      await expect(getCompanySettings(scope)).rejects.toMatchObject(refused('notAllowed'));
      await expect(updateCompany(scope, settings)).rejects.toMatchObject(refused('notAllowed'));
      await expect(
        addHoliday(scope, { day: '2027-08-01', nameEn: 'Mine', nameAr: '' }),
      ).rejects.toMatchObject(refused('notAllowed'));
    }
  });
});
