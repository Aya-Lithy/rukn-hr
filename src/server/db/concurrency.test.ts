import { and, eq, sql } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openDemo, type Demo } from '../../../tests/demo';
import { invite, setRole } from '../auth/access';
import { acceptInvite } from '../auth/accounts';
import { addHoliday } from '../company/commands';
import { answerLeave, askForLeave, cancelLeave } from '../leave/commands';
import { getBalance, listWaiting } from '../leave/queries';
import { approvePayroll } from '../payroll/commands';
import type { Transaction } from './client';
import { lockAccess, lockLeave, lockPayroll } from './locks';
import * as t from './schema';
import type { Scope } from './scope';

/*
 * Two people press a button at the same moment. Only a real server can test this: the built-in database has
 * one connection, so there the second person always waits for the first. See TEST_DATABASE_URL in .env.example.
 */

const isRealServer = Boolean(process.env.TEST_DATABASE_URL);

let demo: Demo;
beforeAll(async () => {
  if (isRealServer) demo = await openDemo();
});
beforeEach((context) => {
  context.skip(!isRealServer, 'needs many connections: set TEST_DATABASE_URL to a real Postgres');
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Makes "at the same moment" certain and not a matter of luck. It holds what everyone needs, waits until all
 * of them stand in line for it, and then lets go. If a lock is ever removed from the code, nobody stands in
 * line, and the test fails.
 */
async function together<T>(hold: (tx: Transaction) => Promise<unknown>, works: (() => Promise<T>)[]) {
  const { running } = await demo.db.transaction(async (tx) => {
    await hold(tx);
    const running = Promise.allSettled(works.map((work) => work()));
    for (let tries = 0; (await inLine()) < works.length; tries++) {
      if (tries > 200) throw new Error('They did not all wait for the same lock.');
      await sleep(25);
    }
    return { running }; // Inside an object, so that nobody awaits it before the lock is free.
  });
  const results = await running;
  return {
    won: results.filter((result) => result.status === 'fulfilled').length,
    refused: results.flatMap((result) =>
      result.status === 'rejected' ? [(result.reason as { code?: string }).code] : [],
    ),
  };
}

async function inLine(): Promise<number> {
  const { rows } = (await demo.db.execute(sql`
    select count(*)::int as waiting from pg_stat_activity
    where datname = current_database() and wait_event_type = 'Lock'`)) as { rows: { waiting: number }[] };
  return rows[0]?.waiting ?? 0;
}

const waitingFrom = async (scope: Scope, code: number): Promise<string> => {
  const request = (await listWaiting(scope)).find((row) => row.person.id === demo.idOf(code));
  if (!request) throw new Error(`Nothing is waiting for ${code}.`);
  return request.id;
};
const requestOf = async (id: string) =>
  (await demo.db.select().from(t.leaveRequests).where(eq(t.leaveRequests.id, id)))[0];
const eventsAbout = (event: string, code: number) =>
  demo.db
    .select()
    .from(t.history)
    .where(and(eq(t.history.event, event), eq(t.history.subjectId, demo.idOf(code))));

describe('at the same moment', () => {
  it('two answers to one leave request: the first one counts', async () => {
    const id = await waitingFrom(demo.karim, 6);
    const result = await together(
      (tx) => lockLeave(tx, demo.idOf(6)),
      [() => answerLeave(demo.karim, id, 'approved'), () => answerLeave(demo.mona, id, 'declined')],
    );
    expect(result).toEqual({ won: 1, refused: ['alreadyAnswered'] });
    // The days tell the same story as the answer.
    const days = await demo.db.select().from(t.leaveDays).where(eq(t.leaveDays.requestId, id));
    if ((await requestOf(id))?.status === 'approved') {
      expect(days.length > 0 && days.every((day) => day.approved)).toBe(true);
    } else expect(days).toEqual([]);
  });

  it('two requests that only fit the balance one at a time: one is refused', async () => {
    const { salma } = demo;
    const left = (await getBalance(salma, salma.employeeId, 2027))!.left;
    // Leaves exactly three days, so two days and two days are too many.
    await demo.db.insert(t.leaveAdjustments).values({
      companyId: demo.companyId,
      employeeId: salma.employeeId,
      year: 2027,
      kind: 'manual',
      days: 3 - left,
      reason: 'test',
    });
    const ask = (start: '2027-04-04' | '2027-04-18', end: '2027-04-05' | '2027-04-19') => () =>
      askForLeave(salma, { employeeId: salma.employeeId, kind: 'annual', start, end });
    const result = await together(
      (tx) => lockLeave(tx, salma.employeeId),
      [ask('2027-04-04', '2027-04-05'), ask('2027-04-18', '2027-04-19')],
    );
    expect(result).toEqual({ won: 1, refused: ['leaveRefused'] });
    expect((await getBalance(salma, salma.employeeId, 2027))?.left).toBe(1);
  });

  it('HR approves leave that has begun, and the person cancels it: whoever is second is told', async () => {
    const sherine = demo.as('employee', 9);
    const { id } = await askForLeave(sherine, {
      employeeId: sherine.employeeId,
      kind: 'casual',
      start: '2026-12-30',
      end: '2026-12-30',
    });
    const result = await together(
      (tx) => lockLeave(tx, sherine.employeeId),
      [() => answerLeave(demo.mona, id, 'approved'), () => cancelLeave(sherine, id)],
    );
    expect(result.won).toBe(1);
    const status = (await requestOf(id))?.status;
    expect(result.refused).toEqual([status === 'approved' ? 'alreadyStarted' : 'alreadyAnswered']);
  });

  it('two clicks on "cancel": the request is cancelled once', async () => {
    const id = await waitingFrom(demo.mona, 12);
    const cancel = () => cancelLeave(demo.salma, id);
    const result = await together((tx) => lockLeave(tx, demo.salma.employeeId), [cancel, cancel]);
    expect(result.won).toBe(1);
    expect(await eventsAbout('leave.cancelled', 12)).toHaveLength(1);
  });

  it('someone asks for leave while HR adds a holiday inside it: the holiday is not taken from the balance', async () => {
    const ziad = demo.as('employee', 13);
    const result = await together<unknown>(
      (tx) => lockLeave(tx, ziad.employeeId),
      [
        () =>
          askForLeave(ziad, {
            employeeId: ziad.employeeId,
            kind: 'annual',
            start: '2027-05-09',
            end: '2027-05-11',
          }),
        () => addHoliday(demo.mona, { day: '2027-05-10', nameEn: 'Extra day off', nameAr: '' }),
      ],
    );
    expect(result.won).toBe(2);
    const booked = await demo.db
      .select()
      .from(t.leaveDays)
      .where(eq(t.leaveDays.employeeId, ziad.employeeId));
    const inMay = booked.map((row) => row.day).filter((day) => day.startsWith('2027-05'));
    expect(inMay.sort()).toEqual(['2027-05-09', '2027-05-11']);
  });

  it('one invite used twice: one person gets in', async () => {
    const { token } = await invite(demo.mona, demo.idOf(11), 'employee');
    const join = (email: string) => () => acceptInvite({ token, email, password: 'coffee and cream' }, email);
    const result = await together(
      (tx) =>
        tx
          .select()
          .from(t.invites)
          .where(eq(t.invites.employeeId, demo.idOf(11)))
          .for('update'),
      [join('one@example.com'), join('two@example.com')],
    );
    expect(result).toEqual({ won: 1, refused: ['linkExpired'] });
    const accounts = await demo.db
      .select()
      .from(t.accounts)
      .where(eq(t.accounts.employeeId, demo.idOf(11)));
    expect(accounts).toHaveLength(1);
    expect(
      await demo.db.select().from(t.sessions).where(eq(t.sessions.accountId, accounts[0]!.id)),
    ).toHaveLength(1);
  });

  it('one email for two people: one of them is told', async () => {
    const links = [
      await invite(demo.mona, demo.idOf(13), 'employee'),
      await invite(demo.mona, demo.idOf(14), 'employee'),
    ];
    const results = await Promise.allSettled(
      links.map(({ token }) =>
        acceptInvite({ token, email: 'same@example.com', password: 'coffee and cream' }, 'same'),
      ),
    );
    expect(
      results
        .map((result) => (result.status === 'fulfilled' ? 'in' : (result.reason as { code: string }).code))
        .sort(),
    ).toEqual(['emailTaken', 'in']);
  });

  it('two invites for one person: only the newest link works', async () => {
    const again = () => invite(demo.mona, demo.idOf(18), 'employee');
    expect((await together((tx) => lockAccess(tx, demo.companyId), [again, again])).won).toBe(2);
    expect(
      await demo.db
        .select()
        .from(t.invites)
        .where(eq(t.invites.employeeId, demo.idOf(18))),
    ).toHaveLength(1);
  });

  it('two HR people take each other out: one HR account always stays', async () => {
    const { token } = await invite(demo.mona, demo.idOf(4), 'admin');
    await acceptInvite({ token, email: 'karim@example.com', password: 'coffee and cream' }, 'karim');
    const karim = demo.as('admin', 4);
    const result = await together(
      (tx) => lockAccess(tx, demo.companyId),
      [() => setRole(demo.mona, karim.employeeId, null), () => setRole(karim, demo.mona.employeeId, null)],
    );
    expect(result).toEqual({ won: 1, refused: ['lastAdmin'] });
  });

  it('two people approve the same month: it is written down once', async () => {
    const approve = () => approvePayroll(demo.mona, '2026-12');
    const result = await together((tx) => lockPayroll(tx, demo.companyId), [approve, approve]);
    expect(result).toEqual({ won: 1, refused: ['monthLocked'] });
    const slips = await demo.db.select().from(t.payslips).where(eq(t.payslips.month, '2026-12'));
    expect(slips).toHaveLength(28);
  });
});
