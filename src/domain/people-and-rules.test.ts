import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { can, roles, type Action } from './access/can';
import type { IsoDate } from './date';
import {
  byUrgency,
  findDeadlines,
  lastRaiseOf,
  minimumRaise,
  type Deadline,
  type DeadlineFacts,
  type PayRecord,
} from './deadlines/find';
import { isReviewed, nextRuleChange, ruleBook, rulesFor } from './law/rules';
import { divideRounded, egp, percentOf } from './money';
import { readNationalId } from './people/national-id';
import { firstName } from './people/name';

describe('greeting someone', () => {
  it('uses the first name', () => {
    expect(firstName('Mona Hafez')).toBe('Mona');
    expect(firstName('منى حافظ')).toBe('منى');
    expect(firstName('Mona')).toBe('Mona');
  });

  it('never cuts a name in half', () => {
    expect(firstName('عبد الرحمن سعيد')).toBe('عبد الرحمن');
    expect(firstName('Abdel Rahman Said')).toBe('Abdel Rahman');
    expect(firstName('أبو بكر علي')).toBe('أبو بكر');
  });
});

describe('money', () => {
  it('rounds halves away from zero', () => {
    expect([divideRounded(5, 2), divideRounded(-5, 2), divideRounded(4, 3), divideRounded(0, 3)]).toEqual([
      3, -3, 1, 0,
    ]);
    expect(Object.is(divideRounded(-0, 3), 0)).toBe(true);
  });
  it('splits an amount by rates without losing a piaster that matters', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e10 }), fc.integer({ min: 0, max: 10_000 }), (amount, rate) => {
        expect(
          Math.abs(percentOf(amount, rate) + percentOf(amount, 10_000 - rate) - amount),
        ).toBeLessThanOrEqual(1);
      }),
    );
  });
});

describe('the rule book', () => {
  it('is in order, and each change starts on the first of a month', () => {
    const starts = ruleBook.map((rules) => rules.from);
    expect(starts).toEqual([...starts].sort());
  });
  it('answers with the rules of the month that was asked about', () => {
    expect(rulesFor('2026-12').minimumWage).toBe(egp(7_000));
    expect(rulesFor('2027-01').minimumWage).toBe(egp(8_500));
    expect(rulesFor('2031-05').from).toBe('2027-01');
  });
  it('admits which months nobody has checked yet', () => {
    expect(isReviewed('2027-12')).toBe(true);
    expect(isReviewed('2028-01')).toBe(false);
  });
  it('sees the next change coming', () => {
    expect(nextRuleChange('2026-12')).toEqual({
      from: '2027-01-01',
      changes: [
        { id: 'insuranceRate', kind: 'rate', before: 1100, after: 1150 },
        { id: 'insuranceCeiling', kind: 'money', before: egp(16_700), after: egp(19_300) },
        { id: 'minimumWage', kind: 'money', before: egp(7_000), after: egp(8_500) },
      ],
    });
    expect(nextRuleChange('2027-01')).toBeNull();
  });
});

describe('national ID', () => {
  it('reads the birth date, the governorate and the gender', () => {
    expect(readNationalId('30104120201246')).toEqual({
      ok: true,
      id: { value: '30104120201246', birthDate: '2001-04-12', governorate: 'alexandria', gender: 'female' },
    });
  });
  it('accepts Arabic digits and spaces', () => {
    const result = readNationalId(' ٢٨٨٠٩١٥ ٠١٠١٢٣٤ ');
    expect(result.ok && result.id).toMatchObject({
      birthDate: '1988-09-15',
      governorate: 'cairo',
      gender: 'male',
    });
  });
  it.each([
    ['3010412020124', 'length'],
    ['40104120201246', 'century'],
    ['30102300201246', 'birthDate'],
    ['30104129901246', 'governorate'],
  ])('refuses %s because of its %s', (text, problem) => {
    expect(readNationalId(text)).toEqual({ ok: false, problem });
  });
});

describe('what to look at first', () => {
  const one = (id: string, kind: Deadline['kind'], due: IsoDate): Deadline => ({
    id,
    kind,
    due,
    employeeId: id,
    level: 'soon',
    message: { key: 'deadline.raise' },
    source: 'labour.12',
  });

  it('starts with the dates that are about to pass, and ends with old papers', () => {
    const list = [
      one('paper', 'file', '2021-08-22'),
      one('later', 'contract', '2027-02-20'),
      one('raise', 'raise', '2026-09-14'),
      one('contract', 'contract', '2027-01-15'),
      one('probation', 'probation', '2027-01-04'),
    ];
    expect(list.sort(byUrgency('2026-12-30')).map((deadline) => deadline.id)).toEqual([
      'probation',
      'raise',
      'contract',
      'later',
      'paper',
    ]);
  });
});

describe('deadlines', () => {
  const facts = (more: Partial<DeadlineFacts> = {}): DeadlineFacts => ({
    employeeId: 'a',
    hireDate: '2022-06-01',
    endDate: null,
    probationEnd: null,
    contractEnd: null,
    salaries: [{ from: '2026-06-01', basic: egp(12_000), allowances: 0, insuranceWage: null }],
    lastRaise: '2026-06-01',
    rest: { days: 18, longestRun: 7 },
    missingFile: [],
    ...more,
  });
  const today = '2026-12-30';
  const kinds = (more: Partial<DeadlineFacts>, day = today) => findDeadlines([facts(more)], day as never);

  it('is quiet when everything is in order', () => {
    expect(kinds({})).toEqual([]);
  });

  it('sees who will fall under the new minimum wage before it starts', () => {
    const salaries = [{ from: '2026-06-01', basic: egp(7_400), allowances: 0, insuranceWage: null }] as const;
    expect(kinds({ salaries })).toMatchObject([
      { kind: 'minimumWage', due: '2027-01-01', level: 'soon', raise: { atLeast: egp(8_500) } },
    ]);
    const raised = [
      ...salaries,
      { from: '2027-01-01', basic: egp(8_500), allowances: 0, insuranceWage: null },
    ] as const;
    expect(kinds({ salaries: raised })).toEqual([]);
  });

  it('warns before a probation or a contract ends, and says when it is too late', () => {
    expect(kinds({ probationEnd: '2027-01-12' })).toMatchObject([{ kind: 'probation', level: 'soon' }]);
    expect(kinds({ contractEnd: '2027-02-20' })).toMatchObject([{ kind: 'contract', level: 'later' }]);
    expect(kinds({ contractEnd: '2026-12-01' })).toMatchObject([
      { kind: 'contract', level: 'overdue', message: { key: 'deadline.contractPassed' } },
    ]);
    expect(kinds({ contractEnd: '2027-06-01' })).toEqual([]);
  });

  it('asks for the yearly raise a year after the last one', () => {
    expect(kinds({ lastRaise: '2026-01-15' })).toMatchObject([
      { kind: 'raise', due: '2027-01-15', raise: { atLeast: egp(12_360) } },
    ]);
  });

  it('says that it knows of no raise, and not that there was none', () => {
    expect(kinds({ lastRaise: null })).toMatchObject([
      { kind: 'raise', due: '2023-06-01', message: { key: 'deadline.firstRaise' } },
    ]);
  });

  it('asks nothing for the time after someone has left', () => {
    const until = (endDate: IsoDate) => ({
      endDate,
      probationEnd: '2027-01-12' as const,
      contractEnd: '2027-01-20' as const,
      lastRaise: '2026-01-25' as const,
    });
    expect(kinds(until('2027-01-31')).map((one) => one.kind)).toEqual(['probation', 'contract', 'raise']);
    // Going on the last day of the contract is the answer to the question of the contract.
    expect(kinds(until('2027-01-20')).map((one) => one.kind)).toEqual(['probation']);
    expect(kinds(until('2027-01-10'))).toEqual([]);
  });

  it('uses the lowest raise allowed when 3% is less than that', () => {
    const salary = { from: '2026-01-01' as const, basic: egp(9_000), allowances: 0, insuranceWage: null };
    expect(minimumRaise(salary, rulesFor('2027-01'))).toBe(egp(350));
    expect(minimumRaise({ ...salary, basic: egp(60_000) }, rulesFor('2027-01'))).toBe(egp(579));
  });

  it('checks the yearly rest near the end of the year only', () => {
    expect(kinds({ rest: { days: 6, longestRun: 3 } })).toMatchObject([{ kind: 'rest', due: '2026-12-31' }]);
    expect(kinds({ rest: { days: 16, longestRun: 4 } })).toMatchObject([
      { message: { key: 'deadline.restInARow' } },
    ]);
    expect(kinds({ rest: { days: 0, longestRun: 0 } }, '2026-08-01')).toEqual([]);
  });
});

describe('the last yearly raise', () => {
  const record = (from: IsoDate, basic: number, reason: PayRecord['reason']): PayRecord => ({
    from,
    basic: egp(basic),
    allowances: 0,
    insuranceWage: null,
    reason,
  });
  const hired = record('2024-01-01', 8_000, 'hired');
  const last = (...later: PayRecord[]) => lastRaiseOf([...later, hired], '2026-12-30');

  it('is not the first pay, and not a correction', () => {
    expect(last()).toBeNull();
    expect(last(record('2025-01-01', 9_000, 'correction'))).toBeNull();
    expect(last(record('2025-01-01', 9_000, 'raise'))).toBe('2025-01-01');
  });

  it('has to be more money, whatever it is called', () => {
    // A raise that was typed by mistake and then corrected on the same day keeps its reason.
    expect(last(record('2025-01-01', 9_000, 'raise'), record('2026-01-01', 9_000, 'raise'))).toBe(
      '2025-01-01',
    );
  });

  it('can be a lift to the minimum wage, when that is big enough', () => {
    expect(last(record('2027-01-01', 8_500, 'minimumWage'))).toBe('2027-01-01');
    expect(last(record('2027-01-01', 8_100, 'minimumWage'))).toBeNull();
  });

  it('counts as soon as it is written down, but not months ahead', () => {
    expect(last(record('2027-02-01', 9_000, 'raise'))).toBe('2027-02-01');
    expect(last(record('2027-06-01', 9_000, 'raise'))).toBeNull();
  });
});

describe('permissions', () => {
  const self = { employeeId: 'me', managerId: 'boss' };
  const actor = (role: (typeof roles)[number], employeeId: string | null = 'me') => ({ role, employeeId });

  it('keeps pay between a person and HR, and away from the manager', () => {
    expect(can(actor('employee'), 'pay.read', self)).toBe(true);
    expect(can(actor('admin', 'hr'), 'pay.read', self)).toBe(true);
    expect(can(actor('manager', 'boss'), 'pay.read', self)).toBe(false);
    expect(can(actor('employee', 'other'), 'pay.read', self)).toBe(false);
  });

  it('never lets anyone answer their own request', () => {
    for (const role of roles) expect(can(actor(role), 'leave.decide', self)).toBe(false);
    expect(can(actor('manager', 'boss'), 'leave.decide', self)).toBe(true);
    expect(can(actor('manager', 'someone'), 'leave.decide', self)).toBe(false);
  });

  it('gives employees and managers no HR actions', () => {
    const hrOnly: Action[] = [
      'people.edit',
      'pay.run',
      'leave.adjust',
      'deadlines.read',
      'history.read',
      'company.edit',
    ];
    for (const action of hrOnly) {
      expect([
        can(actor('employee'), action),
        can(actor('manager'), action),
        can(actor('admin'), action),
      ]).toEqual([false, false, true]);
    }
  });
});
