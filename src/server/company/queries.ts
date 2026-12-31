import 'server-only';
import { and, eq, gte, lte } from 'drizzle-orm';
import { can } from '@/domain/access/can';
import { makeDate, partsOf, type IsoDate } from '@/domain/date';
import { today } from '../clock';
import * as t from '../db/schema';
import { inCompany, type Scope } from '../db/scope';
import { insist } from '../refusal';

export interface HolidayView {
  id: string;
  day: IsoDate;
  nameEn: string;
  nameAr: string;
  confirmed: boolean;
}

export interface CompanySettings {
  nameEn: string;
  nameAr: string;
  restDays: number[];
  extraLeaveDays: number;
  holidays: HolidayView[];
  today: IsoDate;
}

export async function getCompanySettings(scope: Scope): Promise<CompanySettings> {
  insist(can(scope, 'company.edit'), 'notAllowed');
  return inCompany(scope, async (tx) => {
    const [company] = await tx.select().from(t.companies).where(eq(t.companies.id, scope.companyId));
    insist(company, 'notFound');
    const now = today();
    const { year } = partsOf(now);
    const holidays = await tx
      .select({
        id: t.holidays.id,
        day: t.holidays.day,
        nameEn: t.holidays.nameEn,
        nameAr: t.holidays.nameAr,
        confirmed: t.holidays.confirmed,
      })
      .from(t.holidays)
      .where(and(gte(t.holidays.day, now), lte(t.holidays.day, makeDate(year + 1, 12, 31))))
      .orderBy(t.holidays.day);
    const { nameEn, nameAr, restDays, extraLeaveDays } = company;
    return { nameEn, nameAr, restDays, extraLeaveDays, holidays, today: now };
  });
}
