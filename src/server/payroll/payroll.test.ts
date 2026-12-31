import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { rulesFrom } from '@/domain/law/rules';
import { egp, sum } from '@/domain/money';
import { totalChange } from '@/domain/payroll/change';
import { calculatePayslip } from '@/domain/payroll/payslip';
import { openDemo, type Demo } from '../../../tests/demo';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';
import { env } from '../env';
import { findSession, signUp } from '../auth/accounts';
import { askForLeave, cancelLeave } from '../leave/commands';
import { addPerson, changePay, editPerson, setLastDay } from '../people/commands';
import { getPerson } from '../people/queries';
import { approvePayroll, setPayItems } from './commands';
import { getPayrollRun, getPayslip, listMyPayslips, listPayrollMonths } from './queries';

/* Today is 30 December 2026: November is approved, December is open, January is a preview. */
let demo: Demo;
let mona: Scope & { employeeId: string };
let karim: Scope & { employeeId: string };
let salma: Scope & { employeeId: string };

beforeAll(async () => {
  demo = await openDemo();
  ({ mona, karim, salma } = demo);
});

const refused = (code: string) => ({ name: 'Refusal', code });

describe('the months', () => {
  it('lists what is locked, open and ahead, newest first', async () => {
    const { months } = await listPayrollMonths(mona);
    expect(months.slice(0, 3).map(({ month, status }) => [month, status])).toEqual([
      ['2027-01', 'preview'],
      ['2026-12', 'open'],
      ['2026-11', 'approved'],
    ]);
  });

  it('is for HR only', async () => {
    await expect(listPayrollMonths(karim)).rejects.toMatchObject(refused('notAllowed'));
    await expect(getPayrollRun(salma, '2026-12')).rejects.toMatchObject(refused('notAllowed'));
    await expect(approvePayroll(karim, '2026-12')).rejects.toMatchObject(refused('notAllowed'));
  });
});

describe('a run', () => {
  it('explains every difference from last month, to the piaster', async () => {
    for (const month of ['2026-04', '2026-06', '2026-12', '2027-01'] as const) {
      const run = await getPayrollRun(mona, month);
      expect(sum(run.reasons.map((reason) => reason.amount)), month).toBe(run.totals.net - run.before!.net);
      for (const { person, change } of run.rows) {
        // Steps of a piaster or two are rounding, and are left out of the list.
        if (change)
          expect(Math.abs(change.amount - totalChange(change.steps)), person.nameEn).toBeLessThanOrEqual(4);
      }
    }
  });

  it('names the people that a new minimum wage leaves behind', async () => {
    const run = await getPayrollRun(mona, '2027-01');
    expect(run.belowMinimum.map((row) => row.person.nameEn).sort()).toEqual([
      'Habiba Ashraf',
      'Omar Khattab',
      'Youssef Magdy',
    ]);
    expect(run.ruleChanges.map((change) => change.id)).toEqual([
      'insuranceRate',
      'insuranceCeiling',
      'minimumWage',
    ]);
    expect((await getPayrollRun(mona, '2026-12')).belowMinimum).toEqual([]);
  });

  it('takes a bonus and overtime for an open month, and removes them with a zero', async () => {
    const bonusOf = async () =>
      (await getPayrollRun(mona, '2026-12')).rows.find((row) => row.person.id === salma.employeeId)?.extras
        .bonus;
    await setPayItems(mona, salma.employeeId, '2026-12', { bonus: egp(750), overtimeDay: 3 });
    expect(await bonusOf()).toBe(egp(750));
    await setPayItems(mona, salma.employeeId, '2026-12', { bonus: 0, overtimeDay: 0 });
    expect(await bonusOf()).toBe(0);
    await expect(setPayItems(mona, salma.employeeId, '2026-12', { bonus: -1 })).rejects.toMatchObject(
      refused('invalid'),
    );
    await expect(
      setPayItems(mona, salma.employeeId, '2026-12', { bonus: 100, overtimeDay: 900 }),
    ).rejects.toMatchObject(refused('invalid'));
    await expect(setPayItems(mona, salma.employeeId, '2026-11', { bonus: 5 })).rejects.toMatchObject(
      refused('monthLocked'),
    );
  });
});

describe('a payslip', () => {
  it('is open to its owner once it is approved, and to nobody else but HR', async () => {
    const own = await getPayslip(salma, salma.employeeId, '2026-11');
    expect(own.slip.net).toBeGreaterThan(0);
    expect(own.months.at(-1)).toBe('2026-11');
    await expect(getPayslip(salma, salma.employeeId, '2026-12')).rejects.toMatchObject(refused('notFound')); // Still a draft.
    await expect(getPayslip(salma, demo.idOf(13), '2026-11')).rejects.toMatchObject(refused('notAllowed'));
    // Not even the direct manager. Pay is between the person and HR.
    await expect(getPayslip(karim, demo.idOf(6), '2026-11')).rejects.toMatchObject(refused('notAllowed'));
    expect((await getPayslip(mona, demo.idOf(6), '2027-01')).status).toBe('preview');
  });

  it('adds the year up from its months', async () => {
    const months = await listMyPayslips(karim);
    const last = await getPayslip(karim, karim.employeeId, '2026-11');
    expect(last.year.months).toBe(11);
    expect(last.year.net).toBe(
      months.filter((row) => row.month.startsWith('2026')).reduce((all, row) => all + row.net, 0),
    );
    // What the page shows from top to bottom has to add up as well.
    const { gross, insurance, tax, martyrs, advance, net } = last.year;
    expect(gross - insurance - tax - martyrs - advance).toBe(net);
    expect(martyrs).toBeGreaterThan(0);
  });

  it('counts no unpaid day after the last day at work', async () => {
    const farida = demo.idOf(25);
    const net = async () => (await getPayslip(mona, farida, '2026-12')).slip.net;
    await setLastDay(mona, farida, '2026-12-28');
    const before = await net();
    const { id } = await askForLeave(mona, {
      employeeId: farida,
      kind: 'unpaid',
      start: '2026-12-27',
      end: '2026-12-28',
    });
    const withTwo = await net();
    expect(withTwo).toBeLessThan(before);
    // The leave was agreed first, and then the person left a day earlier.
    await setLastDay(mona, farida, '2026-12-27');
    const { slip, extras } = await getPayslip(mona, farida, '2026-12');
    expect(slip.lines.find((line) => line.id === 'unpaid')?.working.lines).toContainEqual(
      expect.objectContaining({ quantity: { kind: 'days', days: 1 } }),
    );
    expect(extras?.unpaidDays).toBe(1);
    await cancelLeave(mona, id);
    await setLastDay(mona, farida, null);
  });
});

describe('approving', () => {
  it('waits for the 20th and goes month by month', async () => {
    env.RUKN_TODAY = '2026-12-12';
    await expect(approvePayroll(mona, '2026-12')).rejects.toMatchObject(refused('monthNotReady'));
    env.RUKN_TODAY = '2026-12-30';
    await expect(approvePayroll(mona, '2027-01')).rejects.toMatchObject(refused('earlierMonthOpen'));
    await expect(approvePayroll(mona, '2026-11')).rejects.toMatchObject(refused('monthLocked'));
  });

  it('writes down exactly what was on the screen', async () => {
    const draft = await getPayrollRun(mona, '2026-12');
    expect(await approvePayroll(mona, '2026-12')).toEqual({ people: 28 });
    const locked = await getPayrollRun(mona, '2026-12');
    expect(locked).toMatchObject({
      status: 'approved',
      totals: draft.totals,
      approval: { by: { nameEn: 'Mona Hafez' } },
    });
    expect(locked.rows).toEqual(draft.rows);
    expect((await listPayrollMonths(mona)).schedule.open).toBe('2027-01');
    await expect(approvePayroll(mona, '2026-12')).rejects.toMatchObject(refused('monthLocked'));
  });

  it('never changes a locked month, even when the facts behind it change', async () => {
    const before = await getPayslip(mona, demo.idOf(6), '2026-12');
    await expect(
      changePay(mona, demo.idOf(6), {
        from: '2026-12-01',
        basic: egp(9_000),
        allowances: 0,
        reason: 'raise',
      }),
    ).rejects.toMatchObject(refused('monthLocked'));
    const profile = await getPerson(mona, demo.idOf(6));
    if (!profile.details || profile.details === 'missing') throw new Error('No details.');
    await editPerson(mona, demo.idOf(6), {
      ...profile.person,
      ...profile.details,
      departmentId: profile.person.department?.id ?? null,
      newDepartment: null,
      managerId: profile.manager?.id ?? null,
      hireDate: '2026-12-20',
      hasDisability: true,
    });
    expect((await getPayslip(mona, demo.idOf(6), '2026-12')).slip).toEqual(before.slip);
  });

  it('does not let someone who was forgotten into a month that is closed', async () => {
    const { id } = await addPerson(
      mona,
      {
        nameEn: 'Late Entry',
        nameAr: '',
        jobEn: 'Barista',
        jobAr: '',
        departmentId: null,
        newDepartment: null,
        managerId: null,
        hireDate: '2026-12-01',
        contractEnd: null,
        nationalId: null,
        birthDate: '2001-05-17',
        gender: 'female',
        governorate: null,
        phone: null,
        priorServiceMonths: 0,
        hasDisability: false,
        hazardousWork: false,
      },
      0,
      { basic: egp(9_000), allowances: 0 },
    );
    const paid = async (month: '2026-12' | '2027-01') =>
      (await getPayrollRun(mona, month)).rows.map((row) => row.person.id);
    expect(await paid('2026-12')).not.toContain(id);
    expect(await paid('2026-12')).toHaveLength(28);
    expect(await paid('2027-01')).toContain(id);
  });

  it('closes a month in which nobody was paid, because the next one waits for it', async () => {
    const token = await signUp(
      {
        company: 'Nile Books',
        name: 'Aida Zaki',
        job: 'Owner',
        email: 'empty@example.com',
        password: 'a long password',
      },
      'empty',
    );
    const { scope } = (await findSession(token))!;
    expect(await approvePayroll(scope, '2026-12')).toEqual({ people: 0 });
    const { schedule, months } = await listPayrollMonths(scope);
    expect(schedule.open).toBe('2027-01');
    expect(months.find((one) => one.month === '2026-12')).toMatchObject({
      status: 'approved',
      totals: { people: 0, net: 0 },
    });
  });

  it('can still explain every locked payslip: the same input and rules give the same amounts', async () => {
    const rows = await demo.db
      .select({ slip: t.payslips, rulesFrom: t.payrolls.rulesFrom })
      .from(t.payslips)
      .innerJoin(t.payrolls, eq(t.payrolls.month, t.payslips.month));
    expect(rows.length).toBeGreaterThan(300);
    for (const { slip, rulesFrom: from } of rows) {
      const { lines: _lines, ...again } = calculatePayslip(slip.input, rulesFrom(from));
      const { companyId: _c, employeeId: _e, month: _m, input: _i, ...stored } = slip;
      expect(again).toEqual(stored);
    }
  });
});
