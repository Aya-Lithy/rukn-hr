'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { IsoDate } from '@/domain/date';
import { useFormat, useJobOf, useNameOf } from '@/i18n/client';
import { Link } from '@/i18n/navigation';
import { matches } from '@/i18n/search';
import type { Department, PersonRow } from '@/server/people/queries';
import { Card } from '@/ui/card';
import { Segmented, SearchField } from '@/ui/segmented';
import { Head, NumberCell, rowStyle, Table } from '@/ui/table';
import { PersonState } from './person-state';

type View = 'all' | 'away' | 'left';

/** Everyone, team by team. HR also sees the first day and the pay. */
export function PeopleTable({
  people,
  departments,
  today,
  isHr,
}: {
  people: readonly PersonRow[];
  departments: readonly Department[];
  today: IsoDate;
  isHr: boolean;
}) {
  const t = useTranslations('people');
  const format = useFormat();
  const nameOf = useNameOf();
  const [view, setView] = useState<View>('all');
  const [text, setText] = useState('');

  const hasLeft = (person: PersonRow) => person.endDate !== null && person.endDate < today;
  const lists: Record<View, PersonRow[]> = {
    all: people.filter((person) => !hasLeft(person)),
    away: people.filter((person) => person.away && !hasLeft(person)),
    left: people.filter(hasLeft),
  };
  const shown = lists[view].filter(
    (person) =>
      !text.trim() ||
      matches(text, [
        person.nameEn,
        person.nameAr,
        person.jobEn,
        person.jobAr,
        person.department?.nameEn ?? '',
        person.department?.nameAr ?? '',
      ]),
  );
  const groups = [...departments, null].flatMap((department) => {
    const members = shown.filter((person) => (person.department?.id ?? null) === (department?.id ?? null));
    return members.length > 0
      ? [{ id: department?.id ?? 'none', name: department ? nameOf(department) : t('noTeam'), members }]
      : [];
  });
  const options = (['all', 'away', 'left'] as const).filter((one) => one === 'all' || lists[one].length > 0);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3 sm:px-6">
        <Segmented
          label={t('view')}
          value={view}
          onChange={setView}
          options={options.map((one) => ({
            value: one,
            label: t(`views.${one}`),
            count: format.number(lists[one].length),
          }))}
        />
        <SearchField label={t('find')} value={text} onChange={setText} />
      </div>
      {groups.length === 0 ? (
        <p role="status" className="border-t border-line px-5 py-8 text-muted sm:px-6">
          {text.trim() ? t('nothing', { text: text.trim() }) : view !== 'all' && t(`empty.${view}`)}
        </p>
      ) : (
        <Table>
          <caption className="sr-only">{t('title')}</caption>
          <thead className="sr-only">
            <tr>
              <Head>{t('columns.person')}</Head>
              <Head>{t('columns.state')}</Head>
              {isHr && <Head>{t('columns.since')}</Head>}
              {isHr && <Head end>{t('columns.pay')}</Head>}
            </tr>
          </thead>
          {groups.map((group) => (
            <Team key={group.id} name={group.name} members={group.members} today={today} isHr={isHr} />
          ))}
        </Table>
      )}
    </Card>
  );
}

function Team({
  name,
  members,
  today,
  isHr,
}: {
  name: string;
  members: readonly PersonRow[];
  today: IsoDate;
  isHr: boolean;
}) {
  const t = useTranslations('people');
  const format = useFormat();
  const nameOf = useNameOf();
  const jobOf = useJobOf();
  return (
    <tbody className="divide-y divide-line border-t border-line">
      <tr className="bg-canvas/50">
        <th scope="rowgroup" className="py-2 text-start text-small font-semibold">
          {name} <span className="ms-1 font-normal text-muted">{format.number(members.length)}</span>
        </th>
        <td className="max-sm:hidden" />
        {/* The names of the columns stand once, over the first numbers they belong to. */}
        {isHr && (
          <>
            <td aria-hidden="true" className="text-note text-muted max-sm:hidden">
              {t('columns.since')}
            </td>
            <td aria-hidden="true" className="text-end text-note text-muted">
              {t('columns.pay')}
            </td>
          </>
        )}
      </tr>
      {members.map((person) => (
        <tr key={person.id} className={rowStyle}>
          <th scope="row" className="py-2.5 text-start font-normal">
            <Link
              href={`/people/${person.id}`}
              className="font-medium underline-offset-4 group-hover:underline"
            >
              {nameOf(person)}
            </Link>
            <span className="block text-note text-muted">{jobOf(person)}</span>
            <span className="mt-1 block empty:hidden sm:hidden">
              <PersonState person={person} today={today} />
            </span>
          </th>
          <td className="py-2.5 max-sm:hidden">
            <PersonState person={person} today={today} />
          </td>
          {isHr && (
            <td className="py-2.5 text-small whitespace-nowrap text-muted max-sm:hidden">
              {format.date(person.hireDate, 'short')}
            </td>
          )}
          {isHr && <NumberCell>{person.pay !== null && format.pounds(person.pay)}</NumberCell>}
        </tr>
      ))}
    </tbody>
  );
}
