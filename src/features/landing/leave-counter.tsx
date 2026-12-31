'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useRef, useState } from 'react';
import { addDays, daysInclusive, minDate, type IsoDate } from '@/domain/date';
import { countedDays, isWorkingDay, type WorkCalendar } from '@/domain/leave/request';
import { bestBreak, breakAround } from '@/domain/leave/stretch';
import { useFormat, useNameOf } from '@/i18n/client';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { RangeCalendar, type Range } from '@/ui/range-calendar';
import { LawLinks } from '../why/working-note';
import { bigTitle } from './big-title';

const FRIDAY_AND_SATURDAY = [5, 6];
/** Far enough to reach the next Eid, and not a whole year of plans. */
const LOOK_AHEAD = 180;
const MOST_LEAVE = 3;

interface Holiday {
  day: IsoDate;
  nameEn: string;
  nameAr: string;
}

/** Counts leave the way the app does. It opens on the break that gives the most rest for the fewest days. */
export function LeaveCounter({
  today,
  last,
  holidays,
}: {
  today: IsoDate;
  last: IsoDate;
  holidays: readonly Holiday[];
}) {
  const t = useTranslations('landing.leave');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  const { calendar, names, best } = useMemo(() => {
    const calendar: WorkCalendar = {
      restDays: FRIDAY_AND_SATURDAY,
      holidays: new Set(holidays.map((one) => one.day)),
    };
    const found = bestBreak(
      addDays(today, 1),
      minDate(addDays(today, LOOK_AHEAD), last),
      MOST_LEAVE,
      calendar,
    );
    // The free days around it are part of the choice, so the calendar shows where the rest comes from.
    const best: Range | null = found && { start: found.from, end: found.to };
    return { calendar, names: new Map(holidays.map((one) => [one.day, one])), best };
  }, [today, last, holidays]);

  const [range, setRange] = useState<Range | null>(best);
  // A new key opens the calendar on the month of the best break again.
  const [round, setRound] = useState(0);
  const answer = useRef<HTMLHeadingElement>(null);
  const counted = range ? countedDays('annual', range.start, range.end, calendar) : [];
  const { away, leave } = range ? breakAround(range.start, range.end, calendar) : { away: 0, leave: 0 };
  const days = (count: number) => tCommon('days', format.count(count));
  const isBest = range !== null && best !== null && range.start === best.start && range.end === best.end;

  return (
    <div className="grid items-start gap-x-14 gap-y-8 rail:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
      <div>
        <h2 ref={answer} tabIndex={-1} aria-live="polite" className={cx(bigTitle, 'rounded-tag')}>
          {leave === 0
            ? t('free', { away: days(away) })
            : t('title', { leave: days(leave), away: days(away) })}
        </h2>
        <p className="mt-3 max-w-xl text-lead text-muted">{t('about')}</p>
        {range && (
          <dl className="mt-6 max-w-md text-small">
            {(
              [
                [t('chosen'), format.range(range.start, range.end)],
                [t('you'), days(daysInclusive(range.start, range.end))],
                [t('notCounted'), days(daysInclusive(range.start, range.end) - leave)],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex justify-between gap-6 border-t border-line py-2">
                <dt>{label}</dt>
                <dd className="font-medium figures">{value}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-6 py-2 font-semibold closing-line">
              <dt>{t('counts')}</dt>
              <dd className="figures">{days(leave)}</dd>
            </div>
          </dl>
        )}
        <LawLinks ids={['labour.124']} />
        {best && !isBest && (
          <Button
            look="quiet"
            size="small"
            className="mt-5"
            onClick={() => {
              setRange(best);
              setRound(round + 1);
              // This button goes away. The answer above it is what someone wants to hear next.
              answer.current?.focus();
            }}
          >
            {t('best')}
          </Button>
        )}
      </div>
      <div className="rounded-card border border-line bg-surface p-3 sm:p-5">
        <RangeCalendar
          key={round}
          value={range}
          onChange={setRange}
          today={today}
          counted={new Set(counted)}
          markOf={(day) => {
            const holiday = names.get(day);
            return { free: !isWorkingDay(day, calendar), holiday: holiday && format.text(nameOf(holiday)) };
          }}
        />
        <p className="mt-3 text-note text-muted">{t('expected')}</p>
      </div>
    </div>
  );
}
