import 'server-only';
import { and, eq, gte, inArray } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { monthOf, partsOf, type IsoDate } from '@/domain/date';
import { leaveRules, type LeaveKind } from '@/domain/leave/kinds';
import { countedDays, reviewRequest } from '@/domain/leave/request';
import { today } from '../clock';
import type { Transaction } from '../db/client';
import { lockAllLeave, lockLeave, lockPayroll } from '../db/locks';
import * as t from '../db/schema';
import { inCompany, throughHr, type Scope } from '../db/scope';
import { record } from '../history/record';
import { insistOpen } from '../payroll/commands';
import { findSubject } from '../people/refs';
import { insist } from '../refusal';
import { loadCalendar, loadRequestFacts } from './facts';
import { mayCancel } from './queries';

/** Unpaid leave changes the pay, so it cannot touch a month that is already approved. */
async function protectPay(tx: Transaction, companyId: string, request: { kind: LeaveKind; start: IsoDate }) {
  if (leaveRules[request.kind].paid) return;
  await lockPayroll(tx, companyId);
  await insistOpen(tx, companyId, monthOf(request.start));
}

export interface LeaveDraft {
  employeeId: string;
  kind: LeaveKind;
  start: IsoDate;
  end: IsoDate;
  note?: string;
}

/**
 * Asks for leave. The rules are the ones the form already showed, and this is where they count.
 *
 * When HR writes down leave for someone else, for example a phone call from a sick person, it is approved at
 * once: the same person would only have to press a second button.
 */
export async function askForLeave(
  scope: Scope,
  draft: LeaveDraft,
): Promise<{ id: string; approved: boolean }> {
  return inCompany(
    scope,
    async (tx) => {
      const { employeeId, kind, start, end } = draft;
      const { companyId } = scope;
      const subject = await findSubject(tx, employeeId);
      insist(can(scope, 'leave.ask', subject), 'notAllowed');
      await lockLeave(tx, employeeId);
      await protectPay(tx, companyId, draft);

      const facts = await loadRequestFacts(tx, scope, employeeId, today());
      insist(facts, 'detailsMissing');
      const review = reviewRequest(draft, facts);
      insist(review.allowed, 'leaveRefused');
      const approved = can(scope, 'leave.decide', subject);
      const [request] = await tx
        .insert(t.leaveRequests)
        .values({
          companyId,
          employeeId,
          kind,
          start,
          end,
          note: draft.note?.trim() || null,
          ...(approved && {
            status: 'approved' as const,
            answeredBy: scope.employeeId,
            answeredAt: new Date(),
          }),
        })
        .returning({ id: t.leaveRequests.id });
      insist(request, 'invalid');
      await tx
        .insert(t.leaveDays)
        .values(review.days.map((day) => ({ companyId, employeeId, day, requestId: request.id, approved })));
      await record(tx, scope, approved ? 'leave.recorded' : 'leave.asked', {
        subjectId: employeeId,
        details: { kind, start, end, days: review.days.length },
      });
      return { id: request.id, approved };
    },
    'write',
  );
}

/** Finds a request to change it. From here on, nobody else can change it or any other leave of this person. */
async function lockRequest(tx: Transaction, id: string) {
  const [found] = await tx
    .select({ employeeId: t.leaveRequests.employeeId })
    .from(t.leaveRequests)
    .where(eq(t.leaveRequests.id, id));
  insist(found, 'notFound');
  await lockLeave(tx, found.employeeId);
  // Read only now. While this waited for the lock, someone may have answered the request.
  const [request] = await tx.select().from(t.leaveRequests).where(eq(t.leaveRequests.id, id));
  insist(request, 'notFound');
  return { request, subject: await findSubject(tx, request.employeeId) };
}

/** What the history says about a request. The days are counted while the request still has them. */
const detailsOf = async (
  tx: Transaction,
  { id, kind, start, end }: { id: string; kind: string; start: string; end: string },
) => ({
  kind,
  start,
  end,
  days: await tx.$count(t.leaveDays, eq(t.leaveDays.requestId, id)),
});

/** Approves or declines. If two people answer at the same moment, the first one wins and the second is told. */
export async function answerLeave(
  scope: Scope,
  id: string,
  answer: 'approved' | 'declined',
  note?: string,
): Promise<void> {
  await inCompany(
    scope,
    async (tx) => {
      const { request, subject } = await lockRequest(tx, id);
      insist(can(scope, 'leave.decide', subject), 'notAllowed');
      if (answer === 'approved') await protectPay(tx, scope.companyId, request);
      const [answered] = await tx
        .update(t.leaveRequests)
        .set({
          status: answer,
          answeredBy: scope.employeeId,
          answeredAt: new Date(),
          answerNote: note?.trim() || null,
        })
        .where(and(eq(t.leaveRequests.id, id), eq(t.leaveRequests.status, 'waiting')))
        .returning({ id: t.leaveRequests.id });
      insist(answered, 'alreadyAnswered');
      const details = await detailsOf(tx, request);
      if (answer === 'approved')
        await tx.update(t.leaveDays).set({ approved: true }).where(eq(t.leaveDays.requestId, id));
      else await tx.delete(t.leaveDays).where(eq(t.leaveDays.requestId, id));
      await record(tx, scope, answer === 'approved' ? 'leave.approved' : 'leave.declined', {
        subjectId: request.employeeId,
        details,
      });
    },
    'write',
  );
}

const DAY = 86_400_000;

/**
 * Takes an answer back, for the Undo button. A declined request gets its days again if they are still free.
 *
 * Leave that has already started is different, just as in `mayCancel`: only HR can touch it. A manager can
 * still undo their own answer on the day they gave it, because that is a slip and not a change of history.
 */
export async function reopenLeave(scope: Scope, id: string): Promise<void> {
  await inCompany(
    scope,
    async (tx) => {
      const { request, subject } = await lockRequest(tx, id);
      insist(can(scope, 'leave.decide', subject), 'notAllowed');
      if (request.status === 'approved') {
        const isOwnFreshAnswer =
          request.answeredBy === scope.employeeId &&
          request.answeredAt !== null &&
          Date.now() - request.answeredAt.getTime() < DAY;
        insist(scope.role === 'admin' || request.start > today() || isOwnFreshAnswer, 'alreadyStarted');
        await protectPay(tx, scope.companyId, request);
      }
      const [reopened] = await tx
        .update(t.leaveRequests)
        .set({ status: 'waiting', answeredBy: null, answeredAt: null, answerNote: null })
        .where(and(eq(t.leaveRequests.id, id), inArray(t.leaveRequests.status, ['approved', 'declined'])))
        .returning({ id: t.leaveRequests.id });
      insist(reopened, 'alreadyAnswered');
      if (request.status === 'approved') {
        await tx.update(t.leaveDays).set({ approved: false }).where(eq(t.leaveDays.requestId, id));
      } else {
        const { companyId, employeeId } = request;
        // The balance depends on facts that a manager may not read. Only yes or no comes out.
        const facts = await throughHr(tx, scope, () => loadRequestFacts(tx, scope, employeeId, today()));
        insist(facts, 'detailsMissing');
        const review = reviewRequest(request, facts);
        insist(review.allowed, 'leaveRefused');
        await tx
          .insert(t.leaveDays)
          .values(review.days.map((day) => ({ companyId, employeeId, day, requestId: id })));
      }
      await record(tx, scope, 'leave.reopened', {
        subjectId: request.employeeId,
        details: await detailsOf(tx, request),
      });
    },
    'write',
  );
}

export async function cancelLeave(scope: Scope, id: string): Promise<void> {
  await inCompany(
    scope,
    async (tx) => {
      const { request, subject } = await lockRequest(tx, id);
      insist(can(scope, 'leave.ask', subject), 'notAllowed');
      insist(request.status === 'waiting' || request.status === 'approved', 'alreadyAnswered');
      insist(mayCancel(scope, request, today()), 'alreadyStarted');
      if (request.status === 'approved') await protectPay(tx, scope.companyId, request);
      const details = await detailsOf(tx, request);
      await tx.update(t.leaveRequests).set({ status: 'cancelled' }).where(eq(t.leaveRequests.id, id));
      await tx.delete(t.leaveDays).where(eq(t.leaveDays.requestId, id));
      await record(tx, scope, 'leave.cancelled', { subjectId: request.employeeId, details });
    },
    'write',
  );
}

const MOST_ADJUSTED = 60;

/** Adds days to a balance, or takes some away. The reason is written down and stays. */
export async function adjustBalance(
  scope: Scope,
  input: { employeeId: string; year: number; days: number; kind: 'carriedOver' | 'manual'; reason: string },
): Promise<void> {
  insist(can(scope, 'leave.adjust'), 'notAllowed');
  const { employeeId, year, days, kind } = input;
  const reason = input.reason.trim();
  const thisYear = partsOf(today()).year;
  insist(Number.isInteger(days) && days !== 0 && Math.abs(days) <= MOST_ADJUSTED, 'invalid');
  insist(Math.abs(year - thisYear) <= 1 && (kind === 'carriedOver' || reason), 'invalid');
  await inCompany(
    scope,
    async (tx) => {
      await findSubject(tx, employeeId);
      await lockLeave(tx, employeeId);
      await tx
        .insert(t.leaveAdjustments)
        .values({ companyId: scope.companyId, employeeId, year, days, kind, reason: reason || null });
      await record(tx, scope, 'leave.adjusted', { subjectId: employeeId, details: { year, days, reason } });
    },
    'write',
  );
}

const countWorkingDays = (Object.keys(leaveRules) as LeaveKind[]).filter(
  (kind) => leaveRules[kind].counts === 'working',
);

/**
 * Counts the days of leave again after the calendar changed. When the Cabinet moves a holiday into someone's
 * week off, that person gets a day back. Returns how many people it touched.
 */
export async function recountLeave(tx: Transaction, companyId: string, from: IsoDate): Promise<number> {
  // A request in progress still counts its days with the old calendar. It has to be finished before this looks.
  await lockAllLeave(tx, companyId);
  const calendar = await loadCalendar(tx, companyId);
  const requests = await tx
    .select()
    .from(t.leaveRequests)
    .where(
      and(
        inArray(t.leaveRequests.kind, countWorkingDays),
        inArray(t.leaveRequests.status, ['waiting', 'approved']),
        gte(t.leaveRequests.end, from),
      ),
    );
  if (requests.length === 0) return 0;
  const booked = await tx
    .select({ requestId: t.leaveDays.requestId, day: t.leaveDays.day })
    .from(t.leaveDays)
    .where(and(inArray(t.leaveDays.requestId, requests.map((row) => row.id)), gte(t.leaveDays.day, from))); // prettier-ignore
  const bookedOf = Map.groupBy(booked, (row) => row.requestId);

  const touched = new Set<string>();
  for (const { id, employeeId, kind, start, end, status } of requests) {
    const has = new Set((bookedOf.get(id) ?? []).map((row) => row.day));
    const needs = new Set(countedDays(kind, start, end, calendar).filter((day) => day >= from));
    const free = [...has.difference(needs)];
    const add = [...needs.difference(has)];
    if (free.length > 0) {
      await tx.delete(t.leaveDays).where(and(eq(t.leaveDays.requestId, id), inArray(t.leaveDays.day, free)));
    }
    if (add.length > 0) {
      await tx
        .insert(t.leaveDays)
        .values(
          add.map((day) => ({ companyId, employeeId, day, requestId: id, approved: status === 'approved' })),
        )
        .onConflictDoNothing();
    }
    if (free.length + add.length > 0) touched.add(employeeId);
  }
  return touched.size;
}
