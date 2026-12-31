import 'server-only';
import { eq } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { firstDay, type IsoDate, type YearMonth } from '@/domain/date';
import { compareRules, rulesFor, type RuleChange } from '@/domain/law/rules';
import type { Money } from '@/domain/money';
import { explainRun, type ChangeStep, type RunChange } from '@/domain/payroll/change';
import { previousMonth, totalsOf, yearOf, type PayTotals } from '@/domain/payroll/month';
import type { PayLineId, Payslip } from '@/domain/payroll/payslip';
import type { MonthExtras, MonthPay, PayAmounts } from '@/domain/payroll/run';
import { statusOf, type MonthStatus, type PayrollSchedule } from '@/domain/payroll/schedule';
import { today } from '../clock';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { findSubject, loadRefs, refColumns, type PersonRef } from '../people/refs';
import { insist } from '../refusal';
import { loadPayroll, loadSchedule, type Payroll } from './books';

type Totals = PayTotals;

export interface MonthSummary {
  month: YearMonth;
  status: MonthStatus;
  totals: Totals;
}

export interface PayrollMonths {
  schedule: PayrollSchedule;
  /** Newest first: previews, the open month, then every approved month. */
  months: MonthSummary[];
}

const payOf = (payroll: Payroll, month: YearMonth): MonthPay[] =>
  [...payroll.books.values()].map((book) => book.pay(month)).filter((pay) => pay !== null);

export async function listPayrollMonths(scope: Scope): Promise<PayrollMonths> {
  insist(can(scope, 'pay.run'), 'notAllowed');
  return inCompany(scope, async (tx) => {
    const payroll = await loadPayroll(tx, scope.companyId, today());
    const { schedule, approvals } = payroll;
    const months = [...schedule.previews.toReversed(), schedule.open, ...approvals.keys()];
    return {
      schedule,
      months: months.map((month) => ({
        month,
        status: statusOf(month, schedule),
        totals: totalsOf(payOf(payroll, month).map((pay) => pay.slip)),
      })),
    };
  });
}

export interface RunRow {
  person: PersonRef;
  code: number;
  departmentId: string | null;
  amounts: PayAmounts;
  extras: MonthExtras;
  /** Not on last month's payroll. */
  isNew: boolean;
  change: { amount: Money; steps: ChangeStep[] } | null;
}

export interface PayrollRun {
  month: YearMonth;
  status: MonthStatus;
  schedule: PayrollSchedule;
  approval: { at: string; by: PersonRef | null } | null;
  rows: RunRow[];
  totals: Totals;
  before: Totals | null;
  /** Why the total is not last month's. Adds up to the whole difference. Empty in the first month. */
  reasons: RunChange[];
  /** On last month's payroll, but not on this one. */
  left: PersonRef[];
  /** People whose full monthly pay is under the legal minimum of this month. */
  belowMinimum: { person: PersonRef; pay: Money; minimum: Money }[];
  /** Filled in the first month of new rules. */
  ruleChanges: RuleChange[];
  departments: { id: string; nameEn: string; nameAr: string }[];
}

const extrasOf = ({ input }: MonthPay): MonthExtras => ({
  bonus: input.bonus,
  overtimeDay: input.overtime.dayHours,
  overtimeNight: input.overtime.nightHours,
  advance: input.advance,
  unpaidDays: input.unpaidDays,
});

export async function getPayrollRun(scope: Scope, month: YearMonth): Promise<PayrollRun> {
  insist(can(scope, 'pay.run'), 'notAllowed');
  return inCompany(scope, async (tx) => {
    const payroll = await loadPayroll(tx, scope.companyId, today());
    const { schedule, approvals, firstMonth } = payroll;
    insist(month >= firstMonth && month <= (schedule.previews.at(-1) ?? schedule.open), 'notFound');

    const people = await tx
      .select({ ...refColumns, code: t.employees.code, departmentId: t.employees.departmentId })
      .from(t.employees)
      .orderBy(t.employees.code);
    const departments = await tx
      .select({ id: t.departments.id, nameEn: t.departments.nameEn, nameAr: t.departments.nameAr })
      .from(t.departments);
    const refs = await loadRefs(tx);
    const refOf = (id: string): PersonRef => {
      const ref = refs.get(id);
      insist(ref, 'notFound');
      return ref;
    };

    const rules = rulesFor(month);
    const hasBefore = month > firstMonth;
    const before = hasBefore ? payOf(payroll, previousMonth(month)) : [];
    const rows: RunRow[] = [];
    const belowMinimum: PayrollRun['belowMinimum'] = [];
    for (const { departmentId, code, ...person } of people) {
      const pay = payroll.books.get(person.id)?.withChange(month);
      if (!pay) continue;
      const { lines: _lines, ...amounts } = pay.slip;
      rows.push({
        person,
        code,
        departmentId,
        amounts,
        extras: extrasOf(pay),
        isNew: hasBefore && !pay.change,
        change: pay.change,
      });
      const monthly = pay.input.basic + pay.input.allowances;
      if (monthly < rules.minimumWage)
        belowMinimum.push({ person, pay: monthly, minimum: rules.minimumWage });
    }

    const paidNow = new Set(rows.map((row) => row.person.id));
    const gone = before.filter((pay) => !paidNow.has(pay.employeeId));
    const approval = approvals.get(month);
    const oldRules = rulesFor(previousMonth(month));
    return {
      month,
      status: statusOf(month, schedule),
      schedule,
      approval: approval
        ? { at: approval.at.toISOString(), by: approval.by ? refOf(approval.by) : null }
        : null,
      rows,
      totals: totalsOf(rows.map((row) => row.amounts)),
      before: hasBefore ? totalsOf(before.map((pay) => pay.slip)) : null,
      reasons: hasBefore
        ? explainRun(
            rows.map((row) => ({ net: row.amounts.net, change: row.change })),
            gone.map((pay) => pay.slip.net),
          )
        : [],
      left: gone.map((pay) => refOf(pay.employeeId)),
      belowMinimum,
      ruleChanges: oldRules === rules ? [] : compareRules(oldRules, rules),
      departments,
    };
  });
}

export interface PayslipPage {
  person: PersonRef & { code: number; hireDate: IsoDate };
  company: { nameEn: string; nameAr: string };
  month: YearMonth;
  status: MonthStatus;
  slip: Payslip;
  /** Against the month before, with what each line was then. */
  change: {
    amount: Money;
    steps: ChangeStep[];
    from: YearMonth;
    lines: Partial<Record<PayLineId, Money>>;
  } | null;
  /** What HR added to this month. Null for a viewer who cannot change it. */
  extras: MonthExtras | null;
  /** This tax year, with this month in it. */
  year: {
    year: number;
    months: number;
    gross: Money;
    insurance: Money;
    tax: Money;
    martyrs: Money;
    advance: Money;
    net: Money;
  };
  /** The months this viewer can open, oldest first. */
  months: YearMonth[];
  /** The day the rules of this month started, when it is this very month. */
  newRules: IsoDate | null;
}

export async function getPayslip(scope: Scope, employeeId: string, month: YearMonth): Promise<PayslipPage> {
  return inCompany(scope, async (tx) => {
    insist(can(scope, 'pay.read', await findSubject(tx, employeeId)), 'notAllowed');
    const payroll = await loadPayroll(tx, scope.companyId, today(), [employeeId]);
    const book = payroll.books.get(employeeId);
    insist(book, 'notFound');

    // A draft can still change, so only HR sees one. Everyone else sees approved months.
    const { schedule } = payroll;
    const drafts = can(scope, 'pay.run') ? [schedule.open, ...schedule.previews] : [];
    const months = [...[...payroll.approvals.keys()].toReversed(), ...drafts].filter(
      (m) => book.pay(m) !== null,
    );
    insist(months.includes(month), 'notFound');
    const pay = book.withChange(month);
    insist(pay, 'notFound');

    const [person] = await tx
      .select({ ...refColumns, code: t.employees.code, hireDate: t.employees.hireDate })
      .from(t.employees)
      .where(eq(t.employees.id, employeeId));
    const [company] = await tx
      .select({ nameEn: t.companies.nameEn, nameAr: t.companies.nameAr })
      .from(t.companies)
      .where(eq(t.companies.id, scope.companyId));
    insist(person && company, 'notFound');

    const thisYear = months
      .filter((m) => yearOf(m) === yearOf(month) && m <= month)
      .map((m) => book.pay(m)?.slip);
    const totals = totalsOf(thisYear.filter((slip) => slip !== undefined));
    const rules = rulesFor(month);
    const before = book.pay(previousMonth(month))?.slip.lines ?? [];
    return {
      person,
      company,
      month,
      status: statusOf(month, schedule),
      slip: pay.slip,
      change: pay.change && {
        ...pay.change,
        from: previousMonth(month),
        lines: Object.fromEntries(before.map((line) => [line.id, line.amount])),
      },
      extras: can(scope, 'pay.run') && !pay.locked ? extrasOf(pay) : null,
      year: {
        year: yearOf(month),
        months: totals.people,
        gross: totals.gross,
        insurance: totals.insurance,
        tax: totals.tax,
        martyrs: totals.martyrs,
        advance: totals.advance,
        net: totals.net,
      },
      months,
      newRules: rules.from === month && rulesFor(previousMonth(month)) !== rules ? firstDay(month) : null,
    };
  });
}

/** The months in which someone can open their own payslip, newest first. */
export async function listMyPayslips(scope: Scope): Promise<{ month: YearMonth; net: Money }[]> {
  const { employeeId } = scope;
  if (!employeeId) return [];
  return inCompany(scope, async (tx) => {
    const { schedule } = await loadSchedule(tx, scope.companyId, today());
    const rows = await tx
      .select({ month: t.payslips.month, net: t.payslips.net })
      .from(t.payslips)
      .where(eq(t.payslips.employeeId, employeeId));
    return rows.filter((row) => row.month < schedule.open).sort((a, b) => b.month.localeCompare(a.month));
  });
}
