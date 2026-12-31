import { beforeAll, describe, expect, it } from 'vitest';
import { openDemo, type Demo } from '../../../tests/demo';
import { findSession } from '../auth/accounts';
import * as t from '../db/schema';
import type { Scope } from '../db/scope';
import { startDemo } from '../demo/start';
import { answerLeave } from '../leave/commands';
import { listWaiting } from '../leave/queries';
import { setFileItem } from '../people/commands';
import { listHistory } from './queries';

/* Today is 30 December 2026. */
let demo: Demo;
let mona: Scope & { employeeId: string };

beforeAll(async () => {
  demo = await openDemo();
  ({ mona } = demo);
});

const refused = (code: string) => ({ name: 'Refusal', code });
const inOneCompany = (events: number, at: (index: number) => Date) =>
  Array.from({ length: events }, (_, index) => ({
    companyId: demo.companyId,
    actorId: mona.employeeId,
    event: 'company.updated',
    at: at(index),
  }));

/** Turns the pages until the end, the way the "Show older" link does. */
async function everyPage(scope: Scope, subjectId?: string) {
  const pages = [await listHistory(scope, { subjectId })];
  while (pages.at(-1)!.next !== null)
    pages.push(await listHistory(scope, { subjectId, before: pages.at(-1)!.next! }));
  return pages;
}

describe('the pages of the history', () => {
  it('go from the newest to the oldest, and lose nothing on the way', async () => {
    await demo.db
      .insert(t.history)
      .values(inOneCompany(100, (index) => new Date(Date.UTC(2026, 11, 30, 8, index))));
    const pages = await everyPage(mona);
    expect(pages.length).toBeGreaterThan(2);
    expect(pages.slice(0, -1).every((page) => page.entries.length === 40)).toBe(true);
    const ids = pages.flatMap((page) => page.entries.map((entry) => entry.id));
    expect(ids).toEqual([...new Set(ids)].sort((a, b) => b - a));
    expect(ids).toHaveLength((await demo.db.select().from(t.history)).length);
  });

  it('end without an empty last page', async () => {
    const { scope } = (await findSession(await startDemo('exact')))!;
    const { entries } = await listHistory(scope);
    const all = (await everyPage(scope)).flatMap((page) => page.entries).length;
    // Fill up to exactly two pages.
    const rows = inOneCompany(80 - (all % 80), () => new Date()).map((row) => ({
      ...row,
      companyId: scope.companyId,
      actorId: scope.employeeId,
    }));
    await demo.db.insert(t.history).values(rows);
    const pages = await everyPage(scope);
    expect(pages.at(-1)!.entries).toHaveLength(40);
    expect(entries.length).toBeGreaterThan(0);
  });

  it('do not stop early at an event that an older version of Rukn wrote', async () => {
    await demo.db.insert(t.history).values({ companyId: demo.companyId, event: 'person.promoted' });
    expect((await listHistory(mona)).next).not.toBeNull();
  });
});

describe('the history of one person', () => {
  it('has only what happened to that person, and says who it is about', async () => {
    const rana = demo.idOf(21);
    await setFileItem(mona, rana, 'medicalCheck', true);
    const { entries, subject } = await listHistory(mona, { subjectId: rana });
    expect(subject).toMatchObject({ id: rana, nameEn: 'Rana Hossam' });
    expect(entries[0]).toMatchObject({
      event: 'person.fileReceived',
      actor: { nameEn: 'Mona Hafez' },
      details: { item: 'medicalCheck' },
    });
    expect(entries.every((entry) => entry.subject?.id === rana)).toBe(true);
    // The whole history has no subject to name.
    expect((await listHistory(mona)).subject).toBeNull();
  });

  it('remembers an answer to a request, with its dates and the person who answered', async () => {
    const [request] = await listWaiting(demo.karim);
    await answerLeave(demo.karim, request!.id, 'approved');
    const { entries } = await listHistory(mona, { subjectId: request!.person.id });
    expect(entries[0]).toMatchObject({
      event: 'leave.approved',
      actor: { nameEn: 'Karim Shawky' },
      details: { kind: request!.kind, start: request!.start, end: request!.end },
    });
  });

  it('remembers how many days an answered request had', async () => {
    const [request] = await listWaiting(mona);
    await answerLeave(mona, request!.id, 'declined');
    const { entries } = await listHistory(mona, { subjectId: request!.person.id });
    expect(entries[0]).toMatchObject({ event: 'leave.declined', details: { days: request!.days } });
  });

  it('gives the same answer for a stranger and for someone of another company', async () => {
    const other = (await findSession(await startDemo('other')))!;
    for (const subjectId of [other.scope.employeeId, '00000000-0000-4000-8000-000000000000']) {
      await expect(listHistory(mona, { subjectId })).rejects.toMatchObject(refused('notFound'));
    }
  });
});

describe('the day of an entry', () => {
  it('is the day on the wall in Cairo, not in the database', async () => {
    // Half past ten in the evening in London is already the next day in Cairo.
    await demo.db.insert(t.history).values(inOneCompany(1, () => new Date('2026-12-30T22:30:00Z')));
    expect((await listHistory(mona)).entries[0]).toMatchObject({
      day: '2026-12-31',
      at: '2026-12-30T22:30:00.000Z',
    });
  });
});
