import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { rulesFor } from '@/domain/law/rules';
import { openDemo, type Demo } from '../../../tests/demo';
import { findSession } from '../auth/accounts';
import * as t from '../db/schema';
import { env } from '../env';
import { getHrHome } from '../home/queries';
import { startDemo } from './start';

/* The demo is built around "today", and people will open it for a long time. */

let demo: Demo;
beforeAll(async () => {
  demo = await openDemo();
});

describe.each([
  ['the first days of a year', '2027-01-04'],
  ['the start of spring', '2027-03-28'],
  ['the middle of a summer', '2027-08-15'],
  ['a last day of a month', '2027-10-31'],
  ['a leap day', '2028-02-29'],
] as const)('on %s (%s)', (_, day) => {
  it('is still full of life, and legal', async () => {
    env.RUKN_TODAY = day;
    const { scope } = (await findSession(await startDemo(day)))!;
    const home = await getHrHome(scope);
    expect(home.waiting.length).toBeGreaterThanOrEqual(3);
    expect(home.away.length).toBeGreaterThanOrEqual(2);
    expect(home.payroll).toMatchObject({ ready: true, people: 28 });
    expect(home.payroll.changed).toBeGreaterThanOrEqual(4);
    const kinds = new Set(home.deadlines.map((deadline) => deadline.kind));
    for (const kind of ['probation', 'contract', 'raise', 'file'] as const)
      expect(kinds, kind).toContain(kind);

    // Nobody was ever paid less than the minimum wage of the month.
    const slips = await demo.db.select().from(t.payslips).where(eq(t.payslips.companyId, scope.companyId));
    expect(slips.length).toBeGreaterThan(200);
    const tooLow = slips.filter(
      ({ month, input }) => input.basic + input.allowances < rulesFor(month).minimumWage,
    );
    expect(tooLow.map((slip) => slip.month)).toEqual([]);
  });
});
