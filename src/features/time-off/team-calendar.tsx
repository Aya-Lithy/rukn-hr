'use client';

import { useTranslations } from 'next-intl';
import { Fragment, useState, type ReactNode } from 'react';
import {
  eachDay,
  firstDay,
  lastDay,
  maxDate,
  minDate,
  monthOf,
  shiftMonth,
  weekday,
  type IsoDate,
} from '@/domain/date';
import { isWorkingDay } from '@/domain/leave/request';
import { stretchesOf, type Stretch } from '@/domain/leave/stretch';
import { useFormat, useNameOf } from '@/i18n/client';
import { Link } from '@/i18n/navigation';
import type { TeamCalendar as Data } from '@/server/leave/queries';
import { Card } from '@/ui/card';
import { cx } from '@/ui/cx';
import { Checkbox } from '@/ui/field';
import { GlanceMark, GlanceWindow, useGlance, type GlanceHandle } from '@/ui/glance';
import { Icon } from '@/ui/icon';
import { KindMark, leaveLook } from './kind-mark';
import { LeaveLegend } from './year-chart';

type Row = Data['departments'][number]['people'][number] & { stretches: Stretch[] };

/**
 * Who is away in one month. A wide screen gets a grid, where gaps and clashes show at once. A phone gets the
 * same facts as a list, because 31 columns do not fit under a thumb.
 */
export function TeamCalendar({
  calendar,
  hrefOf,
}: {
  calendar: Data;
  hrefOf: { before: string; after: string; now: string | null };
}) {
  const t = useTranslations('timeOff.calendar');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  const glance = useGlance();
  const [everyone, setEveryone] = useState(false);
  const { month, restDays, holidays } = calendar;
  // A leave can go on after this month, so its length needs the holidays of the other months too.
  const work = { restDays, holidays: new Set(calendar.daysOff) };

  const departments = calendar.departments
    .map((department) => ({
      ...department,
      people: department.people
        .map((row): Row => ({
          ...row,
          stretches: stretchesOf(row.days, work).filter(
            (one) => one.from <= lastDay(month) && one.to >= firstDay(month),
          ),
        }))
        .filter((row) => everyone || row.stretches.length > 0),
    }))
    .filter((department) => department.people.length > 0);
  const marks = calendar.departments.flatMap((department) =>
    department.people.flatMap((row) => row.days.filter((day) => monthOf(day.day) === month)),
  );
  const monthName = format.month(month);

  return (
    <Card aria-labelledby="calendar">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 pt-4 pb-3 sm:px-6">
        <h2 id="calendar" className="me-auto voice text-heading">
          {marks.length > 0 ? t('title', { month: monthName }) : t('nobody', { month: monthName })}
        </h2>
        <div className="-me-2 flex items-center">
          {hrefOf.now && (
            <Link
              href={hrefOf.now}
              scroll={false}
              className="rounded-control px-3 py-1.5 text-small font-medium hover:bg-ink/7"
            >
              {tCommon('today')}
            </Link>
          )}
          <MonthLink
            href={hrefOf.before}
            label={`${tCommon('previousMonth')}: ${format.month(shiftMonth(month, -1))}`}
            icon="back"
          />
          <MonthLink
            href={hrefOf.after}
            label={`${tCommon('nextMonth')}: ${format.month(shiftMonth(month, 1))}`}
            icon="next"
          />
        </div>
      </div>

      {departments.length > 0 && (
        <>
          <div className="overflow-x-auto max-sm:hidden">
            <Grid calendar={calendar} departments={departments} glance={glance} />
          </div>
          <List departments={departments} />
        </>
      )}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-line px-5 py-3 text-note text-muted sm:px-6">
        <LeaveLegend days={marks} />
        {holidays.length > 0 && (
          <span>
            <Icon name="calendar" className="me-1 inline size-4 align-[-0.2em]" />
            {format.list(
              holidays.map((holiday) =>
                format.text(`${nameOf(holiday)} (${format.date(holiday.day, 'day')})`),
              ),
            )}
          </span>
        )}
        <span className="ms-auto max-sm:hidden">
          <Checkbox
            label={<span className="text-small font-normal">{t('everyone')}</span>}
            checked={everyone}
            onChange={setEveryone}
          />
        </span>
      </div>
      <GlanceWindow handle={glance} />
    </Card>
  );
}

function MonthLink({ href, label, icon }: { href: string; label: string; icon: 'back' | 'next' }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={label}
      title={label}
      className="grid size-10 place-items-center rounded-control text-muted transition-colors hover:bg-ink/7 hover:text-ink"
    >
      <Icon name={icon} />
    </Link>
  );
}

function useStory(): (stretch: Stretch) => { what: string; when: string } {
  const t = useTranslations('timeOff.calendar');
  const tLeave = useTranslations('leave');
  const tCommon = useTranslations('common');
  const format = useFormat();
  return (stretch) => ({
    what: format.join([tLeave(`kinds.${stretch.kind ?? 'away'}`), stretch.approved ? '' : t('waiting')]),
    when: format.join([format.range(stretch.from, stretch.to), tCommon('days', format.count(stretch.days))]),
  });
}

interface Department {
  id: string | null;
  nameEn: string;
  nameAr: string;
  people: Row[];
}

function Grid({
  calendar,
  departments,
  glance,
}: {
  calendar: Data;
  departments: readonly Department[];
  glance: GlanceHandle;
}) {
  const t = useTranslations('timeOff.calendar');
  const format = useFormat();
  const nameOf = useNameOf();
  const { month, today, restDays, holidays } = calendar;
  const days = eachDay(firstDay(month), lastDay(month));
  const holidayOn = new Map(holidays.map((holiday) => [holiday.day, holiday]));
  const work = { restDays, holidays: new Set(holidayOn.keys()) };
  const awayOn = Map.groupBy(
    calendar.departments.flatMap((department) =>
      department.people.flatMap((row) => row.days.filter((day) => day.approved)),
    ),
    (day) => day.day,
  );
  const shade = (day: IsoDate) =>
    cx(
      'border-s border-line/70 p-0',
      !isWorkingDay(day, work) && 'bg-ink/5',
      day === today && 'border-s-2 border-s-ink',
    );

  return (
    <table className="w-full min-w-[50rem] table-fixed border-collapse">
      <caption className="sr-only">{t('title', { month: format.month(month) })}</caption>
      <thead>
        <tr className="border-y border-line">
          <th scope="col" className="sticky start-0 z-10 w-44 bg-surface ps-5 text-start sm:ps-6">
            <span className="sr-only">{t('name')}</span>
          </th>
          {days.map((day) => {
            const holiday = holidayOn.get(day);
            const label = format.join([
              format.date(day, 'weekday'),
              holiday ? format.text(nameOf(holiday)) : '',
            ]);
            return (
              <th
                key={day}
                scope="col"
                aria-label={label}
                title={holiday && label}
                className={cx(shade(day), 'py-1 text-center text-note leading-tight font-normal')}
              >
                <span className="block text-[0.6875rem] text-muted">
                  {format.weekdayName(weekday(day), 'narrow')}
                </span>
                <span
                  className={cx(
                    'mx-auto grid h-5 min-w-5 place-items-center rounded-tag tabular-nums',
                    day === today
                      ? 'bg-ink font-semibold text-canvas'
                      : isWorkingDay(day, work)
                        ? 'text-ink'
                        : 'text-muted',
                  )}
                >
                  {format.number(Number(day.slice(8)))}
                </span>
                <span
                  aria-hidden="true"
                  className={cx('mx-auto block size-1 rounded-full', holiday && 'bg-ink')}
                />
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        {departments.map((department) => (
          <Fragment key={department.id ?? 'none'}>
            {department.id && (
              <tr className="border-b border-line">
                <th
                  scope="rowgroup"
                  colSpan={days.length + 1}
                  className="ps-5 pt-3 pb-1 text-start text-note font-medium text-muted sm:ps-6"
                >
                  {nameOf(department)}
                </th>
              </tr>
            )}
            {department.people.map((row) => (
              <tr key={row.person.id} className="group border-b border-line hover:bg-canvas/60">
                <th
                  scope="row"
                  className="sticky start-0 z-10 truncate bg-surface py-1 ps-5 pe-2 text-start text-small font-medium sm:ps-6"
                >
                  <Link href={`/people/${row.person.id}`} className="underline-offset-4 hover:underline">
                    {nameOf(row.person)}
                  </Link>
                </th>
                <Cells row={row} days={days} shade={shade} glance={glance} />
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th
            scope="row"
            className="sticky start-0 z-10 bg-surface py-2 ps-5 text-start text-note font-medium text-muted sm:ps-6"
          >
            {t('away')}
          </th>
          {days.map((day) => {
            const count = isWorkingDay(day, work) ? (awayOn.get(day)?.length ?? 0) : 0;
            return (
              <td
                key={day}
                className={cx(
                  shade(day),
                  'py-2 text-center text-note tabular-nums',
                  count > 2 ? 'font-semibold' : 'text-muted',
                )}
              >
                {count > 0 && format.number(count)}
              </td>
            );
          })}
        </tr>
      </tfoot>
    </table>
  );
}

/** One row. A stretch of leave is one cell over several days, so it reads as one thing. */
function Cells({
  row,
  days,
  shade,
  glance,
}: {
  row: Row;
  days: readonly IsoDate[];
  shade: (day: IsoDate) => string;
  glance: GlanceHandle;
}) {
  const format = useFormat();
  const nameOf = useNameOf();
  const story = useStory();
  const cells: ReactNode[] = [];
  let index = 0;
  while (index < days.length) {
    const day = days[index]!;
    const stretch = row.stretches.find((one) => maxDate(one.from, days[0]!) === day);
    if (!stretch) {
      cells.push(<td key={day} className={shade(day)} />);
      index += 1;
      continue;
    }
    const end = minDate(stretch.to, days.at(-1)!);
    const span = eachDay(day, end).length;
    const { what, when } = story(stretch);
    cells.push(
      <td key={day} colSpan={span} className={cx(shade(day), 'bg-transparent')}>
        <GlanceMark
          handle={glance}
          label={format.join([nameOf(row.person), what, when])}
          details={
            <>
              <p className="font-semibold">{nameOf(row.person)}</p>
              <p className="flex items-center gap-2">
                <KindMark kind={stretch.kind} approved={stretch.approved} />
                {what}
              </p>
              <p className="text-muted">{when}</p>
            </>
          }
          className={cx(
            'group/bar flex h-9 w-full items-center',
            stretch.from === day && 'ps-0.5',
            stretch.to === end && 'pe-0.5',
          )}
        >
          <span
            className={cx(
              'block h-5 w-full rounded-[4px] transition-opacity group-hover/bar:opacity-85 forced-colors:bg-[CanvasText]',
              leaveLook(stretch.kind, stretch.approved),
              // An open edge says that it goes on in the next month.
              stretch.from < day && 'rounded-s-none border-s-0',
              stretch.to > end && 'rounded-e-none border-e-0',
            )}
          />
        </GlanceMark>
      </td>,
    );
    index += span;
  }
  return cells;
}

function List({ departments }: { departments: readonly Department[] }) {
  const nameOf = useNameOf();
  const story = useStory();
  return (
    <ul className="divide-y divide-line border-t border-line sm:hidden">
      {departments
        .flatMap((department) => department.people)
        .map((row) => (
          <li key={row.person.id} className="px-5 py-3">
            <p className="font-medium">{nameOf(row.person)}</p>
            {row.stretches.map((stretch) => {
              const { what, when } = story(stretch);
              return (
                <p key={stretch.from} className="flex items-baseline gap-2 text-small text-muted">
                  <KindMark kind={stretch.kind} approved={stretch.approved} />
                  <span>
                    {what}
                    <span className="block">{when}</span>
                  </span>
                </p>
              );
            })}
          </li>
        ))}
    </ul>
  );
}
