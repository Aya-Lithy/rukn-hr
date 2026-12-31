import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { egp } from '@/domain/money';
import { openDemo, type Demo } from '../../../tests/demo';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';
import { getDeadlinePage } from '../deadlines/queries';
import { listHistory } from '../history/queries';
import { getHrHome } from '../home/queries';
import {
  addPerson,
  changePay,
  confirmPerson,
  editPerson,
  raiseToMinimum,
  renewContract,
  setFileItem,
  setLastDay,
  undoPayChange,
  type PersonDetails,
} from './commands';
import { getPerson, listPeople } from './queries';

/* Today is 30 December 2026. */
let demo: Demo;
let mona: Scope & { employeeId: string };
let karim: Scope & { employeeId: string };
let salma: Scope & { employeeId: string };

beforeAll(async () => {
  demo = await openDemo();
  ({ mona, karim, salma } = demo);
});

const refused = (code: string) => ({ name: 'Refusal', code });
const newcomer: PersonDetails = {
  nameEn: 'Heba Nour',
  nameAr: 'هبة نور',
  jobEn: 'Barista',
  jobAr: 'باريستا',
  departmentId: null,
  newDepartment: null,
  managerId: null,
  hireDate: '2027-01-03',
  contractEnd: null,
  nationalId: '30105170200020',
  birthDate: '2001-05-17',
  gender: 'female',
  governorate: 'alexandria',
  phone: null,
  priorServiceMonths: 0,
  hasDisability: false,
  hazardousWork: false,
};
const pay = { basic: egp(8_000), allowances: egp(700) };

describe('adding a person', () => {
  it('gives the next number, a probation end and a first salary', async () => {
    const { id } = await addPerson(mona, newcomer, 3, pay);
    const profile = await getPerson(mona, id);
    expect(profile.person).toMatchObject({ code: 29, probationEnd: '2027-04-02' });
    expect(profile.salaries).toMatchObject([{ from: '2027-01-03', basic: egp(8_000), reason: 'hired' }]);
    expect(profile.history?.[0]).toMatchObject({ event: 'person.added', actor: { nameEn: 'Mona Hafez' } });
  });

  it('refuses the same national ID twice', async () => {
    await expect(addPerson(mona, newcomer, 0, pay)).rejects.toMatchObject(refused('idTaken'));
  });

  it('uses the minimum wage of the month the person starts in', async () => {
    const low = { basic: egp(7_500), allowances: 0 };
    const nobodyElse = { ...newcomer, nationalId: null };
    await expect(addPerson(mona, nobodyElse, 0, low)).rejects.toMatchObject(refused('belowMinimumWage'));
    await expect(addPerson(mona, { ...nobodyElse, hireDate: '2026-12-30' }, 0, low)).resolves.toBeTruthy();
  });

  it('is for HR only', async () => {
    await expect(addPerson(karim, { ...newcomer, nationalId: null }, 0, pay)).rejects.toMatchObject(
      refused('notAllowed'),
    );
  });
});

describe('managers', () => {
  it('cannot form a circle', async () => {
    const boss = await getPerson(mona, demo.idOf(1));
    if (!boss.details || boss.details === 'missing') throw new Error('No details.');
    const details: PersonDetails = {
      ...boss.person,
      ...boss.details,
      departmentId: null,
      newDepartment: null,
      managerId: demo.idOf(6), // Youssef reports to Karim, and Karim reports to Nadia.
    };
    await expect(editPerson(mona, demo.idOf(1), details)).rejects.toMatchObject(refused('invalid'));
  });
});

describe('the new minimum wage', () => {
  it('is settled for everyone with one button, and undone with one more', async () => {
    const below = async () =>
      (await getHrHome(mona)).lawChange?.belowMinimum.map((row) => row.person.nameEn).sort();
    const named = ['Habiba Ashraf', 'Omar Khattab', 'Youssef Magdy'];
    expect((await below())?.filter((name) => named.includes(name))).toEqual(named);

    const { people, undo } = await raiseToMinimum(mona, '2027-01-01');
    expect(people).toBe(undo.length);
    expect(await below()).toEqual([]);
    const youssef = await getPerson(mona, demo.idOf(6));
    expect(youssef.salaries?.[0]).toMatchObject({
      from: '2027-01-01',
      basic: egp(8_100),
      allowances: egp(400),
      reason: 'minimumWage',
    });

    await undoPayChange(mona, undo);
    expect((await below())?.filter((name) => named.includes(name))).toEqual(named);
  });

  it('refuses a raise that is still too low', async () => {
    const raise = { from: '2027-01-01', basic: egp(8_000), allowances: egp(400), reason: 'raise' } as const;
    await expect(changePay(mona, demo.idOf(6), raise)).rejects.toMatchObject(refused('belowMinimumWage'));
  });

  it('never undoes the pay someone was hired with', async () => {
    const [hired] = await demo.db
      .select()
      .from(t.salaries)
      .where(eq(t.salaries.employeeId, demo.idOf(12)));
    await expect(undoPayChange(mona, [hired!.id])).rejects.toMatchObject(refused('notAllowed'));
  });
});

describe('deadlines', () => {
  const kindsFor = async (code: number) =>
    (await getDeadlinePage(mona)).deadlines
      .filter((row) => row.person.id === demo.idOf(code))
      .map((row) => row.kind);

  it('disappear when HR deals with them', async () => {
    expect(await kindsFor(10)).toContain('probation');
    await confirmPerson(mona, demo.idOf(10));
    expect(await kindsFor(10)).not.toContain('probation');

    expect(await kindsFor(15)).toContain('contract');
    await renewContract(mona, demo.idOf(15), null);
    expect(await kindsFor(15)).not.toContain('contract');

    expect(await kindsFor(27)).toContain('file');
    await setFileItem(mona, demo.idOf(27), 'insuranceForm', true);
    expect(await kindsFor(27)).not.toContain('file');

    expect(await kindsFor(26)).toContain('raise');
    await changePay(mona, demo.idOf(26), {
      from: '2026-12-01',
      basic: egp(10_300),
      allowances: egp(1_400),
      reason: 'raise',
    });
    expect(await kindsFor(26)).not.toContain('raise');
  });

  it('are for HR only', async () => {
    await expect(getDeadlinePage(karim)).rejects.toMatchObject(refused('notAllowed'));
  });
});

describe('leaving', () => {
  it('keeps the person in old months and takes them off the new ones', async () => {
    await setLastDay(mona, demo.idOf(28), '2026-12-15');
    expect((await getPerson(mona, demo.idOf(28))).person.endDate).toBe('2026-12-15');
    await expect(setLastDay(mona, demo.idOf(28), '2026-10-15')).rejects.toMatchObject(refused('monthLocked'));
    await expect(setLastDay(mona, mona.employeeId, '2026-12-31')).rejects.toMatchObject(
      refused('notAllowed'),
    );
  });
});

describe('what each person may see', () => {
  it('shows pay in the list to HR only', async () => {
    expect((await listPeople(mona)).people.every((person) => person.pay)).toBe(true);
    for (const scope of [karim, salma]) {
      const { people } = await listPeople(scope);
      expect(people.length).toBeGreaterThan(20);
      expect(
        people.every((person) => person.pay === null && !person.onProbation && person.contractEnd === null),
      ).toBe(true);
    }
  });

  it('opens a profile as far as the viewer may look', async () => {
    const youssef = demo.idOf(6);
    const [forHr, forManager, forColleague, forSelf] = await Promise.all([
      getPerson(mona, youssef),
      getPerson(karim, youssef),
      getPerson(salma, youssef),
      getPerson(demo.as('employee', 6), youssef),
    ]);
    expect(forHr.details).toMatchObject({ gender: 'male' });
    expect(forHr.history).not.toBeNull();
    expect(forManager).toMatchObject({
      details: null,
      salaries: null,
      file: null,
      history: null,
      seesBalance: true,
    });
    expect(forColleague).toMatchObject({
      details: null,
      salaries: null,
      seesBalance: false,
      deadlines: null,
    });
    expect(forSelf).toMatchObject({ details: { gender: 'male' }, history: null, isSelf: true });
    expect(forSelf.salaries?.length).toBeGreaterThan(0);
  });

  it('lets only HR open the history', async () => {
    expect((await listHistory(mona)).entries.length).toBeGreaterThan(20);
    await expect(listHistory(karim)).rejects.toMatchObject(refused('notAllowed'));
  });
});
