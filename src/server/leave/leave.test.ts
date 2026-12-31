import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { openDemo, type Demo } from '../../../tests/demo';
import { addHoliday, confirmHoliday, removeHoliday } from '../company/commands';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { env } from '../env';
import { adjustBalance, answerLeave, askForLeave, cancelLeave, reopenLeave } from './commands';
import { getBalance, getTeamCalendar, listRequestsOf, listWaiting } from './queries';

/* Today is 30 December 2026. */
let demo: Demo;
let mona: Scope & { employeeId: string };
let karim: Scope & { employeeId: string };
let salma: Scope & { employeeId: string };

beforeAll(async () => {
  demo = await openDemo();
  ({ mona, karim, salma } = demo);
});

const refused = (code: string) => ({ name: 'Refusal', code });
const waitingFor = async (scope: Scope, code: number) => {
  const request = (await listWaiting(scope)).find((row) => row.person.id === demo.idOf(code));
  if (!request) throw new Error(`Nothing is waiting for ${code}.`);
  return request;
};
const bookedDays = async (requestId: string) =>
  (await demo.db.select().from(t.leaveDays).where(eq(t.leaveDays.requestId, requestId)))
    .map((row) => row.day)
    .sort();
const leftIn2027 = async (scope: Scope & { employeeId: string }) =>
  (await getBalance(scope, scope.employeeId, 2027))?.left;

describe('asking for leave', () => {
  it('books only the working days, and holds them while the request waits', async () => {
    const before = (await leftIn2027(salma))!;
    // Sunday 7 to Thursday 11 March. The last three days are Eid.
    const { id, approved } = await askForLeave(salma, {
      employeeId: salma.employeeId,
      kind: 'annual',
      start: '2027-03-07',
      end: '2027-03-11',
    });
    expect(approved).toBe(false);
    expect(await bookedDays(id)).toEqual(['2027-03-07', '2027-03-08']);
    expect(await leftIn2027(salma)).toBe(before - 2);
    await cancelLeave(salma, id);
    expect(await leftIn2027(salma)).toBe(before);
  });

  it('refuses what the rules refuse, whatever the browser sent', async () => {
    const ask = (
      kind: 'annual' | 'casual' | 'maternity',
      start: `${number}-${number}-${number}`,
      end: `${number}-${number}-${number}`,
    ) => askForLeave(salma, { employeeId: salma.employeeId, kind, start, end });
    await expect(ask('annual', '2027-04-04', '2027-06-30')).rejects.toMatchObject(refused('leaveRefused')); // Too long.
    await expect(ask('annual', '2027-01-19', '2027-01-19')).rejects.toMatchObject(refused('leaveRefused')); // Already booked.
    await expect(ask('casual', '2027-04-04', '2027-04-07')).rejects.toMatchObject(refused('leaveRefused')); // Two days at most.
  });

  it('does not let anyone ask in the name of a colleague', async () => {
    const draft = {
      employeeId: demo.idOf(13),
      kind: 'annual',
      start: '2027-04-04',
      end: '2027-04-04',
    } as const;
    await expect(askForLeave(salma, draft)).rejects.toMatchObject(refused('notAllowed'));
    await expect(askForLeave(karim, draft)).rejects.toMatchObject(refused('notAllowed'));
  });

  it('is approved at once when HR writes down a phone call', async () => {
    const { id, approved } = await askForLeave(mona, {
      employeeId: demo.idOf(23),
      kind: 'sick',
      start: '2026-12-30',
      end: '2026-12-30',
    });
    expect(approved).toBe(true);
    const [request] = await listRequestsOf(mona, demo.idOf(23), 1);
    expect(request).toMatchObject({ id, status: 'approved', answer: { by: { nameEn: 'Mona Hafez' } } });
  });

  it('keeps unpaid leave out of a month that is already paid', async () => {
    const draft = {
      employeeId: salma.employeeId,
      kind: 'unpaid',
      start: '2026-11-22',
      end: '2026-11-22',
    } as const;
    await expect(askForLeave(salma, draft)).rejects.toMatchObject(refused('monthLocked'));
  });
});

describe('answering', () => {
  it('shows each request to the people who may answer it, with the facts they need', async () => {
    const names = async (scope: Scope) => (await listWaiting(scope)).map((row) => row.person.nameEn).sort();
    expect(await names(karim)).toEqual(['Amal Ibrahim', 'Sherine Lotfy', 'Youssef Magdy']);
    expect(await names(mona)).toEqual(['Amal Ibrahim', 'Salma Adel', 'Sherine Lotfy', 'Youssef Magdy']);
    expect(await names(salma)).toEqual([]);
    const amal = await waitingFor(karim, 7);
    expect(amal.alsoAway.map((person) => person.nameEn)).toEqual(['Hassan Abdelrahman']);
    expect(amal.leftAfter).toBe(20);
  });

  it('lets one answer win, and tells the second person', async () => {
    const { id } = await waitingFor(karim, 6);
    await expect(answerLeave(salma, id, 'approved')).rejects.toMatchObject(refused('notFound')); // She cannot even see it.
    await answerLeave(karim, id, 'approved');
    await expect(answerLeave(mona, id, 'declined')).rejects.toMatchObject(refused('alreadyAnswered'));
  });

  it('gives the days back when a request is declined, and holds them again after an undo', async () => {
    const { id, days } = await waitingFor(karim, 9);
    expect(await bookedDays(id)).toHaveLength(days);
    await answerLeave(karim, id, 'declined', 'The roastery is short that week.');
    expect(await bookedDays(id)).toEqual([]);
    await reopenLeave(karim, id);
    expect(await bookedDays(id)).toHaveLength(days);
    expect((await waitingFor(karim, 9)).answer).toBeNull();
  });

  it('can be taken back after the first day by the one who gave it, for a day', async () => {
    const youssef = demo.as('employee', 6);
    const { id } = await askForLeave(youssef, {
      employeeId: youssef.employeeId,
      kind: 'sick',
      start: '2026-12-30',
      end: '2026-12-30',
    });
    await answerLeave(karim, id, 'approved');
    await expect(reopenLeave(karim, id)).resolves.toBeUndefined();
    await answerLeave(karim, id, 'approved');
    // Two days later the leave is part of the past, and only HR may change that.
    await demo.db
      .update(t.leaveRequests)
      .set({ answeredAt: new Date(Date.now() - 2 * 86_400_000) })
      .where(eq(t.leaveRequests.id, id));
    await expect(reopenLeave(karim, id)).rejects.toMatchObject(refused('alreadyStarted'));
    await expect(reopenLeave(mona, id)).resolves.toBeUndefined();
    await cancelLeave(youssef, id);
  });

  it('does not let HR answer their own request', async () => {
    const { id, approved } = await askForLeave(mona, {
      employeeId: mona.employeeId,
      kind: 'annual',
      start: '2027-04-04',
      end: '2027-04-05',
    });
    expect(approved).toBe(false);
    await expect(answerLeave(mona, id, 'approved')).rejects.toMatchObject(refused('notAllowed'));
  });
});

describe('cancelling', () => {
  it('is up to the person until the first day, and up to HR after it', async () => {
    const hassan = demo.as('employee', 5);
    const current = (await listRequestsOf(hassan, hassan.employeeId)).find(
      (row) => row.start <= '2026-12-30' && row.end >= '2026-12-30',
    )!;
    expect(current.canCancel).toBe(false);
    await expect(cancelLeave(hassan, current.id)).rejects.toMatchObject(refused('alreadyStarted'));
    await cancelLeave(mona, current.id);
    expect(await bookedDays(current.id)).toEqual([]);
    await expect(cancelLeave(mona, current.id)).rejects.toMatchObject(refused('alreadyAnswered'));
  });
});

describe('what each person may see', () => {
  it('gives a manager the number of days, and keeps the reasons behind it private', async () => {
    const forManager = await getBalance(karim, demo.idOf(8));
    expect(forManager?.left).toBeGreaterThan(20);
    expect(forManager?.balance).toBeNull();
    // The working says "a person with a disability gets 45 days". HR and the person may read that.
    expect((await getBalance(mona, demo.idOf(8)))?.balance?.working.lines[0]?.label.key).toBe(
      'leave.basis.disability',
    );
    await expect(getBalance(salma, demo.idOf(8))).rejects.toMatchObject(refused('notAllowed'));
  });

  it('tells colleagues that someone is away, but never why', async () => {
    const dayOf = async (scope: Scope, code: number) => {
      const { departments } = await getTeamCalendar(scope, '2026-12');
      return departments
        .flatMap((team) => team.people)
        .find((row) => row.person.id === demo.idOf(code))
        ?.days.at(-1);
    };
    expect(await dayOf(salma, 19)).toMatchObject({ kind: null, approved: true });
    expect(await dayOf(mona, 19)).toMatchObject({ kind: 'sick', approved: true });
  });

  it('keeps the kind from someone who has a team but only an ordinary account', async () => {
    // Karim leads the roastery. HR can still decide that he does not answer requests in Rukn.
    const plain = demo.as('employee', 4);
    const team = [5, 6, 7, 8, 9, 10].map(demo.idOf);
    const kindsSeenBy = async (scope: Scope) => {
      const { departments } = await getTeamCalendar(scope, '2027-01');
      return departments
        .flatMap((department) => department.people)
        .filter((row) => team.includes(row.person.id))
        .flatMap((row) => row.days.map((day) => day.kind));
    };
    expect(await kindsSeenBy(karim)).toContain('annual');
    expect((await kindsSeenBy(plain)).every((kind) => kind === null)).toBe(true);
    const requests = await inCompany(plain, (tx) =>
      tx
        .select()
        .from(t.leaveRequests)
        .where(eq(t.leaveRequests.employeeId, demo.idOf(9))),
    );
    expect(requests).toEqual([]);
  });

  it('gives a leave its whole length, over the end of the month and its holidays', async () => {
    const { id } = await askForLeave(salma, {
      employeeId: salma.employeeId,
      kind: 'annual',
      start: '2027-04-26',
      end: '2027-05-04',
    });
    const calendar = await getTeamCalendar(salma, '2027-04');
    // Labour Day is in May, and the page of April still has to know that it is free.
    expect(calendar.holidays.map((holiday) => holiday.day)).not.toContain('2027-05-01');
    expect(calendar.daysOff).toEqual(expect.arrayContaining(['2027-04-25', '2027-05-01']));
    const { days } = calendar.departments
      .flatMap((team) => team.people)
      .find((row) => row.person.id === salma.employeeId)!;
    expect(days.at(-1)?.day).toBe('2027-05-04');
    await cancelLeave(salma, id);
  });

  it('does not show colleagues that someone asked', async () => {
    const daysSeenBy = (scope: Scope) =>
      inCompany(scope, (tx) =>
        tx
          .select()
          .from(t.leaveDays)
          .where(eq(t.leaveDays.employeeId, demo.idOf(9))),
      );
    const waiting = (rows: { approved: boolean }[]) => rows.filter((row) => !row.approved).length;
    expect(waiting(await daysSeenBy(karim))).toBeGreaterThan(0);
    expect(waiting(await daysSeenBy(salma))).toBe(0);
  });
});

describe('when the calendar changes', () => {
  it('gives a day back when a holiday lands inside a leave, and takes it again when the holiday goes', async () => {
    const { id } = await askForLeave(salma, {
      employeeId: salma.employeeId,
      kind: 'annual',
      start: '2027-04-11',
      end: '2027-04-13',
    });
    expect(await bookedDays(id)).toHaveLength(3);
    const { recounted } = await addHoliday(mona, { day: '2027-04-12', nameEn: 'Extra day off', nameAr: '' });
    expect(recounted).toBe(1);
    expect(await bookedDays(id)).toEqual(['2027-04-11', '2027-04-13']);
    const [holiday] = await demo.db.select().from(t.holidays).where(eq(t.holidays.nameEn, 'Extra day off'));
    await removeHoliday(mona, [holiday!.id]);
    expect(await bookedDays(id)).toHaveLength(3);
  });

  it('moves all the days of one holiday together', async () => {
    const eid = await demo.db.select().from(t.holidays).where(eq(t.holidays.nameEn, 'Eid al-Fitr'));
    const next = eid.filter((row) => row.day > '2027-01-01').sort((a, b) => a.day.localeCompare(b.day));
    await confirmHoliday(
      mona,
      next.map((row) => row.id),
      '2027-03-10',
    );
    const moved = await demo.db.select().from(t.holidays).where(eq(t.holidays.nameEn, 'Eid al-Fitr'));
    const days = moved.filter((row) => row.day > '2027-01-01').sort((a, b) => a.day.localeCompare(b.day));
    expect(days.map((row) => row.day)).toEqual(['2027-03-10', '2027-03-11', '2027-03-12']);
    expect(days.every((row) => row.confirmed)).toBe(true);
  });

  it('refuses a second holiday on the same day', async () => {
    await expect(addHoliday(mona, { day: '2027-01-07', nameEn: 'Twice', nameAr: '' })).rejects.toMatchObject(
      refused('dayTaken'),
    );
  });
});

describe('in January', () => {
  it('HR can still write down a day of December, from the balance of December', async () => {
    env.RUKN_TODAY = '2027-01-04';
    try {
      const mariam = demo.as('employee', 23);
      const before = (await getBalance(mona, mariam.employeeId, 2026))!.left;
      const { approved } = await askForLeave(mona, {
        employeeId: mariam.employeeId,
        kind: 'annual',
        start: '2026-12-28',
        end: '2026-12-28',
      });
      expect(approved).toBe(true);
      expect((await getBalance(mona, mariam.employeeId, 2026))!.left).toBe(before - 1);
    } finally {
      env.RUKN_TODAY = '2026-12-30';
    }
  });
});

describe('changing a balance by hand', () => {
  it('needs HR and a reason', async () => {
    const change = {
      employeeId: salma.employeeId,
      year: 2027,
      days: 2,
      kind: 'manual',
      reason: 'Worked on a rest day',
    } as const;
    await expect(adjustBalance(karim, change)).rejects.toMatchObject(refused('notAllowed'));
    await expect(adjustBalance(mona, { ...change, reason: ' ' })).rejects.toMatchObject(refused('invalid'));
    const before = (await leftIn2027(salma))!;
    await adjustBalance(mona, change);
    expect(await leftIn2027(salma)).toBe(before + 2);
  });
});
