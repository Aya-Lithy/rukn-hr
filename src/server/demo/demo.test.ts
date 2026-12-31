import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { openDemo, type Demo } from '../../../tests/demo';
import { invite } from '../auth/access';
import { acceptInvite, findSession, signUp } from '../auth/accounts';
import * as t from '../db/schema';
import { becomePersona, startDemo } from './start';

let demo: Demo;
beforeAll(async () => {
  demo = await openDemo();
});

const refused = (code: string) => ({ name: 'Refusal', code });
const open = async (ip: string) => (await findSession(await startDemo(ip)))!;

describe('the demo', () => {
  it('lets a visitor look through three pairs of eyes', async () => {
    const token = await startDemo('10');
    const asMona = (await findSession(token))!;
    const next = await becomePersona(asMona.scope, 'employee');
    expect(await findSession(next)).toMatchObject({
      person: { nameEn: 'Salma Adel' },
      scope: { role: 'employee' },
    });
  });

  it('does not let anyone switch inside a real company', async () => {
    const token = await signUp(
      {
        company: 'Nile Books',
        name: 'Aida Zaki',
        job: 'Owner',
        email: 'a@example.com',
        password: 'a long password',
      },
      '11',
    );
    const { scope } = (await findSession(token))!;
    await expect(becomePersona(scope, 'admin')).rejects.toMatchObject(refused('notAllowed'));
  });

  it('does not lock a visitor out who gave one of the three a last day', async () => {
    const { scope } = await open('13');
    const salma = (await findSession(await becomePersona(scope, 'employee')))!.scope;
    await demo.db
      .update(t.employees)
      .set({ endDate: '2026-12-29' })
      .where(eq(t.employees.id, salma.employeeId));
    await expect(becomePersona(scope, 'employee')).rejects.toMatchObject(refused('notAllowed'));
    await expect(becomePersona(scope, 'manager')).resolves.toBeTruthy();
  });

  it('keeps no email: someone who tried it in there can open a real company with it later', async () => {
    const visitor = await open('14');
    const email = 'curious@example.com';
    const password = 'a long password';
    const [person] = await demo.db
      .select({ id: t.employees.id })
      .from(t.employees)
      .where(and(eq(t.employees.companyId, visitor.scope.companyId), eq(t.employees.code, 13)));
    const { token } = await invite(visitor.scope, person!.id, 'employee');
    await acceptInvite({ token, email, password }, '14');
    const start = () =>
      signUp({ company: 'Real Books', name: 'Aida Zaki', job: 'Owner', email, password }, '14');
    // While the demo is open, the email belongs to it.
    await expect(start()).rejects.toMatchObject(refused('emailTaken'));
    await demo.db
      .update(t.companies)
      .set({ demoUntil: new Date(Date.now() - 1000) })
      .where(eq(t.companies.id, visitor.scope.companyId));
    expect(await findSession(await start())).toMatchObject({ company: { nameEn: 'Real Books' } });
  });

  it('is private to one visitor, and is cleared away after a day', async () => {
    const [first, second] = [await open('12'), await open('12')];
    expect(first.scope.companyId).not.toBe(second.scope.companyId);
    await demo.db
      .update(t.companies)
      .set({ demoUntil: new Date(Date.now() - 1000) })
      .where(eq(t.companies.id, first.scope.companyId));
    await open('12');
    expect(await demo.db.select().from(t.companies).where(eq(t.companies.id, first.scope.companyId))).toEqual(
      [],
    );
    expect(
      await demo.db.select().from(t.payslips).where(eq(t.payslips.companyId, first.scope.companyId)),
    ).toEqual([]);
  });
});
