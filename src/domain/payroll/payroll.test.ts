import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { employeeRate, employerRate, rulesFor, type PayrollRules } from '../law/rules';
import { egp } from '../money';
import { explainChange, explainRun, roundingOf, totalChange, visibleChange, type PayCase } from './change';
import { addToYear, employedDays, freshYear, salaryOn } from './month';
import { calculatePayslip, type PayInput } from './payslip';
import { yearlyTax } from './tax';

const december = rulesFor('2026-12');
const january = rulesFor('2027-01');

const pay = (basic: number, more: Partial<PayInput> = {}): PayInput => ({
  basic: egp(basic),
  allowances: 0,
  insuranceWage: null,
  employedDays: 30,
  unpaidDays: 0,
  overtime: { dayHours: 0, nightHours: 0 },
  bonus: 0,
  advance: 0,
  hasDisability: false,
  yearToDate: freshYear,
  ...more,
});

const lineOf = (input: PayInput, rules: PayrollRules, id: string) =>
  calculatePayslip(input, rules).lines.find((line) => line.id === id);

describe('social insurance', () => {
  // Published examples for both years, see docs/law.md.
  it.each([
    ['2026', december, 10_000, 1_100, 1_875],
    ['2026 at the ceiling', december, 50_000, 1_837, 3_131.25],
    ['2026 at the floor', december, 1_000, 297, 506.25],
    ['2027', january, 10_000, 1_150, 1_925],
    ['2027 at the ceiling', january, 50_000, 2_219.5, 3_715.25],
    ['2027 at the floor', january, 1_000, 368, 616],
  ])('%s', (_, rules, wage, employee, employer) => {
    const slip = calculatePayslip(pay(wage), rules);
    expect(slip.insurance).toBe(egp(employee));
    expect(slip.employerInsurance).toBe(egp(employer));
  });

  it('adds up to the official totals', () => {
    expect([employeeRate(december), employerRate(december)]).toEqual([1100, 1875]);
    expect([employeeRate(january), employerRate(january)]).toEqual([1150, 1925]);
  });

  it('uses the wage registered with the insurance office when there is one', () => {
    expect(calculatePayslip(pay(15_000, { insuranceWage: egp(8_000) }), january).insurance).toBe(egp(920));
  });
});

describe('yearly tax', () => {
  it('matches a published worked example', () => {
    expect(yearlyTax(egp(300_000), january.tax).tax).toBe(egp(52_250));
  });

  it('is zero for no income', () => {
    expect(yearlyTax(0, january.tax).tax).toBe(0);
    expect(yearlyTax(-500, january.tax).tax).toBe(0);
    expect(yearlyTax(egp(40_000), january.tax).tax).toBe(0);
  });

  // Worked out by hand from the table in Law 7 of 2024.
  it.each([
    [600_000, 1_500 + 2_250 + 26_000 + 45_000 + 50_000],
    [650_000, 5_500 + 2_250 + 26_000 + 45_000 + 62_500],
    [750_000, 10_500 + 26_000 + 45_000 + 87_500],
    [850_000, 40_000 + 45_000 + 112_500],
    [1_000_000, 90_000 + 150_000],
    [1_300_000, 300_000 + 27_500],
  ])('takes the cheap bands away above %d', (income, tax) => {
    expect(yearlyTax(egp(income), january.tax).tax).toBe(egp(tax));
  });

  it('never falls when income rises', async () => {
    const income = fc.integer({ min: 0, max: egp(3_000_000) });
    await fc.assert(
      fc.property(income, income, (a, b) => {
        const [low, high] = a < b ? [a, b] : [b, a];
        expect(yearlyTax(low, january.tax).tax).toBeLessThanOrEqual(yearlyTax(high, january.tax).tax);
      }),
    );
  });

  it('covers the whole income with slices that touch', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: egp(3_000_000) }), (income) => {
        const { slices } = yearlyTax(income, january.tax);
        expect(slices[0]?.from).toBe(0);
        expect(slices.at(-1)?.to).toBe(income);
        slices.slice(1).forEach((slice, i) => expect(slice.from).toBe(slices[i]?.to));
      }),
    );
  });
});

describe('salary tax through the year', () => {
  const runYear = (months: Partial<PayInput>[], rules = january) => {
    let yearToDate = freshYear;
    return months.map((month) => {
      const input = pay(20_000, { ...month, yearToDate });
      const slip = calculatePayslip(input, rules);
      yearToDate = addToYear(yearToDate, { taxable: slip.taxable, tax: slip.tax, days: input.employedDays });
      return slip;
    });
  };

  it('stays level when the pay is level', () => {
    const taxes = runYear(Array.from({ length: 12 }, () => ({}))).map((slip) => slip.tax);
    expect(Math.max(...taxes) - Math.min(...taxes)).toBeLessThanOrEqual(1);
  });

  it('ends the year at exactly the yearly tax, whatever happened on the way', async () => {
    const monthly = fc.record({
      bonus: fc.integer({ min: 0, max: egp(40_000) }),
      basic: fc.integer({ min: egp(8_500), max: egp(90_000) }),
    });
    await fc.assert(
      fc.property(fc.array(monthly, { minLength: 12, maxLength: 12 }), (months) => {
        const slips = runYear(months);
        const taxable = slips.reduce((total, slip) => total + slip.taxable, 0);
        const due = yearlyTax(taxable - january.tax.exemption, january.tax).tax;
        const paid = slips.reduce((total, slip) => total + slip.tax, 0);
        // A month never gives tax back, so a big fall in pay late in the year can leave it overpaid.
        expect(paid).toBeGreaterThanOrEqual(due - 1);
        if (slips.every((slip) => slip.tax > 0)) expect(Math.abs(paid - due)).toBeLessThanOrEqual(1);
      }),
      { numRuns: 60 },
    );
  });

  it('takes nothing, instead of paying back, in a month after an overpayment', () => {
    const slips = runYear([{ bonus: egp(30_000) }, { unpaidDays: 30 }, {}]);
    expect(slips[1]?.tax).toBe(0);
    // The lines above say that something was due, so the note has to say why nothing is taken.
    const notes = slips[1]?.lines.find((line) => line.id === 'tax')?.working.lines;
    expect(notes?.at(-1)?.label.key).toBe('tax.paidAhead');
  });

  it('gives people with a disability a larger exemption', () => {
    const tax = (hasDisability: boolean) => calculatePayslip(pay(12_000, { hasDisability }), january).tax;
    // 10,620 a month after insurance is 127,440 a year. Less 20,000: 107,440, so 11,238 a year in tax.
    // Less 30,000 instead: 97,440, so 9,238 a year.
    expect(tax(false)).toBe(egp(936.5));
    expect(tax(true)).toBe(egp(769.83));
  });
});

describe('payslip', () => {
  it('works out a full example', () => {
    const slip = calculatePayslip(pay(9_000, { allowances: egp(1_200) }), january);
    // 10,200 x 11.5% = 1,173. Taxable 9,027 x 12 - 20,000 = 88,324 a year.
    // Tax: 1,500 + 2,250 + 18,324 x 20% = 7,414.80 a year, 617.90 a month. Martyrs' fund: 5.10.
    expect(slip.gross).toBe(egp(10_200));
    expect(slip.insurance).toBe(egp(1_173));
    expect(slip.tax).toBe(egp(617.9));
    expect(slip.martyrs).toBe(egp(5.1));
    expect(slip.net).toBe(egp(8_404));
  });

  it('pays overtime at 135% by day and 170% by night', () => {
    // 12,000 a month is 50 an hour.
    const slip = calculatePayslip(pay(12_000, { overtime: { dayHours: 10, nightHours: 4 } }), january);
    expect(slip.lines.find((l) => l.id === 'overtimeDay')?.amount).toBe(egp(675));
    expect(slip.lines.find((l) => l.id === 'overtimeNight')?.amount).toBe(egp(340));
  });

  it('takes a thirtieth of the pay for each unpaid day', () => {
    const slip = calculatePayslip(pay(9_000, { unpaidDays: 3 }), january);
    expect(slip.gross).toBe(egp(8_100));
  });

  it('never takes back more than a tenth of the wage for an advance', () => {
    expect(calculatePayslip(pay(9_000, { advance: egp(5_000) }), january).advance).toBe(egp(900));
    expect(calculatePayslip(pay(9_000, { advance: egp(300) }), january).advance).toBe(egp(300));
  });

  it('says so when pay is over the insurance ceiling', () => {
    const line = lineOf(pay(30_000), january, 'insurance');
    expect(line?.working.lines[0]?.note?.key).toBe('insurance.overCeiling');
  });

  const anyInput: fc.Arbitrary<PayInput> = fc.record({
    basic: fc.integer({ min: 0, max: egp(200_000) }),
    allowances: fc.integer({ min: 0, max: egp(50_000) }),
    insuranceWage: fc.option(fc.integer({ min: 0, max: egp(100_000) })),
    employedDays: fc.integer({ min: 1, max: 30 }),
    unpaidDays: fc.integer({ min: 0, max: 31 }),
    overtime: fc.record({
      dayHours: fc.integer({ min: 0, max: 48 }),
      nightHours: fc.integer({ min: 0, max: 48 }),
    }),
    bonus: fc.integer({ min: 0, max: egp(100_000) }),
    advance: fc.integer({ min: 0, max: egp(20_000) }),
    hasDisability: fc.boolean(),
    yearToDate: fc.record({
      taxable: fc.integer({ min: 0, max: egp(2_000_000) }),
      days: fc.integer({ min: 0, max: 330 }),
      tax: fc.integer({ min: 0, max: egp(400_000) }),
    }),
  });

  it('always adds up: the lines are the net, to the piaster', async () => {
    await fc.assert(
      fc.property(anyInput, (input) => {
        const slip = calculatePayslip(input, january);
        const total = slip.lines.filter((l) => l.group !== 'employer').reduce((n, l) => n + l.amount, 0);
        expect(total).toBe(slip.net);
        for (const line of slip.lines) {
          expect(Number.isInteger(line.amount)).toBe(true);
          expect(line.working.total).toEqual({ kind: 'money', amount: Math.abs(line.amount) });
        }
      }),
    );
  });

  const anyCase: fc.Arbitrary<PayCase> = fc.record({
    input: anyInput,
    rules: fc.constantFrom(december, january),
  });

  it('explains every change completely: the steps add up to the difference', async () => {
    await fc.assert(
      fc.property(anyCase, anyCase, (before, after) => {
        const difference =
          calculatePayslip(after.input, after.rules).net - calculatePayslip(before.input, before.rules).net;
        expect(totalChange(explainChange(before, after))).toBe(difference);
      }),
    );
  });
});

describe('what changed for the whole company', () => {
  const step = (reason: 'pay' | 'bonus', amount: number) => ({ reason, amount });

  it('adds up the reasons of everyone, biggest first', () => {
    const rows = [
      {
        net: egp(9000),
        change: { amount: egp(500), steps: [step('pay', egp(700)), step('bonus', egp(-200))] },
      },
      { net: egp(8000), change: { amount: egp(100), steps: [step('pay', egp(100))] } },
      { net: egp(6000), change: null },
    ];
    expect(explainRun(rows, [egp(5000)])).toEqual([
      { reason: 'starts', people: 1, amount: egp(6000) },
      { reason: 'leaves', people: 1, amount: egp(-5000) },
      { reason: 'pay', people: 2, amount: egp(800) },
      { reason: 'bonus', people: 1, amount: egp(-200) },
    ]);
  });

  it('says so when the rest is only rounding, and puts it last', () => {
    const rows = [{ net: egp(9000), change: { amount: 701, steps: [step('bonus', 700)] } }];
    expect(roundingOf(rows[0]!.change)).toBe(1);
    expect(explainRun(rows, [])).toEqual([
      { reason: 'bonus', people: 1, amount: 700 },
      { reason: 'rounding', people: 1, amount: 1 },
    ]);
  });
});

describe('what changed on 1 January 2027', () => {
  const change = (basic: number) =>
    explainChange({ input: pay(basic), rules: december }, { input: pay(basic), rules: january });

  it('blames only the new rate for someone under the old ceiling', () => {
    const steps = change(10_000);
    expect(steps.map((step) => step.reason)).toEqual(['insuranceRate']);
    // 50.00 more insurance, less the 20% tax that is no longer due on it.
    expect(totalChange(steps)).toBe(-egp(40));
  });

  it('blames the ceiling and the rate for someone above it', () => {
    expect(change(40_000).map((step) => step.reason)).toEqual(['insuranceLimits', 'insuranceRate']);
  });

  it('names the larger exemption of a person with a disability', () => {
    const steps = explainChange(
      { input: pay(12_000), rules: january },
      { input: pay(12_000, { hasDisability: true }), rules: january },
    );
    expect(visibleChange(steps).map((step) => step.reason)).toEqual(['exemption']);
    expect(totalChange(steps)).toBeGreaterThan(0);
  });

  it('finds nothing to say when nothing changed', () => {
    const same = { input: pay(10_000), rules: january };
    expect(visibleChange(explainChange(same, same))).toEqual([]);
  });
});

describe('a month of work', () => {
  it('is 30 days, however long the month is', () => {
    expect(employedDays('2027-02', '2020-01-01', null)).toBe(30);
    expect(employedDays('2027-01', '2020-01-01', null)).toBe(30);
  });
  it('counts from the first day on the job to the last', () => {
    expect(employedDays('2027-01', '2027-01-18', null)).toBe(14);
    expect(employedDays('2027-01', '2020-01-01', '2027-01-10')).toBe(10);
    expect(employedDays('2027-01', '2027-02-01', null)).toBe(0);
  });
  it('finds the salary in force, in whatever order the records come', () => {
    const of = (from: string, basic: number) =>
      ({ from, basic: egp(basic), allowances: 0, insuranceWage: null }) as never;
    const salaries = [of('2027-01-01', 9_000), of('2025-01-01', 7_000), of('2026-01-01', 8_000)];
    expect(salaryOn(salaries, '2026-12-31')?.basic).toBe(egp(8_000));
    expect(salaryOn(salaries, '2027-01-01')?.basic).toBe(egp(9_000));
    expect(salaryOn(salaries, '2024-12-31')).toBeNull();
  });
});
