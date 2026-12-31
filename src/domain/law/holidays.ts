import { addDays, daysBetween, eachDay, makeDate, weekday, type IsoDate } from '../date';

export type HolidayId =
  | 'christmas'
  | 'revolution25'
  | 'fitr'
  | 'shamElNessim'
  | 'sinai'
  | 'labour'
  | 'arafat'
  | 'adha'
  | 'hijriNewYear'
  | 'revolution30'
  | 'revolution23'
  | 'mawlid'
  | 'armedForces';

export const holidayNames: Record<HolidayId, { nameEn: string; nameAr: string }> = {
  christmas: { nameEn: 'Coptic Christmas', nameAr: 'عيد الميلاد المجيد' },
  revolution25: { nameEn: '25 January Revolution and Police Day', nameAr: 'ثورة 25 يناير وعيد الشرطة' },
  fitr: { nameEn: 'Eid al-Fitr', nameAr: 'عيد الفطر' },
  shamElNessim: { nameEn: 'Sham El-Nessim', nameAr: 'شم النسيم' },
  sinai: { nameEn: 'Sinai Liberation Day', nameAr: 'عيد تحرير سيناء' },
  labour: { nameEn: 'Labour Day', nameAr: 'عيد العمال' },
  arafat: { nameEn: 'Day of Arafat', nameAr: 'وقفة عرفات' },
  adha: { nameEn: 'Eid al-Adha', nameAr: 'عيد الأضحى' },
  hijriNewYear: { nameEn: 'Islamic New Year', nameAr: 'رأس السنة الهجرية' },
  revolution30: { nameEn: '30 June Revolution', nameAr: 'ثورة 30 يونيو' },
  revolution23: { nameEn: '23 July Revolution', nameAr: 'ثورة 23 يوليو' },
  mawlid: { nameEn: 'Birthday of the Prophet', nameAr: 'المولد النبوي الشريف' },
  armedForces: { nameEn: 'Armed Forces Day', nameAr: 'عيد القوات المسلحة' },
};

export interface NationalHoliday {
  id: HolidayId;
  day: IsoDate;
  /** False until the Cabinet announces the day off. */
  announced: boolean;
}

type Entry = [id: HolidayId, from: IsoDate, to?: IsoDate];

/** As the Cabinet announced them. It moves most midweek holidays to a Thursday. */
const in2026: Entry[] = [
  ['christmas', '2026-01-07'],
  ['revolution25', '2026-01-29'],
  ['fitr', '2026-03-19', '2026-03-23'],
  ['shamElNessim', '2026-04-13'],
  ['sinai', '2026-04-25'],
  ['labour', '2026-05-07'],
  ['arafat', '2026-05-26'],
  ['adha', '2026-05-27', '2026-05-31'],
  ['hijriNewYear', '2026-06-18'],
  ['revolution30', '2026-07-02'],
  ['revolution23', '2026-07-23'],
  ['mawlid', '2026-08-27'],
  ['armedForces', '2026-10-08'],
];

/** What the calendar says. The Islamic dates wait for the moon, and the Cabinet may move the others. */
const in2027: Entry[] = [
  ['christmas', '2027-01-07'],
  ['revolution25', '2027-01-25'],
  ['fitr', '2027-03-09', '2027-03-11'],
  ['sinai', '2027-04-25'],
  ['labour', '2027-05-01'],
  ['shamElNessim', '2027-05-03'],
  ['arafat', '2027-05-15'],
  ['adha', '2027-05-16', '2027-05-18'],
  ['hijriNewYear', '2027-06-06'],
  ['revolution30', '2027-06-30'],
  ['revolution23', '2027-07-23'],
  ['mawlid', '2027-08-14'],
  ['armedForces', '2027-10-06'],
];

const fixed = (year: number): Entry[] => [
  ['christmas', makeDate(year, 1, 7)],
  ['revolution25', makeDate(year, 1, 25)],
  ['sinai', makeDate(year, 4, 25)],
  ['labour', makeDate(year, 5, 1)],
  ['revolution30', makeDate(year, 6, 30)],
  ['revolution23', makeDate(year, 7, 23)],
  ['armedForces', makeDate(year, 10, 6)],
];

/**
 * The paid national holidays of a year. A year that Rukn does not know yet returns only the holidays with a
 * fixed date, and HR adds the others when they are announced.
 */
export function nationalHolidays(year: number): NationalHoliday[] {
  const entries = year === 2026 ? in2026 : year === 2027 ? in2027 : fixed(year);
  return entries.flatMap(([id, from, to = from]) =>
    eachDay(from, to).map((day) => ({ id, day, announced: year === 2026 })),
  );
}

const THURSDAY = 4;

/**
 * The Thursday after a day in the middle of the week. The Cabinet likes to move a holiday there, because the
 * weekend gets longer. Null when the holiday already touches the weekend.
 */
export function thursdayAfter(day: IsoDate): IsoDate | null {
  const ahead = THURSDAY - weekday(day);
  return ahead > 0 ? addDays(day, ahead) : null;
}

/** Days off that belong together, such as the three days of Eid. */
export interface HolidayGroup<Day> {
  from: IsoDate;
  to: IsoDate;
  days: Day[];
}

/** Puts neighbouring days with the same name into one group. Expects the days in order. */
export function groupHolidays<Day extends { day: IsoDate; nameEn: string }>(
  days: readonly Day[],
): HolidayGroup<Day>[] {
  const groups: HolidayGroup<Day>[] = [];
  for (const day of days) {
    const last = groups.at(-1);
    if (last && last.days[0]?.nameEn === day.nameEn && daysBetween(last.to, day.day) === 1) {
      last.to = day.day;
      last.days.push(day);
    } else {
      groups.push({ from: day.day, to: day.day, days: [day] });
    }
  }
  return groups;
}
