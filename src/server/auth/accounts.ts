import 'server-only';
import { and, eq, gt, gte, inArray, isNull, lt, or } from 'drizzle-orm';
import { partsOf } from '@/domain/date';
import { holidayNames, nationalHolidays } from '@/domain/law/holidays';
import { today } from '../clock';
import type { Database, Transaction } from '../db/client';
import { isDuplicate } from '../db/errors';
import { lockAccess } from '../db/locks';
import * as t from '../db/schema';
import { asSystem, type Scope } from '../db/scope';
import type { PersonRef } from '../people/refs';
import { insist, Refusal } from '../refusal';
import { insistNotTooMany } from './limits';
import { hrStaysWithout } from './last-hr';
import { hashPassword, isRightPassword } from './password';
import { newToken, tokenId } from './tokens';

export const SESSION_DAYS = 30;
const DAY = 86_400_000;

export interface Session {
  scope: Scope & { employeeId: string };
  person: PersonRef;
  email: string | null;
  company: { nameEn: string; nameAr: string; demoUntil: string | null };
}

export async function openSession(db: Database | Transaction, accountId: string): Promise<string> {
  const token = newToken();
  await db
    .insert(t.sessions)
    .values({ id: tokenId(token), accountId, expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) });
  return token;
}

/**
 * Someone whose last day has passed cannot sign in, and neither can anyone in a demo that is over. For a query
 * that joins the employee and the company.
 */
const stillWorksHere = () =>
  and(
    or(isNull(t.employees.endDate), gte(t.employees.endDate, today())),
    or(isNull(t.companies.demoUntil), gt(t.companies.demoUntil, new Date())),
  );

/** Who holds this token. The role is read every time, so taking someone's access away works at once. */
export async function findSession(token: string): Promise<Session | null> {
  const [row] = await asSystem((db) =>
    db
      .select({ account: t.accounts, employee: t.employees, company: t.companies })
      .from(t.sessions)
      .innerJoin(t.accounts, eq(t.accounts.id, t.sessions.accountId))
      .innerJoin(t.employees, eq(t.employees.id, t.accounts.employeeId))
      .innerJoin(t.companies, eq(t.companies.id, t.accounts.companyId))
      .where(and(eq(t.sessions.id, tokenId(token)), gt(t.sessions.expiresAt, new Date()), stillWorksHere())),
  );
  if (!row) return null;
  const { account, employee, company } = row;
  return {
    scope: { companyId: company.id, employeeId: employee.id, role: account.role },
    person: {
      id: employee.id,
      nameEn: employee.nameEn,
      nameAr: employee.nameAr,
      jobEn: employee.jobEn,
      jobAr: employee.jobAr,
    },
    email: account.email,
    company: {
      nameEn: company.nameEn,
      nameAr: company.nameAr,
      demoUntil: company.demoUntil?.toISOString() ?? null,
    },
  };
}

export const closeSession = (token: string) =>
  asSystem(async (db) => {
    await db.delete(t.sessions).where(eq(t.sessions.id, tokenId(token)));
    await db.delete(t.sessions).where(lt(t.sessions.expiresAt, new Date()));
  });

const cleanEmail = (email: string): string => email.trim().toLowerCase();

async function whileEmailIsFree<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (isDuplicate(error)) throw new Refusal('emailTaken');
    throw error;
  }
}

/**
 * A demo that is over still holds the emails that were tried in it, until the next demos clear it away. The
 * owner of an email should not have to wait for that.
 */
async function freeEmailFromOldDemo(db: Database | Transaction, email: string): Promise<void> {
  const holding = db
    .select({ id: t.accounts.companyId })
    .from(t.accounts)
    .where(eq(t.accounts.email, cleanEmail(email)));
  await db
    .delete(t.companies)
    .where(and(lt(t.companies.demoUntil, new Date()), inArray(t.companies.id, holding)));
}

export interface SignUpInput {
  company: string;
  name: string;
  job: string;
  email: string;
  password: string;
}

/** Opens a company, with the person who signs up as its first employee and its first HR account. */
export async function signUp(input: SignUpInput, ip: string): Promise<string> {
  // The limit comes first. Hashing a password is slow on purpose, and a stranger must not get it for free.
  await asSystem((db) => insistNotTooMany(db, { what: 'sign-up', who: ip, most: 10, minutes: 60 }));
  const passwordHash = await hashPassword(input.password);
  return whileEmailIsFree(() =>
    asSystem((db) =>
      db.transaction(async (tx) => {
        await freeEmailFromOldDemo(tx, input.email);
        const [company] = await tx
          .insert(t.companies)
          .values({ nameEn: input.company, nameAr: input.company })
          .returning();
        insist(company, 'invalid');
        const companyId = company.id;
        const [employee] = await tx
          .insert(t.employees)
          .values({
            companyId,
            code: 1,
            nameEn: input.name,
            nameAr: input.name,
            jobEn: input.job,
            jobAr: input.job,
            hireDate: today(),
          })
          .returning();
        insist(employee, 'invalid');
        await insertHolidays(tx, companyId);
        const [account] = await tx
          .insert(t.accounts)
          .values({
            companyId,
            employeeId: employee.id,
            email: cleanEmail(input.email),
            passwordHash,
            role: 'admin',
          })
          .returning();
        insist(account, 'invalid');
        await tx.insert(t.history).values({ companyId, actorId: employee.id, event: 'company.created' });
        return openSession(tx, account.id);
      }),
    ),
  );
}

/** The national holidays of last year, this year and the next, so nobody starts with an empty calendar. */
export async function insertHolidays(tx: Transaction, companyId: string): Promise<void> {
  const now = today();
  const { year } = partsOf(now);
  await tx.insert(t.holidays).values(
    [year - 1, year, year + 1].flatMap(nationalHolidays).map(({ id, day, announced }) => ({
      companyId,
      day,
      ...holidayNames[id],
      // A holiday in the past has happened, whatever the calendar expected.
      confirmed: announced || day < now,
    })),
  );
}

export async function signIn(input: { email: string; password: string }, ip: string): Promise<string> {
  const email = cleanEmail(input.email);
  return asSystem(async (db) => {
    await insistNotTooMany(db, { what: 'sign-in-ip', who: ip, most: 60, minutes: 15 });
    // The strict limit is for one email from one address. If it were for the email alone, any stranger could
    // lock its owner out. The wide one stops guessing from many addresses.
    await insistNotTooMany(db, { what: 'sign-in', who: `${email}|${ip}`, most: 10, minutes: 15 });
    await insistNotTooMany(db, { what: 'sign-in-email', who: email, most: 100, minutes: 15 });
    const [account] = await db.select().from(t.accounts).where(eq(t.accounts.email, email));
    const isRight = await isRightPassword(input.password, account?.passwordHash);
    insist(account && isRight, 'wrongPassword');
    // Only after the right password, so that a stranger does not learn who has left.
    const [open] = await db
      .select({ id: t.accounts.id })
      .from(t.accounts)
      .innerJoin(t.employees, eq(t.employees.id, t.accounts.employeeId))
      .innerJoin(t.companies, eq(t.companies.id, t.accounts.companyId))
      .where(and(eq(t.accounts.id, account.id), stillWorksHere()));
    insist(open, 'accessEnded');
    return openSession(db, account.id);
  });
}

export interface InviteView {
  person: PersonRef;
  company: { nameEn: string; nameAr: string };
}

const findInvite = (db: Database | Transaction, token: string) =>
  db
    .select({ invite: t.invites, employee: t.employees, company: t.companies })
    .from(t.invites)
    .innerJoin(t.employees, eq(t.employees.id, t.invites.employeeId))
    .innerJoin(t.companies, eq(t.companies.id, t.invites.companyId))
    .where(and(eq(t.invites.id, tokenId(token)), gt(t.invites.expiresAt, new Date()), stillWorksHere()));

export async function readInvite(token: string): Promise<InviteView | null> {
  const [row] = await asSystem((db) => findInvite(db, token));
  if (!row) return null;
  const { employee, company } = row;
  return {
    person: {
      id: employee.id,
      nameEn: employee.nameEn,
      nameAr: employee.nameAr,
      jobEn: employee.jobEn,
      jobAr: employee.jobAr,
    },
    company: { nameEn: company.nameEn, nameAr: company.nameAr },
  };
}

/**
 * Uses an invite once. For someone who already has an account this is also the way back in after a lost
 * password: HR sends a new link, and every old session ends.
 */
export async function acceptInvite(
  input: { token: string; email: string; password: string },
  ip: string,
): Promise<string> {
  await asSystem((db) => insistNotTooMany(db, { what: 'join', who: ip, most: 30, minutes: 60 }));
  const passwordHash = await hashPassword(input.password);
  return whileEmailIsFree(() =>
    asSystem((db) =>
      db.transaction(async (tx) => {
        const [row] = await findInvite(tx, input.token);
        insist(row, 'linkExpired');
        const { companyId, employeeId, role } = row.invite;
        await lockAccess(tx, companyId);
        if (role !== 'admin') {
          // HR can be invited again with a smaller role. Someone else has to be HR by then.
          insist(await hrStaysWithout(tx, companyId, employeeId), 'lastAdmin');
        }
        // Deleting the row is what makes the link work once, even for two clicks at the same moment.
        const used = await tx
          .delete(t.invites)
          .where(eq(t.invites.id, row.invite.id))
          .returning({ id: t.invites.id });
        insist(used.length === 1, 'linkExpired');
        await freeEmailFromOldDemo(tx, input.email);
        const login = { email: cleanEmail(input.email), passwordHash, role };
        const [account] = await tx
          .insert(t.accounts)
          .values({ companyId, employeeId, ...login })
          .onConflictDoUpdate({ target: t.accounts.employeeId, set: login })
          .returning();
        insist(account, 'invalid');
        await tx.delete(t.sessions).where(eq(t.sessions.accountId, account.id));
        await tx
          .insert(t.history)
          .values({ companyId, actorId: employeeId, subjectId: employeeId, event: 'access.joined' });
        return openSession(tx, account.id);
      }),
    ),
  );
}
