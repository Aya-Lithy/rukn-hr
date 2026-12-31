import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import type { Role } from '@/domain/access/can';
import type { IsoDate, YearMonth } from '@/domain/date';
import type { FileItem } from '@/domain/deadlines/find';
import type { LeaveKind } from '@/domain/leave/kinds';
import type { PayInput } from '@/domain/payroll/payslip';
import type { Governorate } from '@/domain/people/national-id';

/*
 * The tables. Row-level security, grants and roles are in the migration `security`, because they are rules
 * about who may read a row and not about its shape. Two of them matter everywhere:
 *
 *   1. Every table that belongs to a company has `companyId`, and Postgres hides the other companies' rows.
 *   2. Pay and personal details sit in tables of their own, which also hide other people's rows from anyone
 *      who is not HR. That is why `employees` holds nothing private.
 */

const day = (name?: string) =>
  (name ? date(name, { mode: 'string' }) : date({ mode: 'string' })).$type<IsoDate>();
/** Piasters. JavaScript numbers are exact up to 90 trillion pounds, which is enough. */
const amount = () => bigint({ mode: 'number' });
const moment = () => timestamp({ withTimezone: true, mode: 'date' });

export const companies = pgTable('companies', {
  id: uuid().primaryKey().defaultRandom(),
  nameEn: text().notNull(),
  nameAr: text().notNull(),
  /** Weekly rest days. 0 is Sunday. Friday and Saturday unless the company says otherwise. */
  restDays: smallint()
    .array()
    .notNull()
    .default(sql`'{5,6}'`),
  extraLeaveDays: smallint().notNull().default(0),
  /** A demo company is private to one visitor and is deleted after a day. */
  demoUntil: moment(),
  createdAt: moment().notNull().defaultNow(),
});

const companyId = () =>
  uuid()
    .notNull()
    .references(() => companies.id, { onDelete: 'cascade' });

export const departments = pgTable(
  'departments',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    nameEn: text().notNull(),
    nameAr: text().notNull(),
  },
  (t) => [index().on(t.companyId)],
);

export const employees = pgTable(
  'employees',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    code: integer().notNull(),
    nameEn: text().notNull(),
    nameAr: text().notNull(),
    jobEn: text().notNull(),
    jobAr: text().notNull(),
    departmentId: uuid().references(() => departments.id, { onDelete: 'set null' }),
    managerId: uuid(),
    hireDate: day().notNull(),
    endDate: day(),
    /** Empty for an open-ended contract. */
    contractEnd: day(),
    /** Empty once HR has confirmed the person. */
    probationEnd: day(),
  },
  (t) => [
    unique().on(t.companyId, t.code),
    index().on(t.managerId),
    foreignKey({ columns: [t.managerId], foreignColumns: [t.id] }).onDelete('set null'),
  ],
);

const employeeId = () =>
  uuid()
    .notNull()
    .references(() => employees.id, { onDelete: 'cascade' });

export const employeePrivate = pgTable(
  'employee_private',
  {
    employeeId: employeeId().primaryKey(),
    companyId: companyId(),
    nationalId: text(),
    birthDate: day().notNull(),
    gender: text().$type<'female' | 'male'>().notNull(),
    governorate: text().$type<Governorate>(),
    phone: text(),
    priorServiceMonths: smallint().notNull().default(0),
    hasDisability: boolean().notNull().default(false),
    hazardousWork: boolean().notNull().default(false),
  },
  (t) => [unique().on(t.companyId, t.nationalId)],
);

export const salaryReasons = ['hired', 'raise', 'minimumWage', 'correction'] as const;
export type SalaryReason = (typeof salaryReasons)[number];

export const salaries = pgTable(
  'salaries',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    employeeId: employeeId(),
    from: day('from_date').notNull(),
    basic: amount().notNull(),
    allowances: amount().notNull().default(0),
    insuranceWage: amount(),
    reason: text().$type<SalaryReason>().notNull(),
    createdAt: moment().notNull().defaultNow(),
  },
  (t) => [unique().on(t.employeeId, t.from), index().on(t.companyId)],
);

export const fileReceipts = pgTable(
  'file_receipts',
  {
    companyId: companyId(),
    employeeId: employeeId(),
    item: text().$type<FileItem>().notNull(),
    receivedOn: day().notNull(),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.item] }), index().on(t.companyId)],
);

export const leaveStatuses = ['waiting', 'approved', 'declined', 'cancelled'] as const;
export type LeaveStatus = (typeof leaveStatuses)[number];

export const leaveRequests = pgTable(
  'leave_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    employeeId: employeeId(),
    kind: text().$type<LeaveKind>().notNull(),
    start: day('start_date').notNull(),
    end: day('end_date').notNull(),
    status: text().$type<LeaveStatus>().notNull().default('waiting'),
    note: text(),
    answeredBy: uuid().references(() => employees.id, { onDelete: 'set null' }),
    answeredAt: moment(),
    answerNote: text(),
    createdAt: moment().notNull().defaultNow(),
  },
  (t) => [index().on(t.companyId, t.status), index().on(t.employeeId, t.start)],
);

/**
 * One row for each day of leave that counts. The primary key makes it impossible to book the same person
 * twice on one day, even for two requests that arrive at the same moment. Declining or cancelling a request
 * deletes its rows, which gives the days back.
 */
export const leaveDays = pgTable(
  'leave_days',
  {
    companyId: companyId(),
    employeeId: employeeId(),
    day: day().notNull(),
    requestId: uuid()
      .notNull()
      .references(() => leaveRequests.id, { onDelete: 'cascade' }),
    /** Colleagues see approved days only. That someone asked is between them and their manager. */
    approved: boolean().notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.employeeId, t.day] }),
    index().on(t.companyId, t.day),
    index().on(t.requestId),
  ],
);

/** Days added to a balance by hand. Append-only: a mistake is corrected by a second entry, not by an edit. */
export const leaveAdjustments = pgTable(
  'leave_adjustments',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    employeeId: employeeId(),
    year: smallint().notNull(),
    kind: text().$type<'carriedOver' | 'manual'>().notNull(),
    days: smallint().notNull(),
    reason: text(),
    createdAt: moment().notNull().defaultNow(),
  },
  (t) => [index().on(t.companyId, t.year), index().on(t.employeeId)],
);

export const holidays = pgTable(
  'holidays',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    day: day().notNull(),
    nameEn: text().notNull(),
    nameAr: text().notNull(),
    /** Many dates wait for the moon or for the Cabinet. HR confirms them when they are announced. */
    confirmed: boolean().notNull().default(false),
  },
  (t) => [unique().on(t.companyId, t.day)],
);

export const payItemKinds = ['bonus', 'overtimeDay', 'overtimeNight', 'advance'] as const;
export type PayItemKind = (typeof payItemKinds)[number];

/** What is special about one person's pay in one month. */
export const payItems = pgTable(
  'pay_items',
  {
    companyId: companyId(),
    employeeId: employeeId(),
    month: text().$type<YearMonth>().notNull(),
    kind: text().$type<PayItemKind>().notNull(),
    /** Piasters for money, whole hours for overtime. */
    value: amount().notNull(),
  },
  (t) => [primaryKey({ columns: [t.employeeId, t.month, t.kind] }), index().on(t.companyId, t.month)],
);

/**
 * A payroll exists here only once it is approved. A draft is never stored: it is worked out from today's
 * facts each time someone looks, so it cannot be out of date. The app's database role may add rows to this
 * table and to `payslips`, and may not change or delete them.
 */
export const payrolls = pgTable(
  'payrolls',
  {
    companyId: companyId(),
    month: text().$type<YearMonth>().notNull(),
    rulesFrom: text().$type<YearMonth>().notNull(),
    approvedBy: uuid().references(() => employees.id, { onDelete: 'set null' }),
    approvedAt: moment().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.month] })],
);

export const payslips = pgTable(
  'payslips',
  {
    companyId: companyId(),
    employeeId: employeeId(),
    month: text().$type<YearMonth>().notNull(),
    /** Everything the payslip was worked out from. With `rulesFrom`, it can explain itself years later. */
    input: jsonb().$type<PayInput>().notNull(),
    gross: amount().notNull(),
    insurance: amount().notNull(),
    tax: amount().notNull(),
    martyrs: amount().notNull(),
    advance: amount().notNull(),
    net: amount().notNull(),
    employerInsurance: amount().notNull(),
    employerCost: amount().notNull(),
    taxable: amount().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.employeeId, t.month] }),
    index().on(t.companyId, t.month),
    foreignKey({
      columns: [t.companyId, t.month],
      foreignColumns: [payrolls.companyId, payrolls.month],
    }).onDelete('cascade'),
  ],
);

/** Who did what, and when. Append-only. */
export const history = pgTable(
  'history',
  {
    id: bigserial({ mode: 'number' }).primaryKey(),
    companyId: companyId(),
    at: moment().notNull().defaultNow(),
    actorId: uuid().references(() => employees.id, { onDelete: 'set null' }),
    event: text().notNull(),
    /** The person it happened to, if there is one. */
    subjectId: uuid().references(() => employees.id, { onDelete: 'set null' }),
    details: jsonb().$type<Record<string, string | number>>().notNull().default({}),
  },
  (t) => [index().on(t.companyId, t.id), index().on(t.subjectId)],
);

/* Sign-in. These are read before Rukn knows which company is asking, so only server code outside the
 * company scope touches them. */

export const accounts = pgTable(
  'accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    companyId: companyId(),
    employeeId: employeeId().unique(),
    email: text().unique(),
    passwordHash: text(),
    role: text().$type<Role>().notNull(),
    createdAt: moment().notNull().defaultNow(),
  },
  (t) => [index().on(t.companyId)],
);

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the token in the cookie. Someone who reads this table cannot sign in with it. */
    id: text().primaryKey(),
    accountId: uuid()
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    expiresAt: moment().notNull(),
    createdAt: moment().notNull().defaultNow(),
  },
  (t) => [index().on(t.accountId), index().on(t.expiresAt)],
);

export const invites = pgTable(
  'invites',
  {
    id: text().primaryKey(),
    companyId: companyId(),
    employeeId: employeeId(),
    role: text().$type<Role>().notNull(),
    expiresAt: moment().notNull(),
  },
  (t) => [index().on(t.companyId), index().on(t.employeeId)],
);

export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetsAt: moment().notNull(),
});
