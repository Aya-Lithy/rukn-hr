import type { PayrollRules } from '../law/rules';
import type { SourceId } from '../law/sources';
import { sum, type Money } from '../money';
import { calculatePayslip, type PayInput } from './payslip';

/** One month's pay for one person, before it is worked out. */
export interface PayCase {
  input: PayInput;
  rules: PayrollRules;
}

export type ChangeReason =
  | 'pay'
  | 'exemption'
  | 'partMonth'
  | 'unpaid'
  | 'overtime'
  | 'bonus'
  | 'advance'
  | 'taxToDate'
  | 'insuranceLimits'
  | 'insuranceRate'
  | 'taxRules';

export interface ChangeStep {
  reason: ChangeReason;
  /** What this one reason adds to the net pay, or takes from it. */
  amount: Money;
  source?: SourceId;
}

/** Tax to date is rounded to a piaster each month, so equal months can differ by one or two. */
export const ROUNDING: Money = 2;

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * Explains why this month's net pay is not last month's.
 *
 * It walks from the old case to the new one, changes one thing at a time, and works out the full payslip
 * after each change. So each amount is the real effect on net pay, tax included, and the steps always add
 * up to the whole difference. There is nothing left over to call "other".
 */
export function explainChange(before: PayCase, after: PayCase): ChangeStep[] {
  const { input, rules } = after;
  const walk: { reason: ChangeReason; source?: SourceId; next: (from: PayCase) => PayCase }[] = [
    {
      reason: 'pay',
      next: (from) => ({
        ...from,
        input: {
          ...from.input,
          basic: input.basic,
          allowances: input.allowances,
          insuranceWage: input.insuranceWage,
        },
      }),
    },
    {
      reason: 'exemption',
      source: 'income-tax',
      next: (from) => ({ ...from, input: { ...from.input, hasDisability: input.hasDisability } }),
    },
    {
      reason: 'partMonth',
      next: (from) => ({ ...from, input: { ...from.input, employedDays: input.employedDays } }),
    },
    {
      reason: 'unpaid',
      next: (from) => ({ ...from, input: { ...from.input, unpaidDays: input.unpaidDays } }),
    },
    { reason: 'overtime', next: (from) => ({ ...from, input: { ...from.input, overtime: input.overtime } }) },
    { reason: 'bonus', next: (from) => ({ ...from, input: { ...from.input, bonus: input.bonus } }) },
    { reason: 'advance', next: (from) => ({ ...from, input: { ...from.input, advance: input.advance } }) },
    {
      reason: 'taxToDate',
      source: 'tax-method',
      next: (from) => ({ ...from, input: { ...from.input, yearToDate: input.yearToDate } }),
    },
    {
      reason: 'insuranceLimits',
      source: 'insurance',
      next: (from) => ({
        ...from,
        rules: {
          ...from.rules,
          insurance: {
            ...from.rules.insurance,
            floor: rules.insurance.floor,
            ceiling: rules.insurance.ceiling,
          },
        },
      }),
    },
    {
      reason: 'insuranceRate',
      source: 'insurance',
      next: (from) => ({ ...from, rules: { ...from.rules, insurance: rules.insurance } }),
    },
    { reason: 'taxRules', source: 'income-tax', next: () => after },
  ];

  const steps: ChangeStep[] = [];
  let current = before;
  let net = calculatePayslip(before.input, before.rules).net;
  for (const { reason, source, next } of walk) {
    const following = next(current);
    if (!same(following, current)) {
      const nextNet = calculatePayslip(following.input, following.rules).net;
      if (nextNet !== net) steps.push({ reason, amount: nextNet - net, source });
      net = nextNet;
    }
    current = following;
  }
  return steps;
}

export const totalChange = (steps: readonly ChangeStep[]): Money => sum(steps.map((step) => step.amount));

/** The steps worth telling a person about. */
export const visibleChange = (steps: readonly ChangeStep[]): ChangeStep[] =>
  steps.filter((step) => Math.abs(step.amount) > ROUNDING);

/** What the steps leave out: a piaster or two of rounding. */
export const roundingOf = (change: { amount: Money; steps: readonly ChangeStep[] }): Money =>
  change.amount - totalChange(change.steps);

export type RunReason = ChangeReason | 'starts' | 'leaves' | 'rounding';

export interface RunChange {
  reason: RunReason;
  people: number;
  amount: Money;
}

/**
 * Explains why a whole month is not the month before, by adding up everyone's own reasons. People who came
 * and went are reasons too, and so is rounding, so the list always adds up to the difference.
 */
export function explainRun(
  rows: readonly { net: Money; change: { amount: Money; steps: readonly ChangeStep[] } | null }[],
  /** The net pay of last month, for each person who is gone this month. */
  gone: readonly Money[],
): RunChange[] {
  const found = new Map<RunReason, RunChange>();
  const add = (reason: RunReason, amount: Money) => {
    const { people, amount: soFar } = found.get(reason) ?? { people: 0, amount: 0 };
    if (amount !== 0) found.set(reason, { reason, people: people + 1, amount: soFar + amount });
  };
  for (const { net, change } of rows) {
    if (!change) add('starts', net);
    for (const step of change?.steps ?? []) add(step.reason, step.amount);
    if (change) add('rounding', roundingOf(change));
  }
  for (const net of gone) add('leaves', -net);
  const last = (one: RunChange): number => Number(one.reason === 'rounding');
  return [...found.values()]
    .filter((one) => one.amount !== 0)
    .sort((a, b) => last(a) - last(b) || Math.abs(b.amount) - Math.abs(a.amount));
}

/** What a change in the law does on its own: the same person and the same month, under the old and the new rules. */
export function ruleEffect(
  input: PayInput,
  before: PayrollRules,
  after: PayrollRules,
): { net: Money; company: Money } {
  const old = calculatePayslip(input, before);
  const now = calculatePayslip(input, after);
  return { net: now.net - old.net, company: now.employerCost - old.employerCost };
}
