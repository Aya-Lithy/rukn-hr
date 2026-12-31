import { eq, sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { egp } from '@/domain/money';
import { openDemo, type Demo } from '../../tests/demo';
import { invite, listAccess, setRole } from './auth/access';
import { findSession } from './auth/accounts';
import { confirmHoliday, removeHoliday } from './company/commands';
import { getCompanySettings } from './company/queries';
import * as t from './db/schema';
import type { Scope } from './db/scope';
import { getDeadlinePage } from './deadlines/queries';
import { startDemo } from './demo/start';
import { listHistory } from './history/queries';
import { getHrHome, getPersonYear, getTeamHome } from './home/queries';
import { adjustBalance, answerLeave, askForLeave, cancelLeave, reopenLeave } from './leave/commands';
import {
  countWaiting,
  getBalance,
  getRequestPage,
  getTeamCalendar,
  listBalances,
  listRecentRequests,
  listRequestsOf,
  listWaiting,
} from './leave/queries';
import { setPayItems } from './payroll/commands';
import { getPayrollRun, getPayslip, listMyPayslips, listPayrollMonths } from './payroll/queries';
import {
  changePay,
  confirmPerson,
  editPerson,
  putBack,
  renewContract,
  setFileItem,
  setLastDay,
  undoPayChange,
  type PersonDetails,
} from './people/commands';
import { getPerson, getPersonForm, listPeople, listRefs } from './people/queries';

/*
 * Each secret gets a value that stands nowhere else. Then one person asks for everything there is, about
 * everyone, and the test looks for the secrets of the others in the answers. A new query that forgets a check
 * only has to be added to the list below.
 */

let demo: Demo;
let codes: Map<string, number>;

const secretOf = {
  salary: (code: number) => 7_710_000 + code,
  net: (code: number) => 6_610_000 + code,
  nationalId: (code: number) => `555000000000${String(code).padStart(2, '0')}`,
  phone: (code: number) => `0100777${String(code).padStart(4, '0')}`,
  note: (code: number) => `private note ${code}`,
};

beforeAll(async () => {
  demo = await openDemo();
  const { db } = demo;
  codes = new Map(
    (await db.select({ id: t.employees.id, code: t.employees.code }).from(t.employees)).map((row) => [
      row.id,
      row.code,
    ]),
  );
  for (const [id, code] of codes) {
    await db
      .update(t.salaries)
      .set({ basic: secretOf.salary(code), allowances: 0 })
      .where(eq(t.salaries.employeeId, id));
    await db
      .update(t.payslips)
      .set({ net: secretOf.net(code) })
      .where(eq(t.payslips.employeeId, id));
    await db
      .update(t.employeePrivate)
      .set({ nationalId: secretOf.nationalId(code), phone: secretOf.phone(code) })
      .where(eq(t.employeePrivate.employeeId, id));
    await db
      .update(t.leaveRequests)
      .set({ note: secretOf.note(code) })
      .where(eq(t.leaveRequests.employeeId, id));
  }
});

/** The questions about one person, and the questions about the company. */
const aboutPerson: ((scope: Scope, id: string) => Promise<unknown>)[] = [
  getPerson,
  getPersonForm,
  getPersonYear,
  getBalance,
  getRequestPage,
  listRequestsOf,
  (scope, id) => getPayslip(scope, id, '2026-11'),
  (scope, id) => getPayslip(scope, id, '2026-12'),
  (scope, id) => listHistory(scope, { subjectId: id }),
];
const aboutCompany: ((scope: Scope) => Promise<unknown>)[] = [
  getHrHome,
  getTeamHome,
  getDeadlinePage,
  getCompanySettings,
  listAccess,
  listHistory,
  listPeople,
  listRefs,
  listBalances,
  listWaiting,
  countWaiting,
  listRecentRequests,
  listMyPayslips,
  listPayrollMonths,
  (scope) => getPayrollRun(scope, '2026-12'),
  (scope) => getTeamCalendar(scope, '2026-12'),
  (scope) => getPersonForm(scope),
];

/** Everything that a person gets to read when they try every question, as one long text. */
async function everythingSeenBy(scope: Scope): Promise<string> {
  const answers: unknown[] = [];
  const ask = async (question: () => Promise<unknown>) => {
    try {
      answers.push(await question());
    } catch (error) {
      // A "no" is a good answer. Anything else is a broken query.
      if (!(error instanceof Error) || error.name !== 'Refusal') throw error;
    }
  };
  for (const question of aboutCompany) await ask(() => question(scope));
  for (const id of codes.keys()) for (const question of aboutPerson) await ask(() => question(scope, id));
  return JSON.stringify(answers);
}

/** The numbers of the people whose secret is in the text. */
const found = (text: string, secret: (code: number) => string | number): number[] =>
  [...codes.values()]
    .filter((code) => new RegExp(`(?<!\\d)${secret(code)}(?!\\d)`).test(text))
    .sort((a, b) => a - b);

describe('what leaves the server', () => {
  it('shows HR everything, so the search below really finds something', async () => {
    const text = await everythingSeenBy(demo.mona);
    for (const [name, secret] of Object.entries(secretOf)) {
      const expected = name === 'note' ? 20 : 28;
      expect(found(text, secret).length, name).toBeGreaterThanOrEqual(expected);
    }
  });

  it('never shows a manager the pay, the ID or the phone of anyone else, and no notes from outside the team', async () => {
    const text = await everythingSeenBy(demo.karim);
    expect(found(text, secretOf.salary)).toEqual([4]);
    expect(found(text, secretOf.net)).toEqual([4]);
    expect(found(text, secretOf.nationalId)).toEqual([4]);
    expect(found(text, secretOf.phone)).toEqual([4]);
    // Karim's team has the numbers 5 to 10.
    expect(found(text, secretOf.note).filter((code) => code < 4 || code > 10)).toEqual([]);
    expect(found(text, secretOf.note)).toContain(6);
  });

  it('shows an employee only what is their own', async () => {
    const text = await everythingSeenBy(demo.salma);
    for (const [name, secret] of Object.entries(secretOf)) expect(found(text, secret), name).toEqual([12]);
  });

  it('shows someone without a team no more when their role says manager', async () => {
    const text = await everythingSeenBy(demo.as('manager', 22));
    for (const [name, secret] of Object.entries(secretOf))
      expect(
        found(text, secret).filter((code) => code !== 22),
        name,
      ).toEqual([]);
  });

  it('shows the company next door nothing at all, not even a name', async () => {
    const { scope } = (await findSession(await startDemo('next door')))!;
    const text = await everythingSeenBy(scope);
    expect(text).toContain(scope.employeeId);
    for (const [name, secret] of Object.entries(secretOf)) expect(found(text, secret), name).toEqual([]);
    expect([...codes.keys()].filter((id) => text.includes(id))).toEqual([]);
  });
});

describe('what the HR of another company can change here', () => {
  it('is nothing, even with the right ids in hand', async () => {
    const { scope } = (await findSession(await startDemo('stranger')))!;
    const id = demo.idOf(6);
    const [request] = await listWaiting(demo.karim);
    const [holiday] = (await getCompanySettings(demo.mona)).holidays;
    const [salary] = await demo.db.select().from(t.salaries).where(eq(t.salaries.employeeId, id));
    const { person } = await getPersonForm(demo.mona, id);
    const details = {
      ...person!.known,
      newDepartment: null,
      departmentId: null,
      managerId: null,
      nationalId: null,
    } as PersonDetails;

    const state = async () => {
      const tables = [
        t.employees,
        t.employeePrivate,
        t.salaries,
        t.payItems,
        t.leaveRequests,
        t.leaveDays,
        t.leaveAdjustments,
        t.holidays,
        t.fileReceipts,
        t.accounts,
        t.invites,
        t.history,
      ];
      const rows = [];
      for (const table of tables)
        rows.push(
          await demo.db
            .select()
            .from(table)
            .where(eq(table.companyId, demo.companyId))
            .orderBy(sql`1, 2, 3`),
        );
      return JSON.stringify(rows);
    };
    const before = await state();

    const attempts: [string, () => Promise<unknown>][] = [
      ['editPerson', () => editPerson(scope, id, details)],
      [
        'changePay',
        () =>
          changePay(scope, id, { from: '2027-01-01', basic: egp(20_000), allowances: 0, reason: 'raise' }),
      ],
      ['undoPayChange', () => undoPayChange(scope, [salary!.id])],
      ['confirmPerson', () => confirmPerson(scope, id)],
      ['renewContract', () => renewContract(scope, id, null)],
      ['putBack', () => putBack(scope, id, { contractEnd: '2027-06-01' })],
      ['setFileItem', () => setFileItem(scope, id, 'contract', true)],
      ['setLastDay', () => setLastDay(scope, id, '2026-12-31')],
      ['setPayItems', () => setPayItems(scope, id, '2026-12', { bonus: 100 })],
      [
        'askForLeave',
        () => askForLeave(scope, { employeeId: id, kind: 'sick', start: '2027-02-01', end: '2027-02-01' }),
      ],
      ['answerLeave', () => answerLeave(scope, request!.id, 'approved')],
      ['reopenLeave', () => reopenLeave(scope, request!.id)],
      ['cancelLeave', () => cancelLeave(scope, request!.id)],
      [
        'adjustBalance',
        () =>
          adjustBalance(scope, { employeeId: id, year: 2027, days: 5, kind: 'manual', reason: 'Because' }),
      ],
      ['confirmHoliday', () => confirmHoliday(scope, [holiday!.id])],
      ['removeHoliday', () => removeHoliday(scope, [holiday!.id])],
      ['invite', () => invite(scope, id, 'admin')],
      ['setRole', () => setRole(scope, id, 'admin')],
    ];
    for (const [name, attempt] of attempts)
      await expect(attempt(), name).rejects.toMatchObject({ name: 'Refusal', code: 'notFound' });
    expect(await state()).toBe(before);
  });
});

describe('what a manager can change', () => {
  it('is the answer to a request of the team, and nothing about the person', async () => {
    const youssef = demo.idOf(6);
    const no = { name: 'Refusal', code: 'notAllowed' };
    await expect(
      changePay(demo.karim, youssef, {
        from: '2027-01-01',
        basic: egp(20_000),
        allowances: 0,
        reason: 'raise',
      }),
    ).rejects.toMatchObject(no);
    await expect(setPayItems(demo.karim, youssef, '2026-12', { bonus: 100 })).rejects.toMatchObject(no);
    await expect(setLastDay(demo.karim, youssef, '2026-12-31')).rejects.toMatchObject(no);
    await expect(confirmPerson(demo.karim, demo.idOf(10))).rejects.toMatchObject(no);
    await expect(setFileItem(demo.karim, youssef, 'contract', false)).rejects.toMatchObject(no);
    // Salma works in the other branch, so her request does not even exist for Karim.
    const hers = (await listWaiting(demo.mona)).find((row) => row.person.id === demo.salma.employeeId)!;
    await expect(answerLeave(demo.karim, hers.id, 'approved')).rejects.toMatchObject({
      name: 'Refusal',
      code: 'notFound',
    });
  });
});
