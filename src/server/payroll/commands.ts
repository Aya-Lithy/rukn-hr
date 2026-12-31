import 'server-only';
import { and, eq } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import type { YearMonth } from '@/domain/date';
import { rulesFor } from '@/domain/law/rules';
import { LARGEST_AMOUNT } from '@/domain/money';
import { totalsOf } from '@/domain/payroll/month';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import { lockPayroll } from '../db/locks';
import * as t from '../db/schema';
import type { PayItemKind } from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { record } from '../history/record';
import { findSubject } from '../people/refs';
import { insist } from '../refusal';
import { loadPayroll, loadSchedule } from './books';

/** Refuses a change that would touch a month which is already approved. */
export async function insistOpen(tx: Transaction, companyId: string, month: YearMonth): Promise<void> {
  const { schedule } = await loadSchedule(tx, companyId, today());
  insist(month >= schedule.open, 'monthLocked');
}

/** Locks a month: the numbers are written down, and no one can change them afterwards. */
export async function approvePayroll(scope: Scope, month: YearMonth): Promise<{ people: number }> {
  insist(can(scope, 'pay.run'), 'notAllowed');
  return inCompany(
    scope,
    async (tx) => {
      await lockPayroll(tx, scope.companyId);
      const { schedule, books } = await loadPayroll(tx, scope.companyId, today());
      insist(month >= schedule.open, 'monthLocked');
      insist(month === schedule.open, 'earlierMonthOpen');
      insist(schedule.ready, 'monthNotReady');

      const pays = [...books.values()].map((book) => book.pay(month)).filter((pay) => pay !== null);
      const { companyId } = scope;
      await tx
        .insert(t.payrolls)
        .values({ companyId, month, rulesFrom: rulesFor(month).from, approvedBy: scope.employeeId });
      // A month with nobody on the payroll can be closed too. If it could not, every later month would wait for it.
      if (pays.length > 0) {
        await tx.insert(t.payslips).values(
          pays.map(({ employeeId, input, slip: { lines: _lines, ...amounts } }) => ({
            companyId,
            employeeId,
            month,
            input,
            ...amounts,
          })),
        );
      }
      const totals = totalsOf(pays.map((pay) => pay.slip));
      await record(tx, scope, 'payroll.approved', {
        details: { month, people: totals.people, net: totals.net },
      });
      return { people: totals.people };
    },
    'write',
  );
}

const MOST_HOURS = 200;
const isHours = (kind: PayItemKind): boolean => kind === 'overtimeDay' || kind === 'overtimeNight';

export type PayItems = Partial<Record<PayItemKind, number>>;

/** Sets a bonus, overtime hours or an advance for one person in one month. Zero removes an item. */
export async function setPayItems(
  scope: Scope,
  employeeId: string,
  month: YearMonth,
  items: PayItems,
): Promise<void> {
  insist(can(scope, 'pay.run'), 'notAllowed');
  const entries = Object.entries(items) as [PayItemKind, number][];
  for (const [kind, value] of entries) {
    insist(
      Number.isInteger(value) && value >= 0 && value <= (isHours(kind) ? MOST_HOURS : LARGEST_AMOUNT),
      'invalid',
    );
  }
  await inCompany(
    scope,
    async (tx) => {
      await findSubject(tx, employeeId);
      await lockPayroll(tx, scope.companyId);
      await insistOpen(tx, scope.companyId, month);
      for (const [kind, value] of entries) {
        const same = and(
          eq(t.payItems.employeeId, employeeId),
          eq(t.payItems.month, month),
          eq(t.payItems.kind, kind),
        );
        if (value === 0) await tx.delete(t.payItems).where(same);
        else {
          await tx
            .insert(t.payItems)
            .values({ companyId: scope.companyId, employeeId, month, kind, value })
            .onConflictDoUpdate({
              target: [t.payItems.employeeId, t.payItems.month, t.payItems.kind],
              set: { value },
            });
        }
        await record(tx, scope, 'pay.itemSet', { subjectId: employeeId, details: { month, kind, value } });
      }
    },
    'write',
  );
}
