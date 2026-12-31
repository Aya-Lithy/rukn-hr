import 'server-only';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { monthOf, TIME_ZONE, todayIn, type IsoDate, type YearMonth } from '@/domain/date';
import type { Salary } from '@/domain/payroll/month';
import { PayrollBook, type LockedPay, type MonthExtras } from '@/domain/payroll/run';
import { payrollSchedule, type PayrollSchedule } from '@/domain/payroll/schedule';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import { insist } from '../refusal';

export interface Payroll {
  firstMonth: YearMonth;
  schedule: PayrollSchedule;
  approvals: Map<YearMonth, { at: Date; by: string | null }>;
  books: Map<string, PayrollBook>;
}

const group = <Row, Value>(rows: readonly Row[], key: (row: Row) => string, value: (row: Row) => Value) => {
  const groups = new Map<string, Value[]>();
  for (const row of rows) {
    const list = groups.get(key(row));
    if (list) list.push(value(row));
    else groups.set(key(row), [value(row)]);
  }
  return groups;
};

/** Approved months, and which month comes next. Everyone in the company may know this much. */
export async function loadSchedule(
  tx: Transaction,
  companyId: string,
  today: IsoDate,
): Promise<Omit<Payroll, 'books'>> {
  const [company] = await tx
    .select({ createdAt: t.companies.createdAt })
    .from(t.companies)
    .where(eq(t.companies.id, companyId));
  insist(company, 'notFound');
  const approved = await tx.select().from(t.payrolls).orderBy(desc(t.payrolls.month));
  const started = monthOf(todayIn(TIME_ZONE, company.createdAt));
  const firstMonth = approved.at(-1)?.month ?? started;
  return {
    firstMonth,
    schedule: payrollSchedule(firstMonth, approved[0]?.month ?? null, today),
    approvals: new Map(approved.map((row) => [row.month, { at: row.approvedAt, by: row.approvedBy }])),
  };
}

/** Everything that pay depends on, for some people or for the whole company. */
export async function loadPayroll(
  tx: Transaction,
  companyId: string,
  today: IsoDate,
  employeeIds?: readonly string[],
): Promise<Payroll> {
  const ids = employeeIds ? [...employeeIds] : undefined;
  const base = await loadSchedule(tx, companyId, today);

  const people = await tx
    .select({
      id: t.employees.id,
      hireDate: t.employees.hireDate,
      endDate: t.employees.endDate,
      hasDisability: t.employeePrivate.hasDisability,
    })
    .from(t.employees)
    .leftJoin(t.employeePrivate, eq(t.employeePrivate.employeeId, t.employees.id))
    .where(ids && inArray(t.employees.id, ids));

  const salaries = await tx
    .select()
    .from(t.salaries)
    .where(ids && inArray(t.salaries.employeeId, ids));
  const items = await tx
    .select()
    .from(t.payItems)
    .where(ids && inArray(t.payItems.employeeId, ids));
  const slips = await tx
    .select({ slip: t.payslips, rulesFrom: t.payrolls.rulesFrom })
    .from(t.payslips)
    .innerJoin(
      t.payrolls,
      and(eq(t.payrolls.companyId, t.payslips.companyId), eq(t.payrolls.month, t.payslips.month)),
    )
    .where(ids && inArray(t.payslips.employeeId, ids));

  // Leave can reach past the last day at work, when that day was set later. Only days on the job cost pay.
  const month = sql<YearMonth>`to_char(${t.leaveDays.day}, 'YYYY-MM')`;
  const unpaid = await tx
    .select({ employeeId: t.leaveDays.employeeId, month, days: sql<number>`count(*)::int` })
    .from(t.leaveDays)
    .innerJoin(t.leaveRequests, eq(t.leaveRequests.id, t.leaveDays.requestId))
    .innerJoin(t.employees, eq(t.employees.id, t.leaveDays.employeeId))
    .where(
      and(
        eq(t.leaveRequests.kind, 'unpaid'),
        eq(t.leaveDays.approved, true),
        gte(t.leaveDays.day, t.employees.hireDate),
        sql`${t.leaveDays.day} <= coalesce(${t.employees.endDate}, 'infinity')`,
        ids && inArray(t.leaveDays.employeeId, ids),
      ),
    )
    .groupBy(t.leaveDays.employeeId, month);

  const salariesOf = group(salaries, (row) => row.employeeId, ({ from, basic, allowances, insuranceWage }): Salary => ({ from, basic, allowances, insuranceWage })); // prettier-ignore
  const slipsOf = group(
    slips,
    (row) => row.slip.employeeId,
    ({ slip, rulesFrom }): [YearMonth, LockedPay] => {
      const { companyId: _company, employeeId: _employee, month: slipMonth, input, ...amounts } = slip;
      return [slipMonth, { rulesFrom, input, amounts }];
    },
  );
  const extrasOf = new Map<string, Record<YearMonth, Partial<MonthExtras>>>();
  const addExtra = (employeeId: string, at: YearMonth, extra: Partial<MonthExtras>) => {
    const months = extrasOf.get(employeeId) ?? {};
    months[at] = { ...months[at], ...extra };
    extrasOf.set(employeeId, months);
  };
  for (const item of items) addExtra(item.employeeId, item.month, { [item.kind]: item.value });
  for (const row of unpaid) addExtra(row.employeeId, row.month, { unpaidDays: row.days });

  const books = new Map(
    people.map((person) => [
      person.id,
      new PayrollBook(
        {
          employeeId: person.id,
          hireDate: person.hireDate,
          endDate: person.endDate,
          hasDisability: person.hasDisability ?? false,
          salaries: salariesOf.get(person.id) ?? [],
          extras: extrasOf.get(person.id) ?? {},
        },
        new Map(slipsOf.get(person.id)),
        base.firstMonth,
        base.schedule.open,
      ),
    ]),
  );
  return { ...base, books };
}
