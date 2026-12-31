import type { IsoDate, YearMonth } from '../date';
import { firstDay } from '../date';
import { egp, type BasisPoints, type Money } from '../money';

export interface TaxBand {
  /** The band covers yearly income up to this amount. */
  upTo: Money;
  rate: BasisPoints;
}

export interface PayrollRules {
  /** The first month these rules apply to. It is also the id that a locked payroll keeps. */
  from: YearMonth;
  insurance: {
    /** The lowest and highest monthly wage that contributions are worked out on. */
    floor: Money;
    ceiling: Money;
    employee: { pension: BasisPoints; endOfService: BasisPoints; health: BasisPoints };
    employer: {
      pension: BasisPoints;
      endOfService: BasisPoints;
      health: BasisPoints;
      injuries: BasisPoints;
      unemployment: BasisPoints;
    };
  };
  tax: {
    exemption: Money;
    /** Added to the exemption for people with a disability. */
    disabilityExtra: Money;
    bands: readonly TaxBand[];
    /** Above each income, the cheapest bands are taken away and `firstBand` covers their range. */
    withdrawal: readonly { over: Money; firstBand: number }[];
  };
  martyrsFund: BasisPoints;
  minimumWage: Money;
  minimumRaise: { rate: BasisPoints; floor: Money };
}

/** Law 7 of 2024. The same bands have applied since March 2024. */
const tax: PayrollRules['tax'] = {
  exemption: egp(20_000),
  disabilityExtra: egp(10_000),
  bands: [
    { upTo: egp(40_000), rate: 0 },
    { upTo: egp(55_000), rate: 1000 },
    { upTo: egp(70_000), rate: 1500 },
    { upTo: egp(200_000), rate: 2000 },
    { upTo: egp(400_000), rate: 2250 },
    { upTo: egp(1_200_000), rate: 2500 },
    { upTo: Infinity, rate: 2750 },
  ],
  withdrawal: [
    { over: egp(600_000), firstBand: 1 },
    { over: egp(700_000), firstBand: 2 },
    { over: egp(800_000), firstBand: 3 },
    { over: egp(900_000), firstBand: 4 },
    { over: egp(1_200_000), firstBand: 5 },
  ],
};

/**
 * The rule book, oldest first. A change in the law is a new entry here, never an edit to an old one:
 * last year's payslips must still explain themselves with last year's rules.
 */
export const ruleBook: readonly PayrollRules[] = [
  {
    from: '2026-01',
    insurance: {
      floor: egp(2_700),
      ceiling: egp(16_700),
      employee: { pension: 900, endOfService: 100, health: 100 },
      employer: { pension: 1200, endOfService: 100, health: 325, injuries: 150, unemployment: 100 },
    },
    tax,
    martyrsFund: 5,
    minimumWage: egp(7_000),
    minimumRaise: { rate: 300, floor: egp(250) },
  },
  {
    from: '2027-01',
    insurance: {
      floor: egp(3_200),
      ceiling: egp(19_300),
      employee: { pension: 950, endOfService: 100, health: 100 },
      employer: { pension: 1250, endOfService: 100, health: 325, injuries: 150, unemployment: 100 },
    },
    tax,
    martyrsFund: 5,
    minimumWage: egp(8_500),
    minimumRaise: { rate: 300, floor: egp(350) },
  },
];

/** The insurance limits move every January. Past this month, the book has not been checked yet. */
export const REVIEWED_THROUGH: YearMonth = '2027-12';

export const isReviewed = (month: YearMonth): boolean => month <= REVIEWED_THROUGH;

/** The rules in force in a month. A month after the last entry uses the last entry. */
export function rulesFor(month: YearMonth): PayrollRules {
  const found = ruleBook.findLast((rules) => rules.from <= month) ?? ruleBook[0];
  if (!found) throw new Error('The rule book is empty.');
  return found;
}

export function rulesFrom(id: YearMonth): PayrollRules {
  const found = ruleBook.find((rules) => rules.from === id);
  if (!found) throw new Error(`No rules start in ${id}.`);
  return found;
}

const total = (rates: Record<string, BasisPoints>): BasisPoints =>
  Object.values(rates).reduce((a, b) => a + b, 0);
export const employeeRate = (rules: PayrollRules): BasisPoints => total(rules.insurance.employee);
export const employerRate = (rules: PayrollRules): BasisPoints => total(rules.insurance.employer);

export type RuleChangeId = 'insuranceRate' | 'insuranceCeiling' | 'minimumWage';
export interface RuleChange {
  id: RuleChangeId;
  kind: 'rate' | 'money';
  before: number;
  after: number;
}

/** What a company will notice when one set of rules replaces another. */
export function compareRules(before: PayrollRules, after: PayrollRules): RuleChange[] {
  const changes: RuleChange[] = [
    { id: 'insuranceRate', kind: 'rate', before: employeeRate(before), after: employeeRate(after) },
    {
      id: 'insuranceCeiling',
      kind: 'money',
      before: before.insurance.ceiling,
      after: after.insurance.ceiling,
    },
    { id: 'minimumWage', kind: 'money', before: before.minimumWage, after: after.minimumWage },
  ];
  return changes.filter((change) => change.before !== change.after);
}

/** The next month, counting from `month`, in which the rules change. */
export function nextRuleChange(month: YearMonth): { from: IsoDate; changes: RuleChange[] } | null {
  const index = ruleBook.findIndex((rules) => rules.from > month);
  const before = ruleBook[index - 1];
  const after = ruleBook[index];
  if (!before || !after) return null;
  return { from: firstDay(after.from), changes: compareRules(before, after) };
}
