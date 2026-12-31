import type { IsoDate } from '@/domain/date';

/*
 * Fanar Coffee: a roastery with two branches in Alexandria, and 28 people. All of it is made up. Each person
 * is here for a reason, so that every rule in Rukn has someone it applies to.
 */

export const company = { nameEn: 'Fanar Coffee', nameAr: 'فنار للقهوة' };

export const teams = {
  management: { nameEn: 'Management', nameAr: 'الإدارة' },
  roastery: { nameEn: 'Roastery', nameAr: 'المحمصة' },
  smouha: { nameEn: 'Smouha branch', nameAr: 'فرع سموحة' },
  gleem: { nameEn: 'Gleem branch', nameAr: 'فرع جليم' },
  office: { nameEn: 'Office', nameAr: 'المكتب' },
};
export type Team = keyof typeof teams;

export interface Member {
  code: number;
  nameEn: string;
  nameAr: string;
  jobEn: string;
  jobAr: string;
  gender: 'female' | 'male';
  born: IsoDate;
  team: Team;
  manager: number | null;
  /** A date, or a number of days before today for someone whose story depends on being new. */
  hired: IsoDate | number;
  /** Pounds a month, today. */
  basic: number;
  allowances: number;
  priorServiceMonths?: number;
  hasDisability?: boolean;
  onProbation?: boolean;
  contractEndsIn?: number;
  /** Months since the last raise, when it was not the company raise of six months ago. */
  lastRaise?: number;
  carriedOver?: number;
  /** Took too little leave this year, so the law wants them to rest. */
  overworked?: boolean;
  missing?: ('contract' | 'insuranceForm' | 'medicalCheck')[];
}

const f = 'female';
const m = 'male';

// prettier-ignore
export const cast: readonly Member[] = [
  { code: 1, nameEn: 'Nadia Fahmy', nameAr: 'نادية فهمي', jobEn: 'Founder and general manager', jobAr: 'المؤسسة والمديرة العامة', gender: f, born: '1974-03-11', team: 'management', manager: null, hired: '2015-02-01', basic: 52_000, allowances: 6_000 },
  { code: 2, nameEn: 'Mona Hafez', nameAr: 'منى حافظ', jobEn: 'HR and admin manager', jobAr: 'مديرة شؤون العاملين', gender: f, born: '1988-06-22', team: 'management', manager: 1, hired: '2018-09-02', basic: 24_000, allowances: 2_000, carriedOver: 3 },
  { code: 3, nameEn: 'Tarek Soliman', nameAr: 'طارق سليمان', jobEn: 'Finance manager', jobAr: 'المدير المالي', gender: m, born: '1981-11-05', team: 'management', manager: 1, hired: '2017-01-15', basic: 28_000, allowances: 2_000, priorServiceMonths: 84 },

  { code: 4, nameEn: 'Karim Shawky', nameAr: 'كريم شوقي', jobEn: 'Head roaster', jobAr: 'رئيس التحميص', gender: m, born: '1986-02-14', team: 'roastery', manager: 1, hired: '2016-03-06', basic: 21_000, allowances: 1_500, overworked: true },
  { code: 5, nameEn: 'Hassan Abdelrahman', nameAr: 'حسن عبد الرحمن', jobEn: 'Roaster', jobAr: 'محمّص', gender: m, born: '1972-08-19', team: 'roastery', manager: 4, hired: '2020-10-11', basic: 12_800, allowances: 1_200, carriedOver: 4 },
  { code: 6, nameEn: 'Youssef Magdy', nameAr: 'يوسف مجدي', jobEn: 'Roasting assistant', jobAr: 'مساعد تحميص', gender: m, born: '1999-12-01', team: 'roastery', manager: 4, hired: '2024-04-14', basic: 7_600, allowances: 400 },
  { code: 7, nameEn: 'Amal Ibrahim', nameAr: 'أمل إبراهيم', jobEn: 'Quality lead', jobAr: 'مسؤولة الجودة', gender: f, born: '1984-04-27', team: 'roastery', manager: 4, hired: '2019-05-05', basic: 14_500, allowances: 1_000, carriedOver: 2 },
  { code: 8, nameEn: 'Mahmoud Reda', nameAr: 'محمود رضا', jobEn: 'Packer', jobAr: 'عامل تعبئة', gender: m, born: '1996-09-09', team: 'roastery', manager: 4, hired: '2021-11-07', basic: 8_800, allowances: 600, hasDisability: true },
  { code: 9, nameEn: 'Sherine Lotfy', nameAr: 'شيرين لطفي', jobEn: 'Packing lead', jobAr: 'مسؤولة التعبئة', gender: f, born: '1990-07-30', team: 'roastery', manager: 4, hired: '2020-02-16', basic: 9_600, allowances: 700 },
  { code: 10, nameEn: 'Omar Khattab', nameAr: 'عمر خطاب', jobEn: 'Trainee roaster', jobAr: 'محمّص متدرب', gender: m, born: '2002-10-18', team: 'roastery', manager: 4, hired: 73, basic: 7_200, allowances: 300, onProbation: true },

  { code: 11, nameEn: 'Laila Mansour', nameAr: 'ليلى منصور', jobEn: 'Branch manager', jobAr: 'مديرة الفرع', gender: f, born: '1991-01-16', team: 'smouha', manager: 1, hired: '2019-08-04', basic: 17_500, allowances: 1_500 },
  { code: 12, nameEn: 'Salma Adel', nameAr: 'سلمى عادل', jobEn: 'Barista', jobAr: 'باريستا', gender: f, born: '2001-04-12', team: 'smouha', manager: 11, hired: 269, basic: 9_000, allowances: 1_200 },
  { code: 13, nameEn: 'Ziad Nabil', nameAr: 'زياد نبيل', jobEn: 'Barista', jobAr: 'باريستا', gender: m, born: '1998-03-03', team: 'smouha', manager: 11, hired: '2023-06-11', basic: 8_900, allowances: 900 },
  { code: 14, nameEn: 'Nour Samir', nameAr: 'نور سمير', jobEn: 'Shift lead', jobAr: 'مسؤولة وردية', gender: f, born: '1997-05-21', team: 'smouha', manager: 11, hired: '2021-01-10', basic: 10_800, allowances: 1_000 },
  { code: 15, nameEn: 'Mostafa Gaber', nameAr: 'مصطفى جابر', jobEn: 'Barista', jobAr: 'باريستا', gender: m, born: '2000-02-26', team: 'smouha', manager: 11, hired: '2025-03-02', basic: 8_600, allowances: 700, contractEndsIn: 34 },
  { code: 16, nameEn: 'Habiba Ashraf', nameAr: 'حبيبة أشرف', jobEn: 'Cashier', jobAr: 'كاشير', gender: f, born: '2003-08-08', team: 'smouha', manager: 11, hired: '2025-09-14', basic: 7_300, allowances: 500, contractEndsIn: 220 },
  { code: 17, nameEn: 'Ali Gomaa', nameAr: 'علي جمعة', jobEn: 'Barista', jobAr: 'باريستا', gender: m, born: '1995-10-10', team: 'smouha', manager: 11, hired: '2022-07-03', basic: 9_400, allowances: 800 },

  { code: 18, nameEn: 'Sameh Fawzy', nameAr: 'سامح فوزي', jobEn: 'Branch manager', jobAr: 'مدير الفرع', gender: m, born: '1989-12-12', team: 'gleem', manager: 1, hired: '2020-10-04', basic: 16_800, allowances: 1_500 },
  { code: 19, nameEn: 'Dina Kamal', nameAr: 'دينا كمال', jobEn: 'Shift lead', jobAr: 'مسؤولة وردية', gender: f, born: '1994-02-02', team: 'gleem', manager: 18, hired: '2022-03-06', basic: 11_200, allowances: 1_000 },
  { code: 20, nameEn: 'Fady Girgis', nameAr: 'فادي جرجس', jobEn: 'Barista', jobAr: 'باريستا', gender: m, born: '1999-06-17', team: 'gleem', manager: 18, hired: '2024-08-11', basic: 8_700, allowances: 800, overworked: true },
  { code: 21, nameEn: 'Rana Hossam', nameAr: 'رنا حسام', jobEn: 'Barista', jobAr: 'باريستا', gender: f, born: '2002-01-29', team: 'gleem', manager: 18, hired: 45, basic: 8_500, allowances: 500, onProbation: true, missing: ['medicalCheck'] },
  { code: 22, nameEn: 'Peter Emad', nameAr: 'بيتر عماد', jobEn: 'Barista', jobAr: 'باريستا', gender: m, born: '1997-11-23', team: 'gleem', manager: 18, hired: '2023-02-05', basic: 9_100, allowances: 800 },
  { code: 23, nameEn: 'Mariam Tawfik', nameAr: 'مريم توفيق', jobEn: 'Cashier', jobAr: 'كاشير', gender: f, born: '2000-09-05', team: 'gleem', manager: 18, hired: '2024-12-01', basic: 8_000, allowances: 600 },

  { code: 24, nameEn: 'Hany Sobhy', nameAr: 'هاني صبحي', jobEn: 'Accountant', jobAr: 'محاسب', gender: m, born: '1983-07-07', team: 'office', manager: 3, hired: '2018-03-11', basic: 15_200, allowances: 1_200, overworked: true, lastRaise: 12 },
  { code: 25, nameEn: 'Farida Nazmy', nameAr: 'فريدة نظمي', jobEn: 'Marketing specialist', jobAr: 'أخصائية تسويق', gender: f, born: '1996-04-04', team: 'office', manager: 1, hired: '2022-11-13', basic: 14_000, allowances: 1_000 },
  { code: 26, nameEn: 'Ibrahim Atef', nameAr: 'إبراهيم عاطف', jobEn: 'Driver', jobAr: 'سائق', gender: m, born: '1979-01-20', team: 'office', manager: 2, hired: '2017-06-18', basic: 9_800, allowances: 1_400, priorServiceMonths: 36, lastRaise: 14 },
  { code: 27, nameEn: 'Sayed Hamdy', nameAr: 'سيد حمدي', jobEn: 'Driver', jobAr: 'سائق', gender: m, born: '1993-05-15', team: 'office', manager: 2, hired: '2021-08-22', basic: 9_300, allowances: 1_400, missing: ['insuranceForm'] },
  { code: 28, nameEn: 'Yasmin Wagdy', nameAr: 'ياسمين وجدي', jobEn: 'Online orders', jobAr: 'مسؤولة طلبات الإنترنت', gender: f, born: '1998-12-27', team: 'office', manager: 25, hired: '2023-10-01', basic: 10_500, allowances: 900 },
];

/** The three people a visitor can be. */
export const personas = { admin: 2, manager: 4, employee: 12 } as const;
