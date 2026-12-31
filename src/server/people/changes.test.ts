import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { IsoDate } from '@/domain/date';
import { egp } from '@/domain/money';
import { openDemo, type Demo } from '../../../tests/demo';
import { findSession, signUp } from '../auth/accounts';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';
import { getDeadlinePage } from '../deadlines/queries';
import { listHistory } from '../history/queries';
import { approvePayroll } from '../payroll/commands';
import {
  addPerson,
  changePay,
  confirmPerson,
  editPerson,
  putBack,
  raiseToMinimum,
  renewContract,
  setLastDay,
  undoPayChange,
  type PersonDetails,
} from './commands';
import { getPerson, getPersonForm } from './queries';

/* Today is 30 December 2026. December is the open month. */
let demo: Demo;
let mona: Scope & { employeeId: string };

beforeAll(async () => {
  demo = await openDemo();
  ({ mona } = demo);
});

const refused = (code: string) => ({ name: 'Refusal', code });
const salariesOf = async (id: string) =>
  (await getPerson(mona, id)).salaries!.map(({ from, basic }) => [from, basic / 100]);
const lastEvent = async (id: string) => (await listHistory(mona, { subjectId: id })).entries[0]?.event;

const details: PersonDetails = {
  nameEn: 'Heba Nour',
  nameAr: '',
  jobEn: '',
  jobAr: 'باريستا',
  departmentId: null,
  newDepartment: null,
  managerId: null,
  hireDate: '2027-01-03',
  contractEnd: null,
  nationalId: null,
  birthDate: '2001-05-17',
  gender: 'female',
  governorate: null,
  phone: ' ',
  priorServiceMonths: 0,
  hasDisability: false,
  hazardousWork: false,
};

describe('taking back a change of pay', () => {
  const raise = (from: IsoDate, basic: number) => ({
    from,
    basic: egp(basic),
    allowances: egp(900),
    reason: 'raise' as const,
  });

  it('brings back the pay from before, and writes that down', async () => {
    const ziad = demo.idOf(13);
    const before = await salariesOf(ziad);
    const { undo } = await changePay(mona, ziad, raise('2027-01-01', 9_500));
    expect(await salariesOf(ziad)).toEqual([['2027-01-01', 9_500], ...before]);
    await undoPayChange(mona, undo);
    expect(await salariesOf(ziad)).toEqual(before);
    expect(await lastEvent(ziad)).toBe('pay.changeUndone');
    // A second press finds nothing to take back.
    await expect(undoPayChange(mona, undo)).rejects.toMatchObject(refused('notFound'));
    await expect(undoPayChange(mona, [])).rejects.toMatchObject(refused('notFound'));
  });

  it('is not offered for a second change on the same day, because the first one is overwritten', async () => {
    const ali = demo.idOf(17);
    expect((await changePay(mona, ali, raise('2027-01-01', 9_900))).undo).toHaveLength(1);
    expect((await changePay(mona, ali, raise('2027-01-01', 10_400))).undo).toEqual([]);
    expect((await salariesOf(ali))[0]).toEqual(['2027-01-01', 10_400]);
    // Another day is a new change, with its own way back.
    expect((await changePay(mona, ali, raise('2027-02-01', 10_900))).undo).toHaveLength(1);
  });

  it('is not offered for the first pay that someone ever gets here', async () => {
    const token = await signUp(
      {
        company: 'Nile Books',
        name: 'Aida Zaki',
        job: 'Owner',
        email: 'aida@example.com',
        password: 'a long password',
      },
      'pay',
    );
    const { scope } = (await findSession(token))!;
    const first = {
      from: '2026-12-01' as const,
      basic: egp(20_000),
      allowances: 0,
      reason: 'correction' as const,
    };
    expect(await changePay(scope, scope.employeeId, first)).toEqual({ undo: [] });
    const { salaries } = await getPerson(scope, scope.employeeId);
    // She started on 30 December. "From December" cannot mean a day before that.
    expect(salaries).toMatchObject([{ from: '2026-12-30', reason: 'hired' }]);
    await expect(undoPayChange(scope, [salaries![0]!.id])).rejects.toMatchObject(refused('notAllowed'));
  });

  it('refuses a raise that is none', async () => {
    const peter = demo.idOf(22);
    const now = { from: '2027-01-01' as const, basic: egp(9_100), allowances: egp(800) };
    await expect(changePay(mona, peter, { ...now, reason: 'raise' })).rejects.toMatchObject(
      refused('invalid'),
    );
    await expect(changePay(mona, peter, { ...now, reason: 'correction' })).rejects.toMatchObject(
      refused('invalid'),
    );
    await expect(
      changePay(mona, peter, { ...now, basic: egp(9_000), reason: 'raise' }),
    ).rejects.toMatchObject(refused('invalid'));
    // The same amount is fine as a correction: somebody had typed too much.
    await expect(
      changePay(mona, peter, { ...now, basic: egp(9_000), reason: 'correction' }),
    ).resolves.toBeTruthy();
  });

  it('knows that a raise is a raise, also when the pay was corrected on the same day', async () => {
    const ibrahim = demo.idOf(26);
    const raiseIsDue = async () =>
      (await getDeadlinePage(mona)).deadlines.some(
        (one) => one.person.id === ibrahim && one.kind === 'raise',
      );
    expect(await raiseIsDue()).toBe(true);
    await changePay(mona, ibrahim, {
      from: '2026-12-01',
      basic: egp(9_850),
      allowances: egp(1_400),
      reason: 'correction',
    });
    await changePay(mona, ibrahim, {
      from: '2026-12-01',
      basic: egp(10_400),
      allowances: egp(1_400),
      reason: 'raise',
    });
    expect(await raiseIsDue()).toBe(false);
  });

  it('still knows that a raise was given when a slip in it is corrected on the same day', async () => {
    const hany = demo.idOf(24);
    const pay = { from: '2026-12-01' as const, allowances: egp(1_200) };
    await changePay(mona, hany, { ...pay, basic: egp(16_500), reason: 'raise' });
    await changePay(mona, hany, { ...pay, basic: egp(16_000), reason: 'correction' });
    const [newest] = (await getPerson(mona, hany)).salaries!;
    expect(newest).toMatchObject({ from: '2026-12-01', basic: egp(16_000), reason: 'raise' });
  });

  it('can be put right in the month someone starts, without a second pay beside the first', async () => {
    const { id } = await addPerson(mona, { ...details, nameEn: 'Nour Samy', hireDate: '2026-12-14' }, 0, {
      basic: egp(9_000),
      allowances: 0,
    });
    await changePay(mona, id, {
      from: '2026-12-01',
      basic: egp(9_500),
      allowances: 0,
      reason: 'correction',
    });
    expect(await salariesOf(id)).toEqual([['2026-12-14', 9_500]]);
  });

  it('is for HR only', async () => {
    const { undo } = await changePay(mona, demo.idOf(25), raise('2027-01-01', 14_800));
    for (const scope of [demo.karim, demo.salma, demo.as('employee', 25)]) {
      await expect(undoPayChange(scope, undo)).rejects.toMatchObject(refused('notAllowed'));
    }
  });
});

describe('taking back an answer about probation or a contract', () => {
  it('starts the probation again', async () => {
    const omar = demo.idOf(10);
    const { probationEnd } = (await getPerson(mona, omar)).person;
    await confirmPerson(mona, omar);
    expect((await getPerson(mona, omar)).person.probationEnd).toBeNull();
    await putBack(mona, omar, { probationEnd: probationEnd! });
    expect((await getPerson(mona, omar)).person.probationEnd).toBe(probationEnd);
    expect(await lastEvent(omar)).toBe('person.changeUndone');
  });

  it('puts back the old end of a contract, also when that day has passed', async () => {
    const mostafa = demo.idOf(15);
    await renewContract(mona, mostafa, null);
    // A renewal may not end in the past. An undo may, because that is what stood there.
    await expect(renewContract(mona, mostafa, '2026-12-01')).rejects.toMatchObject(refused('invalid'));
    await putBack(mona, mostafa, { contractEnd: '2026-12-01' });
    expect((await getPerson(mona, mostafa)).person.contractEnd).toBe('2026-12-01');
  });

  it('cannot be used to write something that the law does not allow', async () => {
    const omar = demo.idOf(10);
    const { hireDate } = (await getPerson(mona, omar)).person;
    // Hired 73 days ago, so three months end in January.
    expect(hireDate).toBe('2026-10-18');
    await expect(putBack(mona, omar, { probationEnd: '2027-01-18' })).rejects.toMatchObject(
      refused('invalid'),
    );
    await expect(putBack(mona, omar, { contractEnd: '2026-10-17' })).rejects.toMatchObject(
      refused('invalid'),
    );
    await expect(putBack(mona, omar, { probationEnd: '2027-01-17' })).resolves.toBeUndefined();
  });

  it('is for HR only', async () => {
    await expect(putBack(demo.karim, demo.idOf(10), { probationEnd: '2027-01-10' })).rejects.toMatchObject(
      refused('notAllowed'),
    );
  });
});

describe('a first day that was wrong', () => {
  const add = (more: Partial<PersonDetails>, probation = 0) =>
    addPerson(mona, { ...details, ...more }, probation, { basic: egp(9_000), allowances: 0 });

  it('takes the first pay and the probation along when it moves back', async () => {
    const { id } = await add({ hireDate: '2026-12-20' }, 3);
    expect((await getPerson(mona, id)).person.probationEnd).toBe('2027-03-19');
    await editPerson(mona, id, { ...details, hireDate: '2026-12-06' });
    const { person, salaries } = await getPerson(mona, id);
    expect(person).toMatchObject({ hireDate: '2026-12-06', probationEnd: '2027-03-05' });
    expect(salaries).toMatchObject([{ from: '2026-12-06' }]);
  });

  it('leaves the pay where it is when it moves on', async () => {
    const { id } = await add({ hireDate: '2026-12-06' });
    await editPerson(mona, id, { ...details, hireDate: '2026-12-20' });
    expect(await salariesOf(id)).toEqual([['2026-12-06', 9_000]]);
  });

  it('leaves a pay alone that did not start with the job', async () => {
    const { id } = await add({ hireDate: '2026-12-06' });
    await demo.db.update(t.salaries).set({ from: '2026-12-15' }).where(eq(t.salaries.employeeId, id));
    await editPerson(mona, id, { ...details, hireDate: '2020-01-01' });
    expect(await salariesOf(id)).toEqual([['2026-12-15', 9_000]]);
  });

  it('cannot be after the last day, and a contract cannot end before it', async () => {
    const { id } = await add({ hireDate: '2026-12-06' });
    await setLastDay(mona, id, '2027-01-10');
    await expect(editPerson(mona, id, { ...details, hireDate: '2027-01-11' })).rejects.toMatchObject(
      refused('invalid'),
    );
    await expect(
      editPerson(mona, id, { ...details, hireDate: '2026-12-06', contractEnd: '2026-12-05' }),
    ).rejects.toMatchObject(refused('invalid'));
  });
});

describe('what the server checks again', () => {
  const pay = { basic: egp(9_000), allowances: 0 };
  const add = async (more: Partial<PersonDetails>) =>
    getPerson(mona, (await addPerson(mona, { ...details, ...more }, 0, pay)).id);

  it('reads the birthday from the national ID, whatever the form says', async () => {
    // The number says: a man, born on 12 April 1991 in Giza.
    const { details: saved } = await add({
      nationalId: '٢٩١٠٤١٢ ٢١٠١٢٣٥',
      birthDate: '2005-01-01',
      gender: 'female',
      governorate: 'cairo',
    });
    expect(saved).toMatchObject({
      nationalId: '29104122101235',
      birthDate: '1991-04-12',
      gender: 'male',
      governorate: 'giza',
    });
  });

  it('refuses a number that is not a national ID', async () => {
    for (const nationalId of ['123', '29102302101235', '29104129901235']) {
      await expect(add({ nationalId })).rejects.toMatchObject(refused('invalid'));
    }
  });

  it('refuses someone under fifteen, up to the day before the birthday', async () => {
    await expect(add({ birthDate: '2012-01-04' })).rejects.toMatchObject(refused('tooYoung'));
    await expect(add({ birthDate: '2012-01-03' })).resolves.toBeTruthy();
  });

  it('refuses a child even when the form hides the age that is in the number', async () => {
    // Born on 1 June 2013, while the form says 2001.
    await expect(add({ nationalId: '31306010100011' })).rejects.toMatchObject(refused('tooYoung'));
  });

  it('checks the age again when somebody is edited, and saves nothing then', async () => {
    const dina = demo.idOf(19);
    const { person } = await getPersonForm(mona, dina);
    const { known } = person!;
    const edited: PersonDetails = {
      ...known,
      nameEn: 'Someone Else',
      newDepartment: null,
      nationalId: null,
      birthDate: '2010-01-01',
      gender: 'female',
    };
    await expect(editPerson(mona, dina, edited)).rejects.toMatchObject(refused('tooYoung'));
    expect((await getPerson(mona, dina)).person.nameEn).toBe('Dina Kamal');
  });

  it('copies a name that was written in one language only, and drops an empty phone', async () => {
    const profile = await add({});
    expect(profile.person).toMatchObject({
      nameEn: 'Heba Nour',
      nameAr: 'Heba Nour',
      jobEn: 'باريستا',
      jobAr: 'باريستا',
    });
    expect(profile.details).toMatchObject({ phone: null });
    await expect(add({ nameEn: ' ' })).rejects.toMatchObject(refused('invalid'));
  });

  it('allows three months of probation at most', async () => {
    for (const months of [4, -1, 1.5])
      await expect(addPerson(mona, details, months, pay)).rejects.toMatchObject(refused('invalid'));
  });
});

describe('an approved month', () => {
  it('closes the way back for a change that it has used', async () => {
    const yasmin = demo.idOf(28);
    const { undo } = await changePay(mona, yasmin, {
      from: '2026-12-01',
      basic: egp(11_000),
      allowances: egp(900),
      reason: 'raise',
    });
    await approvePayroll(mona, '2026-12');
    await expect(undoPayChange(mona, undo)).rejects.toMatchObject(refused('monthLocked'));
    const rows = await demo.db
      .select()
      .from(t.salaries)
      .where(and(eq(t.salaries.employeeId, yasmin), eq(t.salaries.from, '2026-12-01')));
    expect(rows).toHaveLength(1);
    await expect(raiseToMinimum(mona, '2026-12-01')).rejects.toMatchObject(refused('monthLocked'));
  });
});
