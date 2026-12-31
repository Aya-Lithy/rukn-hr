import { employeeRate, employerRate, type PayrollRules } from '../law/rules';
import type { SourceId } from '../law/sources';
import { BASIS, clamp, divideRounded, percentOf, type Money } from '../money';
import { hours, money, phrase, rate, share, type Working, type WorkingLine } from '../working';
import { yearlyTax } from './tax';

/** The law counts a month as 30 days, and the tax authority counts a year as 360. */
export const MONTH_DAYS = 30;
export const TAX_YEAR_DAYS = 360;
const WORKDAY_HOURS = 8;
const OVERTIME = { day: 13_500, night: 17_000 } as const;

/** Everything that decides one person's pay for one month. */
export interface PayInput {
  basic: Money;
  allowances: Money;
  /** The wage registered with the insurance office, when it is not the full monthly pay. */
  insuranceWage: Money | null;
  /** Days on the job this month, out of 30. Less than 30 only in the month someone joins or leaves. */
  employedDays: number;
  unpaidDays: number;
  overtime: { dayHours: number; nightHours: number };
  bonus: Money;
  /** Paid back this month from an earlier salary advance. */
  advance: Money;
  hasDisability: boolean;
  /** Earlier months of the same tax year. Tax is worked out on the year so far, not on one month alone. */
  yearToDate: { taxable: Money; days: number; tax: Money };
}

export type PayLineId =
  | 'basic'
  | 'allowances'
  | 'overtimeDay'
  | 'overtimeNight'
  | 'bonus'
  | 'unpaid'
  | 'insurance'
  | 'tax'
  | 'martyrs'
  | 'advance'
  | 'employerInsurance';

export interface PayLine {
  id: PayLineId;
  group: 'earning' | 'deduction' | 'employer';
  /** Always positive for money in, and negative for money out. */
  amount: Money;
  working: Working;
}

export interface Payslip {
  lines: readonly PayLine[];
  gross: Money;
  insurance: Money;
  tax: Money;
  martyrs: Money;
  advance: Money;
  net: Money;
  employerInsurance: Money;
  /** What the person costs the company: pay plus the company's insurance share. */
  employerCost: Money;
  /** Carried into next month's year to date. */
  taxable: Money;
}

const working = (lines: WorkingLine[], total: Money, ...sources: SourceId[]): Working => ({
  lines,
  total: money(total),
  sources,
});

function earned(monthly: Money, label: 'basic' | 'allowances', employedDays: number): Working {
  const amount = divideRounded(monthly * employedDays, MONTH_DAYS);
  const lines: WorkingLine[] = [{ label: phrase(`${label}.monthly`), quantity: money(monthly) }];
  if (employedDays < MONTH_DAYS) {
    lines.push({
      label: phrase('partMonth.share'),
      quantity: share(employedDays, MONTH_DAYS),
      note: phrase('partMonth.note', { days: { days: employedDays } }),
    });
    return working(lines, amount, 'labour.2');
  }
  return working(lines, amount);
}

function overtime(monthly: Money, workedHours: number, kind: 'day' | 'night'): Working {
  const monthHours = MONTH_DAYS * WORKDAY_HOURS;
  const hourly = divideRounded(monthly, monthHours);
  const amount = divideRounded(monthly * workedHours * OVERTIME[kind], monthHours * BASIS);
  return working(
    [
      {
        label: phrase('overtime.hourly'),
        quantity: money(hourly),
        note: phrase('overtime.hourlyNote', { monthly: { money: monthly } }),
      },
      { label: phrase(`overtime.${kind}`), quantity: rate(OVERTIME[kind]) },
      { label: phrase('overtime.hours'), quantity: hours(workedHours) },
    ],
    amount,
    'labour.121',
  );
}

/**
 * The office wants its share of at least the lowest insured wage, also for a month with one day of work.
 * `most` is what the pay can give. Nobody owes money for having worked, so the rest is named, not taken.
 */
function insurance(
  input: PayInput,
  rules: PayrollRules,
  party: 'employee' | 'employer',
  most = Infinity,
): Working {
  const { floor, ceiling } = rules.insurance;
  const full = input.basic + input.allowances;
  const registered = divideRounded((input.insuranceWage ?? full) * input.employedDays, MONTH_DAYS);
  const counted = clamp(registered, floor, ceiling);
  const partyRate = party === 'employee' ? employeeRate(rules) : employerRate(rules);

  const year = Number(rules.from.slice(0, 4));
  const limit =
    registered > ceiling
      ? phrase('insurance.overCeiling', {
          wage: { money: registered },
          ceiling: { money: ceiling },
          year: String(year),
        })
      : registered < floor
        ? phrase('insurance.underFloor', {
            wage: { money: registered },
            floor: { money: floor },
            year: String(year),
          })
        : phrase('insurance.withinLimits', { ceiling: { money: ceiling }, year: String(year) });

  const parts = Object.fromEntries(
    Object.entries(rules.insurance[party]).map(([name, value]) => [name, { rate: value }]),
  );
  const due = percentOf(counted, partyRate);
  const lines: WorkingLine[] = [
    { label: phrase('insurance.wage'), quantity: money(counted), note: limit },
    {
      label: phrase(`insurance.${party}Share`),
      quantity: rate(partyRate),
      note: phrase(`insurance.${party}Parts`, parts),
    },
  ];
  if (due > most) {
    lines.push({
      label: phrase('insurance.covered'),
      quantity: money(most),
      note: phrase('insurance.notCovered', { due: { money: due }, rest: { money: due - most } }),
    });
  }
  return working(lines, Math.min(due, most), 'insurance');
}

/**
 * Salary tax, by the tax authority's own method.
 *
 * Add up the year so far, stretch it to a full year, tax that, take the share for the days so far, then
 * subtract what was already paid. A raise or a bonus settles itself, with no correction at the year end.
 */
function salaryTax(taxable: Money, input: PayInput, rules: PayrollRules): Working {
  const { yearToDate } = input;
  const daysSoFar = yearToDate.days + input.employedDays;
  const soFar = yearToDate.taxable + taxable;
  const asYear = divideRounded(soFar * TAX_YEAR_DAYS, daysSoFar);
  const exemption = rules.tax.exemption + (input.hasDisability ? rules.tax.disabilityExtra : 0);
  const yearly = yearlyTax(asYear - exemption, rules.tax);
  const dueSoFar = divideRounded(yearly.tax * daysSoFar, TAX_YEAR_DAYS);
  // Tax already paid can be more than what is due, for example after unpaid leave. The month then takes
  // nothing, and the difference comes back by itself in the months that follow.
  const due = Math.max(0, dueSoFar - yearToDate.tax);

  const hasEarlierMonths = yearToDate.days > 0;
  const lines: WorkingLine[] = [
    {
      label: phrase(hasEarlierMonths ? 'tax.soFar' : 'tax.month'),
      quantity: money(soFar),
      note: phrase('tax.afterInsurance'),
    },
    {
      label: phrase('tax.asYear'),
      quantity: money(asYear),
      note: phrase('tax.asYearNote', { days: { days: daysSoFar } }),
    },
    {
      label: phrase('tax.exemption'),
      quantity: money(-exemption),
      note: input.hasDisability ? phrase('tax.exemptionDisability') : undefined,
    },
    ...yearly.slices.map((slice) => ({
      label: phrase(slice.from === 0 ? 'tax.firstSlice' : 'tax.slice', {
        amount: { money: slice.to - slice.from },
        rate: { rate: slice.rate },
      }),
      quantity: money(slice.tax),
    })),
    {
      label: phrase('tax.shareOfYear'),
      quantity: share(daysSoFar, TAX_YEAR_DAYS),
      note: phrase('tax.shareOfYearNote', { tax: { money: yearly.tax } }),
    },
  ];
  if (hasEarlierMonths) {
    lines.push({ label: phrase('tax.alreadyPaid'), quantity: money(-yearToDate.tax) });
    if (dueSoFar < yearToDate.tax) lines.push({ label: phrase('tax.paidAhead') });
  }
  return working(lines, due, 'income-tax', 'tax-method');
}

/** Works out one person's pay for one month. Pure: the same input and rules always give the same payslip. */
export function calculatePayslip(input: PayInput, rules: PayrollRules): Payslip {
  const monthly = input.basic + input.allowances;
  const lines: PayLine[] = [];
  const add = (id: PayLineId, group: PayLine['group'], sign: 1 | -1, result: Working): Money => {
    const amount = result.total.kind === 'money' ? result.total.amount : 0;
    const isExpected =
      id === 'basic' || id === 'insurance' || id === 'tax' || (id === 'advance' && input.advance > 0);
    if (amount !== 0 || isExpected) {
      lines.push({ id, group, amount: sign * amount || 0, working: result });
    }
    return amount;
  };

  let gross = add('basic', 'earning', 1, earned(input.basic, 'basic', input.employedDays));
  gross += add('allowances', 'earning', 1, earned(input.allowances, 'allowances', input.employedDays));
  gross += add('overtimeDay', 'earning', 1, overtime(monthly, input.overtime.dayHours, 'day'));
  gross += add('overtimeNight', 'earning', 1, overtime(monthly, input.overtime.nightHours, 'night'));
  gross += add(
    'bonus',
    'earning',
    1,
    working([{ label: phrase('bonus.given'), quantity: money(input.bonus) }], input.bonus),
  );
  const unpaidDays = Math.min(input.unpaidDays, input.employedDays);
  gross -= add(
    'unpaid',
    'earning',
    -1,
    working(
      [
        {
          label: phrase('unpaid.daily'),
          quantity: money(divideRounded(monthly, MONTH_DAYS)),
          note: phrase('unpaid.dailyNote', { monthly: { money: monthly } }),
        },
        { label: phrase('unpaid.days'), quantity: { kind: 'days', days: unpaidDays } },
      ],
      divideRounded(monthly * unpaidDays, MONTH_DAYS),
      'labour.2',
    ),
  );

  const martyrsShare = percentOf(gross, rules.martyrsFund);
  const employeeInsurance = add(
    'insurance',
    'deduction',
    -1,
    insurance(input, rules, 'employee', gross - martyrsShare),
  );
  // Insurance comes off before tax. When it is more than the pay, there is nothing left to tax.
  const taxable = employeeInsurance < gross - martyrsShare ? gross - employeeInsurance : 0;
  const tax = add('tax', 'deduction', -1, salaryTax(taxable, input, rules));
  const martyrs = add(
    'martyrs',
    'deduction',
    -1,
    working(
      [
        { label: phrase('martyrs.gross'), quantity: money(gross) },
        { label: phrase('martyrs.rate'), quantity: rate(rules.martyrsFund) },
      ],
      martyrsShare,
      'martyrs-fund',
    ),
  );
  // The law stops an employer from taking back more than a tenth of the wage in one month.
  const tenth = percentOf(gross, 1000);
  const left = Math.max(0, gross - employeeInsurance - tax - martyrs);
  const advance = add(
    'advance',
    'deduction',
    -1,
    working(
      [
        {
          label: phrase('advance.agreed'),
          quantity: money(input.advance),
          note:
            input.advance <= Math.min(tenth, left)
              ? undefined
              : phrase(left < tenth ? 'advance.notCovered' : 'advance.limited', {
                  limit: { money: Math.min(tenth, left) },
                }),
        },
      ],
      Math.min(input.advance, tenth, left),
      'labour.113',
    ),
  );
  const employerInsurance = add('employerInsurance', 'employer', 1, insurance(input, rules, 'employer'));

  return {
    lines,
    gross,
    insurance: employeeInsurance,
    tax,
    martyrs,
    advance,
    net: gross - employeeInsurance - tax - martyrs - advance,
    employerInsurance,
    employerCost: gross + employerInsurance,
    taxable,
  };
}
