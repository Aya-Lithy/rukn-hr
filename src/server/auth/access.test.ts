import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Role } from '@/domain/access/can';
import { openDemo, type Demo } from '../../../tests/demo';
import { useDatabase } from '../db/client';
import * as t from '../db/schema';
import { startDemo } from '../demo/start';
import { listHistory } from '../history/queries';
import { setLastDay } from '../people/commands';
import { invite, listAccess, setRole } from './access';
import { acceptInvite, findSession, readInvite, signIn, signUp } from './accounts';
import { forgetOldLimits, insistNotTooMany } from './limits';

let demo: Demo;
beforeAll(async () => {
  demo = await openDemo();
});

const refused = (code: string) => ({ name: 'Refusal', code });
const password = 'coffee and cream';
let visits = 0;
/** Lets someone in, and returns what they get. */
const join = async (code: number, role: Role, email = `person${code}@example.com`) => {
  const { token } = await invite(demo.mona, demo.idOf(code), role);
  return (await findSession(await acceptInvite({ token, email, password }, `join-${visits++}`)))!;
};
const rowOf = async (code: number) =>
  (await listAccess(demo.mona)).find((row) => row.person.id === demo.idOf(code));

describe('an invite', () => {
  it('stops the one before it', async () => {
    const first = await invite(demo.mona, demo.idOf(13), 'employee');
    const second = await invite(demo.mona, demo.idOf(13), 'manager');
    expect(await readInvite(first.token)).toBeNull();
    expect(await readInvite(second.token)).not.toBeNull();
    expect((await rowOf(13))?.invitedUntil).toBe(second.until);
  });

  it('lasts for a week', async () => {
    const { until } = await invite(demo.mona, demo.idOf(14), 'employee');
    const days = (new Date(until).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
    await demo.db
      .update(t.invites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.invites.employeeId, demo.idOf(14)));
    expect((await rowOf(14))?.invitedUntil).toBeNull();
  });

  it('refuses an old link and a made-up one in the same words', async () => {
    const { token } = await invite(demo.mona, demo.idOf(14), 'employee');
    await demo.db
      .update(t.invites)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(t.invites.employeeId, demo.idOf(14)));
    for (const link of [token, 'made up']) {
      await expect(
        acceptInvite({ token: link, email: 'late@example.com', password }, 'late'),
      ).rejects.toMatchObject(refused('linkExpired'));
    }
  });

  it('still works after a try with an email that somebody else has', async () => {
    await join(16, 'employee', 'habiba@example.com');
    const { token } = await invite(demo.mona, demo.idOf(17), 'employee');
    const accept = (email: string) => acceptInvite({ token, email, password }, 'typo');
    await expect(accept('Habiba@Example.com')).rejects.toMatchObject(refused('emailTaken'));
    await expect(accept('ali@example.com')).resolves.toBeTruthy();
  });

  it('changes the role of someone who already has an account, once they use it', async () => {
    const before = await join(18, 'employee');
    expect(before.scope.role).toBe('employee');
    const { token } = await invite(demo.mona, demo.idOf(18), 'manager');
    expect((await rowOf(18))?.role).toBe('employee');
    const after = await findSession(
      await acceptInvite({ token, email: 'sameh@example.com', password }, 'again'),
    );
    expect(after?.scope.role).toBe('manager');
    expect(await rowOf(18)).toMatchObject({
      role: 'manager',
      email: 'sameh@example.com',
      invitedUntil: null,
    });
  });

  it('is not for yourself', async () => {
    await expect(invite(demo.mona, demo.mona.employeeId, 'manager')).rejects.toMatchObject(
      refused('notAllowed'),
    );
  });

  it('offers the manager role first to someone who has a team', async () => {
    expect(await rowOf(11)).toMatchObject({ suggested: 'manager' });
    expect(await rowOf(20)).toMatchObject({ suggested: 'employee' });
  });

  it('is written down with its role, and so is the first sign-in', async () => {
    await join(20, 'employee');
    const { entries } = await listHistory(demo.mona, { subjectId: demo.idOf(20) });
    expect(entries.slice(0, 2)).toMatchObject([
      { event: 'access.joined' },
      { event: 'access.invited', details: { role: 'employee' } },
    ]);
  });
});

describe('roles', () => {
  it('can only change for someone who has an account', async () => {
    await expect(setRole(demo.mona, demo.idOf(27), 'manager')).rejects.toMatchObject(refused('notFound'));
  });

  it('are gone together with an open invite', async () => {
    const { token } = await invite(demo.mona, demo.idOf(27), 'employee');
    await setRole(demo.mona, demo.idOf(27), null);
    expect(await readInvite(token)).toBeNull();
  });

  it('that change also stop an open invite, or the old link would bring the old role back', async () => {
    await join(21, 'manager');
    const { token } = await invite(demo.mona, demo.idOf(21), 'manager');
    await setRole(demo.mona, demo.idOf(21), 'employee');
    expect(await readInvite(token)).toBeNull();
    expect(await rowOf(21)).toMatchObject({ role: 'employee', invitedUntil: null });
  });

  it('are up to HR, and to nobody else', async () => {
    for (const scope of [demo.karim, demo.salma]) {
      await expect(listAccess(scope)).rejects.toMatchObject(refused('notAllowed'));
      await expect(setRole(scope, demo.idOf(16), 'manager')).rejects.toMatchObject(refused('notAllowed'));
    }
    const other = (await findSession(await startDemo('roles')))!;
    await expect(setRole(other.scope, demo.idOf(16), 'manager')).rejects.toMatchObject(refused('notFound'));
    expect((await rowOf(16))?.role).toBe('employee');
  });

  it('never leave a company without HR, whatever old link someone opens', async () => {
    const tarek = await join(3, 'admin');
    // Mona sends Tarek a link as an employee. Before he opens it, he takes her access away.
    const { token } = await invite(demo.mona, demo.idOf(3), 'employee');
    await setRole(tarek.scope, demo.mona.employeeId, 'employee');
    await acceptInvite({ token, email: 'tarek@example.com', password }, 'last').catch(() => undefined);
    const accounts = await demo.db
      .select({ role: t.accounts.role })
      .from(t.accounts)
      .where(eq(t.accounts.companyId, demo.companyId));
    expect(accounts.map((account) => account.role)).toContain('admin');
  });
});

describe('the last HR account', () => {
  // Every test here starts with Mona as the only one.
  const open = async () => {
    const own = await openDemo();
    const { token } = await invite(own.mona, own.idOf(4), 'admin');
    const second = await acceptInvite({ token, email: 'second@example.com', password }, 'second');
    return { own, second: (await findSession(second))!.scope };
  };

  it('cannot be given a last day at work, because it would close the door behind itself', async () => {
    const { own, second } = await open();
    try {
      // Two can go one after the other, but never both.
      await setLastDay(second, own.mona.employeeId, '2027-01-31');
      await expect(setLastDay(own.mona, second.employeeId, '2027-01-31')).rejects.toMatchObject(
        refused('lastAdmin'),
      );
      // And with Mona on her way out, the second one is the last.
      await expect(setRole(own.mona, second.employeeId, 'employee')).rejects.toMatchObject(
        refused('lastAdmin'),
      );
      await setLastDay(second, own.mona.employeeId, null);
      await expect(setRole(own.mona, second.employeeId, 'employee')).resolves.toBeUndefined();
    } finally {
      useDatabase(demo.db);
    }
  });
});

describe('limits', () => {
  it('count each address and each kind of try on its own', async () => {
    const attempt = (what: string, who: string) =>
      insistNotTooMany(demo.db, { what, who, most: 2, minutes: 5 });
    await attempt('knock', 'a');
    await attempt('knock', 'a');
    await expect(attempt('knock', 'a')).rejects.toMatchObject(refused('tooMany'));
    await expect(attempt('knock', 'b')).resolves.toBeUndefined();
    await expect(attempt('ring', 'a')).resolves.toBeUndefined();
  });

  it('do not let more tries push the end further away', async () => {
    const attempt = () => insistNotTooMany(demo.db, { what: 'wait', who: 'c', most: 1, minutes: 5 });
    const ends = async () =>
      (await demo.db.select().from(t.rateLimits)).map((row) => row.resetsAt.getTime()).sort();
    await attempt();
    const before = await ends();
    await attempt().catch(() => undefined);
    expect(await ends()).toEqual(before);
  });

  it('stop one address that opens company after company', async () => {
    const most = 10;
    for (let i = 0; i < most; i++)
      await insistNotTooMany(demo.db, { what: 'sign-up', who: '9.9.9.9', most, minutes: 60 });
    const company = { company: 'X', name: 'Y', job: 'Z', email: 'x@example.com', password };
    await expect(signUp(company, '9.9.9.9')).rejects.toMatchObject(refused('tooMany'));
    await expect(signUp(company, '9.9.9.8')).resolves.toBeTruthy();
  });

  it('stop one address that tries many emails', async () => {
    for (let i = 0; i < 60; i++)
      await insistNotTooMany(demo.db, { what: 'sign-in-ip', who: '8.8.8.8', most: 60, minutes: 15 });
    await expect(signIn({ email: 'new@example.com', password }, '8.8.8.8')).rejects.toMatchObject(
      refused('tooMany'),
    );
  });

  it('keep no address and no email that somebody could read', async () => {
    await signIn({ email: 'secret@example.com', password }, '7.7.7.7').catch(() => undefined);
    const keys = (await demo.db.select().from(t.rateLimits)).map((row) => row.key).join(' ');
    expect(keys).not.toMatch(/secret|example|7\.7\.7\.7|sign-in/);
  });

  it('are forgotten once they are over', async () => {
    await demo.db.update(t.rateLimits).set({ resetsAt: new Date(Date.now() - 1000) });
    await insistNotTooMany(demo.db, { what: 'fresh', who: 'd', most: 1, minutes: 5 });
    await forgetOldLimits(demo.db);
    expect(await demo.db.select().from(t.rateLimits)).toHaveLength(1);
  });
});
