'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  addDays,
  addMonths,
  eachDay,
  firstDay,
  lastDay,
  monthOf,
  shiftMonth,
  weekday,
  type IsoDate,
  type YearMonth,
} from '@/domain/date';
import { useFormat } from '@/i18n/client';
import { cx } from './cx';
import { IconButton } from './icon-button';
import { useMedia } from './use-media';

export interface Range {
  start: IsoDate;
  end: IsoDate;
}

/** In Egypt a printed week starts on Saturday. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];
const placeInWeek = (day: IsoDate): number => WEEK.indexOf(weekday(day));

export interface DayMark {
  /** Not a working day, so it costs nothing. */
  free?: boolean;
  /** The name of a holiday. */
  holiday?: string;
  /** Already in another request. */
  taken?: boolean;
}

/**
 * Chooses the first and the last day of a period. One press is enough for a single day, which is what people
 * want most often, and a second press makes it longer.
 *
 * Days that count are filled, and days in between that are free anyway stay empty. So the calendar shows
 * where the number comes from before anyone asks.
 */
export function RangeCalendar({
  value,
  onChange,
  today,
  markOf,
  counted,
  endFor,
}: {
  value: Range | null;
  onChange: (value: Range) => void;
  today: IsoDate;
  markOf: (day: IsoDate) => DayMark;
  counted: ReadonlySet<IsoDate>;
  /** For leave whose length is fixed by law: the last day that belongs to a first day. */
  endFor?: (start: IsoDate) => IsoDate;
}) {
  const t = useTranslations('common');
  const format = useFormat();
  const root = useRef<HTMLDivElement>(null);
  const [month, setMonth] = useState<YearMonth>(monthOf(value?.start ?? today));
  const [cursor, setCursor] = useState<IsoDate>(value?.start ?? today);
  const [isOpenEnded, setOpenEnded] = useState(false);
  const moved = useRef(false);
  // The same width as the breakpoint `sm`.
  const isWide = useMedia('(width >= 40rem)');

  const choose = (day: IsoDate) => {
    setCursor(day);
    if (endFor) {
      onChange({ start: day, end: endFor(day) });
      return setOpenEnded(false);
    }
    if (isOpenEnded && value) {
      onChange(day < value.start ? { start: day, end: value.start } : { start: value.start, end: day });
      return setOpenEnded(false);
    }
    onChange({ start: day, end: day });
    setOpenEnded(true);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.target instanceof HTMLElement) || !event.target.dataset.day) return;
    // The day with the focus is where the arrows start. After paging, that is not the day that was chosen.
    const cursor = event.target.dataset.day as IsoDate;
    const forward = getComputedStyle(event.currentTarget).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    const place = placeInWeek(cursor);
    const target: Partial<Record<string, IsoDate>> = {
      ArrowRight: addDays(cursor, forward === 'ArrowRight' ? 1 : -1),
      ArrowLeft: addDays(cursor, forward === 'ArrowLeft' ? 1 : -1),
      ArrowDown: addDays(cursor, 7),
      ArrowUp: addDays(cursor, -7),
      Home: addDays(cursor, -place),
      End: addDays(cursor, 6 - place),
      PageDown: addMonths(cursor, 1),
      PageUp: addMonths(cursor, -1),
    };
    const next = target[event.key];
    if (!next) return;
    event.preventDefault();
    moved.current = true;
    setCursor(next);
    if (monthOf(next) < month || monthOf(next) > shiftMonth(month, 1)) setMonth(monthOf(next));
  };

  useEffect(() => {
    if (!moved.current) return;
    const button = root.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`);
    // A phone shows only the first of the two months.
    if (button && button.offsetParent === null) return setMonth(monthOf(cursor));
    moved.current = false;
    button?.focus();
  }, [cursor, month]);

  // Both months are drawn, and a phone hides the second one. What is said about them follows what is seen.
  const drawn = [month, shiftMonth(month, 1)];
  const shown = isWide ? drawn : [month];
  // Someone who pages with the buttons leaves the cursor behind. Then the first day takes its place.
  const tabStop = shown.includes(monthOf(cursor)) ? cursor : firstDay(month);

  return (
    <div ref={root} onKeyDown={onKeyDown} className="relative">
      <div className="absolute inset-x-0 top-0 flex justify-between">
        <IconButton icon="back" label={t('previousMonth')} onClick={() => setMonth(shiftMonth(month, -1))} />
        <IconButton icon="next" label={t('nextMonth')} onClick={() => setMonth(shiftMonth(month, 1))} />
      </div>
      <div className="grid items-start gap-x-8 sm:grid-cols-2">
        {drawn.map((one, index) => (
          <Month
            key={index}
            className={index === 1 ? 'max-sm:hidden' : undefined}
            month={one}
            {...{ value, today, markOf, counted, tabStop }}
            onChoose={choose}
          />
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {format.list(shown.map((one) => format.month(one)))}
      </p>
      <Legend months={shown} markOf={markOf} />
    </div>
  );
}

/** Names the marks that are on the screen right now, and nothing else. */
function Legend({ months, markOf }: { months: readonly YearMonth[]; markOf: (day: IsoDate) => DayMark }) {
  const t = useTranslations('common');
  const format = useFormat();
  const days = months.flatMap((month) => eachDay(firstDay(month), lastDay(month)));
  const holidays: { name: string; from: IsoDate; to: IsoDate }[] = [];
  for (const day of days) {
    const { holiday } = markOf(day);
    const last = holidays.at(-1);
    // The three days of Eid are one holiday, and not three.
    if (holiday && last?.name === holiday && addDays(last.to, 1) === day) last.to = day;
    else if (holiday) holidays.push({ name: holiday, from: day, to: day });
  }
  const isTaken = days.some((day) => markOf(day).taken);
  if (holidays.length === 0 && !isTaken) return null;
  return (
    <ul
      aria-hidden="true"
      className="mt-2 flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-3 text-note text-muted"
    >
      {holidays.map((holiday) => (
        <li key={holiday.from} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-current" />
          {format.range(holiday.from, holiday.to)}: {holiday.name}
        </li>
      ))}
      {isTaken && (
        <li className="flex items-center gap-2">
          <span className="h-[3px] w-4 rounded-full bg-current opacity-60" />
          {t('dayTaken')}
        </li>
      )}
    </ul>
  );
}

function Month({
  month,
  value,
  today,
  markOf,
  counted,
  tabStop,
  onChoose,
  className,
}: {
  month: YearMonth;
  value: Range | null;
  today: IsoDate;
  markOf: (day: IsoDate) => DayMark;
  counted: ReadonlySet<IsoDate>;
  tabStop: IsoDate;
  onChoose: (day: IsoDate) => void;
  className?: string;
}) {
  const format = useFormat();
  const days = eachDay(firstDay(month), lastDay(month));
  const lead = placeInWeek(firstDay(month));
  const weeks = Math.ceil((lead + days.length) / 7);
  return (
    <table
      className={cx('w-full table-fixed border-separate border-spacing-x-0 border-spacing-y-1', className)}
    >
      <caption className="h-10 text-center leading-10 font-semibold">{format.month(month)}</caption>
      <thead>
        <tr>
          {WEEK.map((day) => (
            <th key={day} scope="col" className="h-8 text-note font-normal text-muted">
              <abbr title={format.weekdayName(day)} className="no-underline">
                {format.weekdayName(day, 'narrow')}
              </abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {Array.from({ length: weeks }, (_, week) => (
          <tr key={week}>
            {WEEK.map((_, place) => {
              const day = days[week * 7 + place - lead];
              return (
                <td key={place} className="p-0">
                  {day && (
                    <Day
                      day={day}
                      mark={markOf(day)}
                      isToday={day === today}
                      isCounted={counted.has(day)}
                      isIn={value !== null && day >= value.start && day <= value.end}
                      isFirst={day === value?.start || place === 0}
                      isLast={day === value?.end || place === 6}
                      isEnd={day === value?.start || day === value?.end}
                      tabIndex={day === tabStop ? 0 : -1}
                      onChoose={onChoose}
                    />
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Day({
  day,
  mark,
  isToday,
  isCounted,
  isIn,
  isFirst,
  isLast,
  isEnd,
  tabIndex,
  onChoose,
}: {
  day: IsoDate;
  mark: DayMark;
  isToday: boolean;
  isCounted: boolean;
  isIn: boolean;
  isFirst: boolean;
  isLast: boolean;
  isEnd: boolean;
  tabIndex: number;
  onChoose: (day: IsoDate) => void;
}) {
  const t = useTranslations('common');
  const format = useFormat();
  const label = format.join([
    format.date(day, 'weekday'),
    isToday ? t('today') : '',
    mark.holiday ?? (mark.free ? t('dayOff') : ''),
    mark.taken ? t('dayTaken') : '',
  ]);
  return (
    <button
      type="button"
      data-day={day}
      tabIndex={tabIndex}
      aria-label={label}
      aria-pressed={isIn}
      title={mark.holiday}
      onClick={() => onChoose(day)}
      className={cx(
        'group relative grid h-11 w-full place-items-center tabular-nums focus-visible:z-10 focus-visible:rounded-tag',
        // The free days inside the period are held together by two thin lines.
        isIn && !isCounted && 'border-y border-ink/35',
        isIn && !isCounted && isFirst && 'rounded-s-control border-s',
        isIn && !isCounted && isLast && 'rounded-e-control border-e',
        isIn && isCounted && 'bg-ink font-semibold text-canvas',
        isIn && isCounted && isFirst && 'rounded-s-control',
        isIn && isCounted && isLast && 'rounded-e-control',
        !isIn && 'rounded-control hover:bg-ink/7',
        !isIn && (mark.free || mark.holiday) && 'text-muted',
        !isIn && !mark.free && !mark.holiday && 'font-medium',
        isEnd && 'focus-visible:outline-offset-4',
      )}
    >
      <span className={cx('grid size-7 place-items-center rounded-tag', isToday && 'ring-1 ring-current')}>
        {format.number(Number(day.slice(8)))}
      </span>
      {(mark.holiday || mark.taken) && (
        <span
          aria-hidden="true"
          className={cx(
            'absolute bottom-1.5 bg-current',
            mark.taken ? 'h-[3px] w-5 rounded-full opacity-60' : 'size-1 rounded-full',
          )}
        />
      )}
    </button>
  );
}
