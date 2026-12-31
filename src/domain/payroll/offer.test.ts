import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { IsoDate, YearMonth } from '../date';
import { employeeRate, rulesFor } from '../law/rules';
import { BASIS, egp, percentOf, sum } from '../money';
import type { Working } from '../working';
import { ruleEffect } from './change';
import { addToYear, emptyTotals, freshYear, totalsOf, type Salary } from './month';
import { ordinaryMonth } from './offer';
import { calculatePayslip, type PayInput, type PayLine } from './payslip';
import { noExtras, PayrollBook, type LockedPay, type PayPerson } from './run';

const january = rulesFor('2027-01');

/** Any pay the law allows, in any kind of month. */
const legalMonth: fc.Arbitrary<PayInput> = fc.record({
  basic: fc.integer({ min: egp(8_500), max: egp(200_000) }),
  allowances: fc.integer({ min: 0, max: egp(50_000) }),
  insuranceWage: fc.constant(null),
  employedDays: fc.integer({ min: 1, max: 30 }),
  unpaidDays: fc.integer({ min: 0, max: 30 }),
  overtime: fc.record({
    dayHours: fc.integer({ min: 0, max: 48 }),
    nightHours: fc.integer({ min: 0, max: 48 }),
  }),
  bonus: fc.integer({ min: 0, max: egp(100_000) }),
  advance: fc.integer({ min: 0, max: egp(20_000) }),
  hasDisability: fc.boolean(),
  // Nobody has paid tax before the first day of the year.
  yearToDate: fc.oneof(
    fc.constant(freshYear),
    fc.record({
      taxable: fc.integer({ min: 0, max: egp(2_000_000) }),
      days: fc.integer({ min: 1, max: 330 }),
      tax: fc.integer({ min: 0, max: egp(400_000) }),
    }),
  ),
});

describe('an ordinary month', () => {
  it('is what someone takes home, before anything is saved', () => {
    // The same example as in payroll.test.ts, worked out there by hand.
    const pay = { basic: egp(9_000), allowances: egp(1_200) };
    expect(ordinaryMonth(pay, '2027-01').net).toBe(egp(8_404));
    expect(ordinaryMonth(pay, '2026-12').net).toBe(egp(8_444.8));
  });

  it('asks less tax from someone with a disability, and nothing else', () => {
    const pay = { basic: egp(12_000), allowances: 0 };
    const [ordinary, larger] = [ordinaryMonth(pay, '2027-01'), ordinaryMonth(pay, '2027-01', true)];
    expect(larger.tax).toBeLessThan(ordinary.tax);
    expect(larger.net - ordinary.net).toBe(ordinary.tax - larger.tax);
  });

  it('uses the wage at the insurance office when there is one', () => {
    const slip = ordinaryMonth({ basic: egp(15_000), allowances: 0, insuranceWage: egp(8_000) }, '2027-01');
    expect(slip.insurance).toBe(egp(920));
  });

  it('never leaves someone with less after a raise', async () => {
    // Above 600,000 a year a cheap tax band goes away at once, so the promise holds below that.
    const monthly = fc.integer({ min: egp(8_500), max: egp(45_000) });
    await fc.assert(
      fc.property(monthly, monthly, (a, b) => {
        const net = (basic: number) => ordinaryMonth({ basic, allowances: 0 }, '2027-01').net;
        expect(net(Math.min(a, b))).toBeLessThanOrEqual(net(Math.max(a, b)));
      }),
    );
  });
});

describe('every payslip', () => {
  it('takes only what its deductions say: net is gross less insurance, tax, the fund and the advance', async () => {
    await fc.assert(
      fc.property(legalMonth, (input) => {
        const slip = calculatePayslip(input, january);
        expect(slip.net).toBe(slip.gross - slip.insurance - slip.tax - slip.martyrs - slip.advance);
        expect(slip.employerCost).toBe(slip.gross + slip.employerInsurance);
        const group = (name: PayLine['group']) =>
          sum(slip.lines.filter((line) => line.group === name).map((line) => line.amount));
        expect(group('earning')).toBe(slip.gross);
        expect(-group('deduction')).toBe(slip.gross - slip.net);
        expect(group('employer')).toBe(slip.employerInsurance);
        for (const part of [slip.insurance, slip.tax, slip.martyrs, slip.advance])
          expect(part).toBeGreaterThanOrEqual(0);
        expect(slip.advance).toBeLessThanOrEqual(percentOf(slip.gross, 1000));
      }),
    );
  });

  /**
   * Works a line out again from nothing but the note, the way a reader with a calculator would: times the
   * rates and shares, plus the amounts. The note shows rounded amounts, so a reader can be a little off.
   */
  const again = ({ lines }: Working): number => {
    let total = 0;
    for (const { quantity } of lines) {
      if (quantity?.kind === 'money') total += quantity.amount;
      else if (quantity?.kind === 'rate') total *= quantity.rate / BASIS;
      else if (quantity?.kind === 'share') total *= quantity.top / quantity.bottom;
      else if (quantity?.kind === 'days') total *= quantity.days;
      else if (quantity?.kind === 'hours') total *= quantity.hours;
    }
    return total;
  };

  it('can be checked with a calculator: the working of each line gives its amount', async () => {
    await fc.assert(
      fc.property(legalMonth, (input) => {
        for (const { id, amount, working } of calculatePayslip(input, january).lines) {
          // These two are not one sum from top to bottom. The next test and the advance rule cover them.
          if (id === 'tax' || id === 'advance') continue;
          // An hour or a day is shown to the piaster, and then stands for up to 48 hours or 30 days.
          const slack = id === 'unpaid' || id.startsWith('overtime') ? 48 : 1;
          const covered = working.lines.find((line) => line.label.key === 'insurance.covered');
          if (covered) {
            expect(covered.quantity).toEqual({ kind: 'money', amount: Math.abs(amount) });
            const share = again({ ...working, lines: working.lines.filter((line) => line !== covered) });
            expect(share).toBeGreaterThan(Math.abs(amount));
            continue;
          }
          expect(Math.abs(again(working) - Math.abs(amount)), id).toBeLessThanOrEqual(slack);
        }
      }),
    );
  });

  it('shows tax slices that add up to the tax of the year, and to the tax of the month', async () => {
    await fc.assert(
      fc.property(legalMonth, (input) => {
        const slip = calculatePayslip(input, january);
        const { lines } = slip.lines.find((line) => line.id === 'tax')!.working;
        const amountOf = (key: string) => {
          const quantity = lines.find((line) => line.label.key === key)?.quantity;
          return quantity?.kind === 'money' ? quantity.amount : 0;
        };
        const slices = sum(
          lines.flatMap(({ label, quantity }) =>
            /^tax\.(firstSlice|slice)$/.test(label.key) && quantity?.kind === 'money'
              ? [quantity.amount]
              : [],
          ),
        );
        const share = lines.find((line) => line.label.key === 'tax.shareOfYear')!;
        expect(share.note?.values?.tax).toEqual({ money: slices });
        const days = share.quantity?.kind === 'share' ? share.quantity : { top: 0, bottom: 1 };
        const due = (slices * days.top) / days.bottom + amountOf('tax.alreadyPaid');
        expect(Math.abs(Math.max(0, due) - slip.tax)).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('pays something for every whole month at a legal wage', async () => {
    await fc.assert(
      fc.property(legalMonth, (input) => {
        const slip = calculatePayslip(
          { ...input, employedDays: 30, unpaidDays: 0, yearToDate: freshYear },
          january,
        );
        expect(slip.net).toBeGreaterThan(slip.gross / 2);
      }),
    );
  });
});

describe('a very short month', () => {
  const month = (more: Partial<PayInput>): PayInput => ({
    basic: egp(9_000), allowances: egp(1_200), insuranceWage: null, employedDays: 30, unpaidDays: 0,
    overtime: { dayHours: 0, nightHours: 0 }, bonus: 0, advance: 0, hasDisability: false, yearToDate: freshYear, ...more,
  }); // prettier-ignore

  it('never asks someone for money on their first day of work', () => {
    expect(calculatePayslip(month({ employedDays: 1 }), january).net).toBeGreaterThanOrEqual(0);
  });

  it('never asks someone for money after a whole month without pay', () => {
    expect(calculatePayslip(month({ unpaidDays: 30 }), january).net).toBeGreaterThanOrEqual(0);
  });

  it('says what the pay did not cover', () => {
    const slip = calculatePayslip(month({ unpaidDays: 30, advance: egp(500) }), january);
    expect(slip).toMatchObject({ gross: 0, insurance: 0, tax: 0, advance: 0, net: 0 });
    // The company still pays its own share.
    expect(slip.employerInsurance).toBeGreaterThan(0);
    const { lines } = slip.lines.find((line) => line.id === 'insurance')!.working;
    expect(lines.at(-1)).toMatchObject({
      label: { key: 'insurance.covered' },
      quantity: { amount: 0 },
      note: { values: { due: { money: egp(1_173) }, rest: { money: egp(1_173) } } },
    });
  });

  it('never ends below zero, whatever happens in a month', async () => {
    await fc.assert(
      fc.property(legalMonth, legalMonth, (before, input) => {
        const first = calculatePayslip({ ...before, yearToDate: freshYear }, january);
        const yearToDate = addToYear(freshYear, { ...first, days: before.employedDays });
        expect(first.net).toBeGreaterThanOrEqual(0);
        expect(calculatePayslip({ ...input, yearToDate }, january).net).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 1000 },
    );
  });

  it('takes a whole February without pay as a whole month', () => {
    const away = (unpaidDays: number, more: Partial<PayPerson> = {}) =>
      new PayrollBook(
        {
          employeeId: 'a',
          hireDate: '2026-01-01',
          endDate: null,
          hasDisability: false,
          salaries: [{ from: '2026-01-01', basic: egp(10_000), allowances: 0, insuranceWage: null }],
          extras: { '2027-02': { unpaidDays } },
          ...more,
        },
        new Map(),
        '2027-01',
      ).pay('2027-02')!.slip.gross;
    expect(away(28)).toBe(0);
    expect(away(14, { hireDate: '2027-02-15' })).toBe(0);
    expect(away(27)).toBe(egp(1_000));
  });

  it('is an ordinary payslip from the second day on', () => {
    expect(calculatePayslip(month({ employedDays: 2 }), january).net).toBeGreaterThan(0);
  });
});

describe('a new rule', () => {
  it('costs the employee and the company what the rates say, for a wage between the limits', () => {
    const december = rulesFor('2026-12');
    const pay: PayInput = {
      basic: egp(10_000), allowances: 0, insuranceWage: null, employedDays: 30, unpaidDays: 0,
      overtime: { dayHours: 0, nightHours: 0 }, bonus: 0, advance: 0, hasDisability: false, yearToDate: freshYear,
    }; // prettier-ignore
    expect(employeeRate(january) - employeeRate(december)).toBe(50);
    // 50 pounds more insurance, less the 20% tax that is no longer due on it.
    expect(ruleEffect(pay, december, january)).toEqual({ net: egp(-40), company: egp(50) });
    expect(ruleEffect(pay, january, january)).toEqual({ net: 0, company: 0 });
  });
});

describe('totals', () => {
  it('start at nothing, and add up people and every amount', () => {
    expect(totalsOf([])).toEqual(emptyTotals);
    const slip = ordinaryMonth({ basic: egp(10_000), allowances: 0 }, '2027-01');
    const totals = totalsOf([slip, slip, slip]);
    expect(totals).toMatchObject({
      people: 3,
      gross: slip.gross * 3,
      net: slip.net * 3,
      employerCost: slip.employerCost * 3,
    });
    // Nobody can add to the empty totals by accident.
    expect(emptyTotals.people).toBe(0);
  });
});

describe('a person and their months', () => {
  const salary = (from: IsoDate, basic: number): Salary => ({
    from,
    basic: egp(basic),
    allowances: 0,
    insuranceWage: null,
  });
  const person = (more: Partial<PayPerson> = {}): PayPerson => ({
    employeeId: 'a',
    hireDate: '2020-01-01',
    endDate: null,
    hasDisability: false,
    salaries: [salary('2020-01-01', 12_000)],
    extras: {},
    ...more,
  });
  const book = (facts: PayPerson, locked = new Map<YearMonth, LockedPay>(), first: YearMonth = '2026-10') =>
    new PayrollBook(facts, locked, first);

  it('pays nobody before the first day or after the last', () => {
    const short = book(person({ hireDate: '2026-11-16', endDate: '2027-01-10' }));
    expect(short.pay('2026-10')).toBeNull();
    expect(short.pay('2026-11')?.input.employedDays).toBe(15);
    expect(short.pay('2026-12')?.input.employedDays).toBe(30);
    expect(short.pay('2027-01')?.input.employedDays).toBe(10);
    expect(short.pay('2027-02')).toBeNull();
  });

  it('pays nothing to someone whose pay is not known yet', () => {
    expect(book(person({ salaries: [] })).pay('2026-12')).toBeNull();
  });

  it('adds up tax through the year, and starts again in January', () => {
    const months = book(person());
    const [november, december, first] = (['2026-11', '2026-12', '2027-01'] as const).map((month) =>
      months.pay(month)!,
    );
    expect(november!.input.yearToDate).toMatchObject({ days: 30 });
    expect(december!.input.yearToDate).toMatchObject({
      days: 60,
      tax: months.pay('2026-10')!.slip.tax + november!.slip.tax,
    });
    expect(first!.input.yearToDate).toEqual(freshYear);
  });

  it('puts a bonus in its own month only', () => {
    const months = book(person({ extras: { '2026-11': { bonus: egp(700) } } }));
    expect(months.pay('2026-11')!.input).toMatchObject({ bonus: egp(700), unpaidDays: noExtras.unpaidDays });
    expect(months.pay('2026-12')!.input.bonus).toBe(0);
    expect(months.withChange('2026-12')!.change!.steps.map((step) => step.reason)).toContain('bonus');
  });

  it('never works out an approved month again', () => {
    const { input, slip } = book(person()).pay('2026-10')!;
    const { lines: _lines, ...amounts } = slip;
    const locked = new Map([['2026-10' as const, { rulesFrom: '2026-01' as const, input, amounts }]]);
    // The raise is dated back into the approved month. It counts from the next one.
    const raised = book(
      person({ salaries: [salary('2020-01-01', 12_000), salary('2026-10-01', 15_000)] }),
      locked,
    );
    expect(raised.pay('2026-10')).toMatchObject({ locked: true, slip: { net: slip.net } });
    expect(raised.pay('2026-11')).toMatchObject({ locked: false, input: { basic: egp(15_000) } });
    expect(raised.withChange('2026-11')!.change!.amount).toBe(raised.pay('2026-11')!.slip.net - slip.net);
  });

  it('adds nobody to a month that is approved', () => {
    // October is approved and November is open. This person was written down only now.
    const late = new PayrollBook(person(), new Map(), '2026-10', '2026-11');
    expect(late.pay('2026-10')).toBeNull();
    expect(late.pay('2026-11')?.input.yearToDate).toEqual(freshYear);
  });

  it('remembers the tax of the year over a month without pay', () => {
    const { input, slip } = book(person()).pay('2026-10')!;
    const { lines: _lines, ...amounts } = slip;
    const locked = new Map([['2026-10' as const, { rulesFrom: '2026-01' as const, input, amounts }]]);
    // November is approved too, and this person was not paid in it.
    const back = new PayrollBook(person(), locked, '2026-10', '2026-12');
    expect(back.pay('2026-11')).toBeNull();
    expect(back.pay('2026-12')?.input.yearToDate).toMatchObject({ days: 30, tax: slip.tax });
  });

  it('has nothing to compare the first month with', () => {
    expect(book(person()).withChange('2026-10')!.change).toBeNull();
    expect(book(person({ hireDate: '2026-12-01' })).withChange('2026-12')!.change).toBeNull();
  });
});
