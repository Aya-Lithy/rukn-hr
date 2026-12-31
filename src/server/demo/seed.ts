import 'server-only';
import { randomUUID } from 'node:crypto';
import {
  addDays,
  addMonths,
  addYears,
  daysBetween,
  eachDay,
  firstDay,
  lastDay,
  makeDate,
  maxDate,
  monthOf,
  partsOf,
  shiftMonth,
  type IsoDate,
  type YearMonth,
} from '@/domain/date';
import { fileItems } from '@/domain/deadlines/find';
import { nationalHolidays } from '@/domain/law/holidays';
import { ruleBook, rulesFor } from '@/domain/law/rules';
import type { LeaveKind } from '@/domain/leave/kinds';
import { countedDays, isWorkingDay, type WorkCalendar } from '@/domain/leave/request';
import { egp, type Money } from '@/domain/money';
import { monthlyPay, salaryOn, totalsOf, type Salary } from '@/domain/payroll/month';
import { PayrollBook, type MonthExtras } from '@/domain/payroll/run';
import { READY_DAY } from '@/domain/payroll/schedule';
import { insertHolidays } from '../auth/accounts';
import type { Transaction } from '../db/client';
import * as t from '../db/schema';
import type { HistoryEvent } from '../history/record';
import { cast, company, personas, teams, type Member, type Team } from './cast';

const REST_DAYS = [5, 6];
const CAIRO = '+02:00';
/** A moment on a day, for "asked on" and "approved on". */
const at = (day: IsoDate, hour: number): Date =>
  new Date(`${day}T${String(hour).padStart(2, '0')}:20:00${CAIRO}`);

interface Leave {
  code: number;
  kind: LeaveKind;
  start: IsoDate;
  end: IsoDate;
  status: 'approved' | 'waiting' | 'declined';
  asked: IsoDate;
  note?: string;
}

/** What people of the company wrote themselves. A visitor who reads Arabic meets a company that writes Arabic. */
const written = {
  en: {
    wedding: 'My brother is getting married in Tanta.',
    doctor: 'A doctor’s appointment for my son.',
    moving: 'Moving to a new flat.',
    restDay: 'Opened the branch on a rest day',
  },
  ar: {
    wedding: 'فرح أخي في طنطا.',
    doctor: 'موعد عند الطبيب لابني.',
    moving: 'سأنتقل إلى شقة جديدة.',
    restDay: 'فتح الفرع في يوم راحة',
  },
};
export type DemoLanguage = keyof typeof written;

/** Small repeatable differences between people, so the calendar does not look like a pattern. */
const vary = (code: number, salt: number, range: number): number =>
  ((code * 7919 + salt * 104_729) >>> 3) % range;

class Planner {
  readonly calendar: WorkCalendar;
  readonly leaves: Leave[] = [];
  private readonly taken = new Map<number, Set<IsoDate>>();

  constructor(
    readonly today: IsoDate,
    private readonly hireDates: ReadonlyMap<number, IsoDate>,
  ) {
    const { year } = partsOf(today);
    this.calendar = {
      restDays: REST_DAYS,
      holidays: new Set([year - 1, year, year + 1].flatMap(nationalHolidays).map((holiday) => holiday.day)),
    };
  }

  workday(from: IsoDate, direction: 1 | -1 = 1): IsoDate {
    let day = from;
    while (!isWorkingDay(day, this.calendar)) day = addDays(day, direction);
    return day;
  }

  /** The last day of a leave that starts on `start` and takes so many working days. */
  endAfter(start: IsoDate, workingDays: number): IsoDate {
    let day = start;
    for (let left = workingDays - 1; left > 0;) {
      day = addDays(day, 1);
      if (isWorkingDay(day, this.calendar)) left -= 1;
    }
    return day;
  }

  add(leave: Leave): boolean {
    const days = eachDay(leave.start, leave.end);
    const taken = this.taken.get(leave.code) ?? new Set();
    const hired = this.hireDates.get(leave.code);
    if (!hired || leave.start < hired || days.some((day) => taken.has(day))) return false;
    for (const day of days) taken.add(day);
    this.taken.set(leave.code, taken);
    this.leaves.push(leave);
    return true;
  }

  /** The stories of today: who is away, and who waits for an answer. */
  addStories(openMonth: YearMonth, words: (typeof written)[DemoLanguage]): void {
    const { today } = this;
    const soon = (days: number) => this.workday(addDays(today, days));
    const ask = (
      code: number,
      kind: LeaveKind,
      start: IsoDate,
      days: number,
      askedDaysAgo: number,
      note?: string,
    ) =>
      this.add({
        code,
        kind,
        start,
        end: this.endAfter(start, days),
        status: 'waiting',
        asked: addDays(today, -askedDaysAgo),
        note,
      });
    const approve = (code: number, kind: LeaveKind, start: IsoDate, end: IsoDate, askedDaysBefore: number) =>
      this.add({ code, kind, start, end, status: 'approved', asked: addDays(start, -askedDaysBefore) });

    const birth = addDays(today, -40);
    approve(14, 'maternity', birth, addDays(addMonths(birth, 4), -1), 20);
    approve(5, 'annual', this.workday(addDays(today, -2), -1), this.workday(addDays(today, 5)), 18);
    approve(19, 'sick', addDays(today, -1), addDays(today, 1), 0);
    const unpaid = this.workday(maxDate(firstDay(openMonth), addDays(firstDay(openMonth), 8)));
    approve(17, 'unpaid', unpaid, addDays(unpaid, 1), 6);

    const joint = soon(8);
    ask(9, 'annual', joint, 4, 2, words.wedding);
    ask(6, 'annual', soon(15), 3, 1);
    ask(7, 'casual', soon(5), 1, 0, words.doctor);
    ask(12, 'annual', soon(20), 2, 1, words.moving);
    const later = soon(27);
    approve(11, 'annual', later, this.endAfter(later, 5), 40);
    const trip = soon(33);
    approve(22, 'annual', trip, this.endAfter(trip, 3), 38);
  }

  /** An ordinary year for everyone else: a week or more in the summer, and a few short breaks. */
  addOrdinaryYear(): void {
    const { today } = this;
    const { year } = partsOf(today);
    for (const { code, overworked } of cast) {
      const hired = this.hireDates.get(code);
      if (!hired) continue;
      const allowedFrom = maxDate(makeDate(year, 1, 1), addMonths(hired, 6));
      const block = (kind: LeaveKind, month: number, day: number, length: number, askedBefore: number) => {
        const start = this.workday(makeDate(year, month, day));
        const end = kind === 'sick' ? addDays(start, length - 1) : this.endAfter(start, length);
        if (start < allowedFrom || end >= addDays(today, -3) || partsOf(end).year !== year) return;
        this.add({ code, kind, start, end, status: 'approved', asked: addDays(start, -askedBefore) });
      };
      if (overworked) {
        block('annual', 7, 5 + vary(code, 1, 20), 4, 12);
        block('annual', 11, 8 + vary(code, 2, 9), 2, 8);
        block('casual', 4, 6 + vary(code, 3, 15), 1, 0);
        continue;
      }
      block('annual', 7 + vary(code, 4, 2), 1 + vary(code, 5, 24), 7, 25);
      block('annual', 2, 2 + vary(code, 6, 20), 2, 9);
      block('annual', 5, 10 + vary(code, 7, 8), 2, 10);
      block('annual', 10, 11 + vary(code, 8, 16), 3, 14);
      block('annual', 11, 9 + vary(code, 9, 14), 2, 11);
      block('casual', 3, 2 + vary(code, 10, 10), 1, 0);
      if (vary(code, 11, 2) === 0) block('casual', 9, 3 + vary(code, 12, 20), 1, 0);
      if (vary(code, 13, 3) === 0) block('sick', 1, 11 + vary(code, 14, 15), 2, 0);
    }
  }
}

type SalaryRow = Salary & { reason: t.SalaryReason };

/** What someone earned over time: the pay they started with, the yearly raise, and every new minimum wage. */
function salariesOf(member: Member, hired: IsoDate, today: IsoDate, lastApproved: YearMonth): SalaryRow[] {
  const allowances = egp(member.allowances);
  const row = (from: IsoDate, total: Money, reason: t.SalaryReason): SalaryRow => ({
    from,
    basic: total - allowances,
    allowances,
    insuranceWage: null,
    reason,
  });
  const now = egp(member.basic) + allowances;
  const raisedOn = firstDay(shiftMonth(monthOf(today), -(member.lastRaise ?? 6)));
  const rows =
    addYears(hired, 1) > raisedOn
      ? [row(hired, now, 'hired')]
      : [row(hired, Math.round(now / 1.12 / 10_000) * 10_000, 'hired'), row(raisedOn, now, 'raise')];

  // An approved month cannot have anyone under the minimum wage of its time.
  for (const { from, minimumWage } of ruleBook) {
    if (from > lastApproved) continue;
    const day = maxDate(firstDay(from), hired);
    const current = salaryOn(rows, day);
    if (current && monthlyPay(current) < minimumWage) {
      if (current.from === day) current.basic = minimumWage - allowances;
      else rows.push(row(day, minimumWage, 'minimumWage'));
    }
    let before = 0;
    for (const later of rows.sort((a, b) => a.from.localeCompare(b.from))) {
      const lowest = later.reason === 'raise' ? Math.max(minimumWage, before + egp(400)) : minimumWage;
      if (later.from > day && monthlyPay(later) < lowest) later.basic = lowest - allowances;
      before = monthlyPay(later);
    }
  }
  return rows;
}

/** Made up. The serial is as low as it can be, so that it is unlikely to be a real person's number. */
const madeUpNationalId = ({ born, code, gender }: Member): string => {
  const serial = String((code % 5) * 2 + (gender === 'male' ? 1 : 0)).padStart(4, '0');
  return `${born < '2000' ? 2 : 3}${born.slice(2).replaceAll('-', '')}02${serial}0`;
};

/** Fills a company with Fanar Coffee and returns the employee id of each code. */
export async function seedDemo(
  tx: Transaction,
  today: IsoDate,
  demoUntil: Date,
  language: DemoLanguage,
): Promise<{ companyId: string; ids: Map<number, string> }> {
  const companyId = randomUUID();
  const ids = new Map(cast.map((member) => [member.code, randomUUID() as string]));
  const idOf = (code: number): string => ids.get(code)!;
  const teamIds = Object.fromEntries(Object.keys(teams).map((team) => [team, randomUUID()])) as Record<
    Team,
    string
  >;

  const thisMonth = monthOf(today);
  const openMonth = partsOf(today).day >= READY_DAY ? thisMonth : shiftMonth(thisMonth, -1);
  const lastApproved = shiftMonth(openMonth, -1);
  const oldest = shiftMonth(openMonth, -12);
  const firstMonth = oldest > ruleBook[0]!.from ? oldest : ruleBook[0]!.from;

  const planner = new Planner(today, new Map()); // Only for finding working days before the hire dates are known.
  const hireDates = new Map(
    cast.map((member) => [
      member.code,
      typeof member.hired === 'number' ? planner.workday(addDays(today, -member.hired), -1) : member.hired,
    ]),
  );
  const hiredOn = (code: number): IsoDate => hireDates.get(code)!;

  await tx.insert(t.companies).values({ id: companyId, ...company, restDays: REST_DAYS, demoUntil });
  await insertHolidays(tx, companyId);
  await tx
    .insert(t.departments)
    .values((Object.keys(teams) as Team[]).map((team) => ({ id: teamIds[team], companyId, ...teams[team] })));
  await tx.insert(t.employees).values(
    cast.map((member) => ({
      id: idOf(member.code),
      companyId,
      code: member.code,
      nameEn: member.nameEn,
      nameAr: member.nameAr,
      jobEn: member.jobEn,
      jobAr: member.jobAr,
      departmentId: teamIds[member.team],
      managerId: member.manager === null ? null : idOf(member.manager),
      hireDate: hiredOn(member.code),
      contractEnd: member.contractEndsIn === undefined ? null : addDays(today, member.contractEndsIn),
      probationEnd: member.onProbation ? addDays(addMonths(hiredOn(member.code), 3), -1) : null,
    })),
  );
  await tx.insert(t.employeePrivate).values(
    cast.map((member) => ({
      companyId,
      employeeId: idOf(member.code),
      nationalId: madeUpNationalId(member),
      birthDate: member.born,
      gender: member.gender,
      governorate: 'alexandria' as const,
      // Mobile numbers in Egypt start with 010, 011, 012 or 015. These reach nobody.
      phone: `0190 000 00${String(member.code).padStart(2, '0')}`,
      priorServiceMonths: member.priorServiceMonths ?? 0,
      hasDisability: member.hasDisability ?? false,
    })),
  );
  const salaries = new Map(
    cast.map((member) => [member.code, salariesOf(member, hiredOn(member.code), today, lastApproved)]),
  );
  await tx
    .insert(t.salaries)
    .values(
      [...salaries].flatMap(([code, rows]) =>
        rows.map((row) => ({ companyId, employeeId: idOf(code), ...row })),
      ),
    );
  await tx.insert(t.fileReceipts).values(
    cast.flatMap((member) =>
      fileItems
        .filter((item) => !member.missing?.includes(item))
        .map((item) => ({
          companyId,
          employeeId: idOf(member.code),
          item,
          receivedOn: addDays(hiredOn(member.code), 3),
        })),
    ),
  );

  // Leave.
  const plan = new Planner(today, hireDates);
  plan.addStories(openMonth, written[language]);
  plan.addOrdinaryYear();
  const managerOf = new Map(cast.map((member) => [member.code, member.manager]));
  const answers = (code: number): number =>
    managerOf.get(code) === personas.manager
      ? personas.manager
      : code === personas.admin
        ? 1
        : personas.admin;
  const requests = plan.leaves
    .map((leave) => ({
      leave,
      id: randomUUID(),
      days: countedDays(leave.kind, leave.start, leave.end, plan.calendar),
    }))
    .sort((a, b) => a.leave.asked.localeCompare(b.leave.asked));
  await tx.insert(t.leaveRequests).values(
    requests.map(({ leave, id }) => ({
      id,
      companyId,
      employeeId: idOf(leave.code),
      kind: leave.kind,
      start: leave.start,
      end: leave.end,
      status: leave.status,
      note: leave.note ?? null,
      createdAt: at(leave.asked, 9 + (leave.code % 6)),
      ...(leave.status !== 'waiting' && {
        answeredBy: idOf(answers(leave.code)),
        answeredAt: at(leave.asked, 16),
      }),
    })),
  );
  await tx.insert(t.leaveDays).values(
    requests.flatMap(({ leave, id, days }) =>
      days.map((day) => ({
        companyId,
        employeeId: idOf(leave.code),
        day,
        requestId: id,
        approved: leave.status === 'approved',
      })),
    ),
  );
  const { year } = partsOf(today);
  await tx.insert(t.leaveAdjustments).values([
    ...cast.flatMap(({ code, carriedOver }) =>
      carriedOver
        ? {
            companyId,
            employeeId: idOf(code),
            year,
            kind: 'carriedOver' as const,
            days: carriedOver,
            reason: null,
          }
        : [],
    ),
    {
      companyId,
      employeeId: idOf(20),
      year,
      kind: 'manual' as const,
      days: 1,
      reason: written[language].restDay,
    },
  ]);

  // Pay: what was special in the open month and in the month before it.
  const extras = new Map<number, Record<YearMonth, Partial<MonthExtras>>>([
    [13, { [openMonth]: { overtimeDay: 14, overtimeNight: 6 }, [lastApproved]: { overtimeDay: 4 } }],
    [28, { [openMonth]: { bonus: egp(1_500) } }],
    [25, { [lastApproved]: { bonus: egp(2_000) } }],
    [26, Object.fromEntries([-2, -1, 0, 1].map((by) => [shiftMonth(openMonth, by), { advance: egp(500) }]))],
  ]);
  const items = [...extras].flatMap(([code, months]) =>
    Object.entries(months).flatMap(([month, values]) =>
      Object.entries(values).map(([kind, value]) => ({
        companyId,
        employeeId: idOf(code),
        month: month as YearMonth,
        kind: kind as t.PayItemKind,
        value,
      })),
    ),
  );
  await tx.insert(t.payItems).values(items);

  const months: YearMonth[] = [];
  for (let month = firstMonth; month <= lastApproved; month = shiftMonth(month, 1)) months.push(month);
  const history: {
    day: Date;
    actor: number;
    event: HistoryEvent;
    subject?: number;
    details?: Record<string, string | number>;
  }[] = [];
  const slips = cast.flatMap((member) => {
    const book = new PayrollBook(
      {
        employeeId: idOf(member.code),
        hireDate: hiredOn(member.code),
        endDate: null,
        hasDisability: member.hasDisability ?? false,
        salaries: salaries.get(member.code) ?? [],
        extras: extras.get(member.code) ?? {},
      },
      new Map(),
      firstMonth,
    );
    return months.flatMap((month) => book.pay(month) ?? []);
  });
  const approvedOn = (month: YearMonth): Date => at(addDays(lastDay(month), -3), 14);
  await tx.insert(t.payrolls).values(
    months.map((month) => ({
      companyId,
      month,
      rulesFrom: rulesFor(month).from,
      approvedBy: idOf(personas.admin),
      approvedAt: approvedOn(month),
    })),
  );
  await tx.insert(t.payslips).values(
    slips.map(({ employeeId, month, input, slip: { lines: _lines, ...amounts } }) => ({
      companyId,
      employeeId,
      month,
      input,
      ...amounts,
    })),
  );

  // What happened lately, for the history page.
  for (const month of months) {
    const totals = totalsOf(slips.filter((slip) => slip.month === month).map((pay) => pay.slip));
    history.push({
      day: approvedOn(month),
      actor: personas.admin,
      event: 'payroll.approved',
      details: { month, people: totals.people, net: totals.net },
    });
  }
  for (const { leave, days } of requests) {
    if (daysBetween(leave.asked, today) > 45) continue;
    const details = { kind: leave.kind, start: leave.start, end: leave.end, days: days.length };
    history.push({
      day: at(leave.asked, 9 + (leave.code % 6)),
      actor: leave.code,
      event: 'leave.asked',
      subject: leave.code,
      details,
    });
    if (leave.status !== 'waiting') {
      history.push({
        day: at(leave.asked, 16),
        actor: answers(leave.code),
        event: 'leave.approved',
        subject: leave.code,
        details,
      });
    }
  }
  for (const member of cast) {
    if (typeof member.hired === 'number') {
      history.push({
        day: at(hiredOn(member.code), 10),
        actor: personas.admin,
        event: 'person.added',
        subject: member.code,
      });
    }
    (salaries.get(member.code) ?? []).forEach((row, index, rows) => {
      const before = rows[index - 1];
      if (!before || daysBetween(row.from, today) > 200) return;
      history.push({
        day: at(addDays(row.from, -4), 12),
        actor: personas.admin,
        event: 'pay.changed',
        subject: member.code,
        details: { from: row.from, pay: monthlyPay(row), before: monthlyPay(before), reason: row.reason },
      });
    });
  }
  for (const item of items) {
    if (item.month !== openMonth) continue;
    const subject = [...ids].find(([, id]) => id === item.employeeId)?.[0];
    history.push({
      day: at(maxDate(firstDay(openMonth), addDays(today, -2)), 11),
      actor: personas.admin,
      event: 'pay.itemSet',
      subject,
      details: { month: item.month, kind: item.kind, value: item.value },
    });
  }
  // Nothing may be written down as later than now, whatever the hour of the visit is.
  const latest = Math.min(Date.now(), at(today, 23).getTime()) - 5 * 60_000;
  await tx.insert(t.history).values(
    history
      .sort((a, b) => a.day.getTime() - b.day.getTime())
      .map(({ day, actor, event, subject, details }) => ({
        companyId,
        at: new Date(Math.min(day.getTime(), latest)),
        actorId: idOf(actor),
        event,
        subjectId: subject === undefined ? null : idOf(subject),
        details: details ?? {},
      })),
  );
  return { companyId, ids };
}
