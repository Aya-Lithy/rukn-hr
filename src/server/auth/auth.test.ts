import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { openDemo, type Demo } from '../../../tests/demo';
import { updateCompany } from '../company/commands';
import { getCompanySettings } from '../company/queries';
import * as t from '../db/schema';
import { startDemo } from '../demo/start';
import { getHrHome } from '../home/queries';
import { listPayrollMonths } from '../payroll/queries';
import { listPeople } from '../people/queries';
import { invite, listAccess, setRole } from './access';
import { acceptInvite, closeSession, findSession, readInvite, signIn, signUp } from './accounts';
import { insistNotTooMany } from './limits';

let demo: Demo;
beforeAll(async () => {
  demo = await openDemo();
});

const refused = (code: string) => ({ name: 'Refusal', code });
const founder = {
  company: 'Nile Books',
  name: 'Aida Zaki',
  job: 'Owner',
  email: 'Aida@Example.com ',
  password: 'a long password',
};

describe('a new company', () => {
  it('opens with one HR account, a holiday calendar and an empty payroll', async () => {
    const session = await findSession(await signUp(founder, '1'));
    expect(session).toMatchObject({
      scope: { role: 'admin' },
      person: { nameEn: 'Aida Zaki' },
      company: { demoUntil: null },
    });
    const home = await getHrHome(session!.scope);
    expect(home).toMatchObject({
      lawChange: null,
      waiting: [],
      // With no month before this one, there is nothing that could have changed.
      payroll: { people: 0, changed: null },
      firstSteps: { people: false, details: false },
    });
    expect(home.holidays.length).toBeGreaterThan(0);
    expect((await listPayrollMonths(session!.scope)).months.every((month) => month.totals.people === 0)).toBe(
      true,
    );
    // It cannot see the demo next door.
    expect((await listPeople(session!.scope)).people).toHaveLength(1);
  });

  it('has one account for each email, however it is written', async () => {
    await expect(signUp({ ...founder, email: 'aida@example.com' }, '1')).rejects.toMatchObject(
      refused('emailTaken'),
    );
  });

  it('checks its settings', async () => {
    const { scope } = (await findSession(
      await signIn({ email: 'aida@example.com', password: founder.password }, '1'),
    ))!;
    const settings = await getCompanySettings(scope);
    await expect(updateCompany(scope, { ...settings, restDays: [] })).rejects.toMatchObject(
      refused('invalid'),
    );
    await updateCompany(scope, { ...settings, nameAr: 'كتب النيل', restDays: [5] });
    expect(await getCompanySettings(scope)).toMatchObject({
      nameEn: 'Nile Books',
      nameAr: 'كتب النيل',
      restDays: [5],
    });
  });
});

describe('signing in', () => {
  it('gives the same answer for a wrong password and an unknown email', async () => {
    await expect(signIn({ email: 'aida@example.com', password: 'nope' }, '2')).rejects.toMatchObject(
      refused('wrongPassword'),
    );
    await expect(signIn({ email: 'nobody@example.com', password: 'nope' }, '2')).rejects.toMatchObject(
      refused('wrongPassword'),
    );
  });

  it('stops someone who keeps guessing, even with the right password in the end', async () => {
    const attempt = { what: 'sign-in', who: 'aida@example.com|3', most: 10, minutes: 15 };
    for (let i = 0; i < 10; i++) await insistNotTooMany(demo.db, attempt);
    const right = (ip = '3') => signIn({ email: 'Aida@example.com', password: founder.password }, ip);
    await expect(right()).rejects.toMatchObject(refused('tooMany'));
    // The owner sits somewhere else. A stranger who guesses must not lock them out.
    await expect(right('home')).resolves.toBeTruthy();
    // A quarter of an hour later the count starts again.
    await demo.db.update(t.rateLimits).set({ resetsAt: new Date(Date.now() - 1000) });
    await expect(right()).resolves.toBeTruthy();
  });

  it('stops a guess that comes from many addresses', async () => {
    const attempt = { what: 'sign-in-email', who: 'aida@example.com', most: 100, minutes: 15 };
    for (let i = 0; i < 100; i++) await insistNotTooMany(demo.db, attempt).catch(() => undefined);
    await expect(
      signIn({ email: 'aida@example.com', password: founder.password }, 'one more'),
    ).rejects.toMatchObject(refused('tooMany'));
    await demo.db.update(t.rateLimits).set({ resetsAt: new Date(Date.now() - 1000) });
  });

  it('ends when the person signs out, and when the session is too old', async () => {
    const token = await signIn({ email: 'aida@example.com', password: founder.password }, '4');
    expect(await findSession(token)).not.toBeNull();
    await closeSession(token);
    expect(await findSession(token)).toBeNull();

    const old = await signIn({ email: 'aida@example.com', password: founder.password }, '4');
    await demo.db.update(t.sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await findSession(old)).toBeNull();
    expect(await findSession('made up')).toBeNull();
  });
});

describe('inviting someone', () => {
  it('works once, and gives exactly the role HR chose', async () => {
    const { token } = await invite(demo.mona, demo.idOf(11), 'manager');
    expect(await readInvite(token)).toMatchObject({
      person: { nameEn: 'Laila Mansour' },
      company: { nameEn: 'Fanar Coffee' },
    });
    const session = await findSession(
      await acceptInvite({ token, email: 'laila@example.com', password: 'coffee and cream' }, '5'),
    );
    expect(session?.scope).toMatchObject({ role: 'manager', employeeId: demo.idOf(11) });
    expect(await readInvite(token)).toBeNull();
    await expect(
      acceptInvite({ token, email: 'other@example.com', password: 'coffee and cream' }, '5'),
    ).rejects.toMatchObject(refused('linkExpired'));
  });

  it('is also the way back in after a lost password, and ends the old sessions', async () => {
    const old = await signIn({ email: 'laila@example.com', password: 'coffee and cream' }, '6');
    const { token } = await invite(demo.mona, demo.idOf(11), 'manager');
    await acceptInvite({ token, email: 'laila@example.com', password: 'a new password' }, '6');
    expect(await findSession(old)).toBeNull();
    await expect(
      signIn({ email: 'laila@example.com', password: 'coffee and cream' }, '6'),
    ).rejects.toMatchObject(refused('wrongPassword'));
    expect(await signIn({ email: 'laila@example.com', password: 'a new password' }, '6')).toBeTruthy();
  });

  it('stops working after a week', async () => {
    const { token } = await invite(demo.mona, demo.idOf(18), 'manager');
    await demo.db.update(t.invites).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await readInvite(token)).toBeNull();
  });

  it('is for HR only, and only for people of the same company', async () => {
    await expect(invite(demo.karim, demo.idOf(6), 'employee')).rejects.toMatchObject(refused('notAllowed'));
    const other = await findSession(await startDemo('7'));
    await expect(invite(other!.scope, demo.idOf(6), 'employee')).rejects.toMatchObject(refused('notFound'));
  });
});

describe('access', () => {
  it('changes at once, without signing out', async () => {
    const token = await signIn({ email: 'laila@example.com', password: 'a new password' }, '8');
    await setRole(demo.mona, demo.idOf(11), 'employee');
    expect((await findSession(token))?.scope.role).toBe('employee');
    await setRole(demo.mona, demo.idOf(11), null);
    expect(await findSession(token)).toBeNull();
    expect((await listAccess(demo.mona)).find((row) => row.person.id === demo.idOf(11))).toMatchObject({
      role: null,
    });
  });

  it('ends on the last day at work', async () => {
    const { token } = await invite(demo.mona, demo.idOf(22), 'employee');
    const session = await acceptInvite(
      { token, email: 'peter@example.com', password: 'coffee and cream' },
      '9',
    );
    await demo.db
      .update(t.employees)
      .set({ endDate: '2026-12-29' })
      .where(eq(t.employees.id, demo.idOf(22)));
    expect(await findSession(session)).toBeNull();
    // Someone who knows the password hears why it does not help. A stranger hears what strangers always hear.
    const back = (password: string) => signIn({ email: 'peter@example.com', password }, '9');
    await expect(back('coffee and cream')).rejects.toMatchObject(refused('accessEnded'));
    await expect(back('a guess')).rejects.toMatchObject(refused('wrongPassword'));
  });

  it('is not promised to someone who has left', async () => {
    const { token } = await invite(demo.mona, demo.idOf(23), 'employee');
    await demo.db
      .update(t.employees)
      .set({ endDate: '2026-12-29' })
      .where(eq(t.employees.id, demo.idOf(23)));
    expect(await readInvite(token)).toBeNull();
    await expect(
      acceptInvite({ token, email: 'gone@example.com', password: 'coffee and cream' }, '9'),
    ).rejects.toMatchObject(refused('linkExpired'));
  });

  it('cannot be taken from yourself, so a company always keeps one HR account', async () => {
    await expect(setRole(demo.mona, demo.mona.employeeId, 'employee')).rejects.toMatchObject(
      refused('notAllowed'),
    );
  });
});
