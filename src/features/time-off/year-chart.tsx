'use client';

import { useTranslations } from 'next-intl';
import { lastDay, monthOf, type YearMonth } from '@/domain/date';
import { stretchesOf, type DayOff } from '@/domain/leave/stretch';
import { useFormat } from '@/i18n/client';
import type { PersonYear } from '@/server/home/queries';
import { cx } from '@/ui/cx';
import { GlanceMark, GlanceWindow, useGlance } from '@/ui/glance';
import { KindMark, leaveLook } from './kind-mark';

/** One person's year. Every square is one day off, standing on its month. */
export function YearChart({ year }: { year: PersonYear }) {
  const t = useTranslations('timeOff');
  const tCommon = useTranslations('common');
  const tLeave = useTranslations('leave');
  const format = useFormat();
  const glance = useGlance();
  const months = Array.from(
    { length: 12 },
    (_, index) => `${year.year}-${String(index + 1).padStart(2, '0')}` as YearMonth,
  );
  const now = monthOf(year.today);
  const calendar = {
    restDays: year.restDays,
    holidays: new Set(year.holidays.map((holiday) => holiday.day)),
  };

  return (
    <figure>
      <ol className="grid grid-cols-12 items-end gap-x-1 sm:gap-x-1.5">
        {months.map((month) => {
          const days = year.days.filter((day) => monthOf(day.day) === month);
          const parts = stretchesOf(days, calendar);
          const name = format.monthName(month);
          const text = parts.map((part) =>
            format.join([
              tLeave(`kinds.${part.kind ?? 'away'}`),
              format.range(part.from, part.to),
              tCommon('days', format.count(part.days)),
            ]),
          );
          const squares = (
            <span className="flex w-full flex-row flex-wrap-reverse content-start justify-center gap-0.5 px-px pb-1.5">
              {days.map((day) => (
                <span
                  key={day.day}
                  className={cx(
                    'size-2.5 rounded-[2px] sm:size-3 sm:rounded-[3px] forced-colors:bg-[CanvasText]',
                    leaveLook(day.kind, day.approved),
                  )}
                />
              ))}
            </span>
          );
          return (
            <li key={month} className={cx('min-w-0', lastDay(month) < year.hireDate && 'opacity-40')}>
              {days.length === 0 ? (
                <span className="block min-h-8" />
              ) : (
                <GlanceMark
                  handle={glance}
                  label={`${name}: ${text.join('. ')}`}
                  className="flex min-h-8 w-full items-end rounded-tag text-start transition-colors hover:bg-ink/5 data-popup-open:bg-ink/7"
                  details={
                    <div>
                      <p className="mb-1 font-semibold">{name}</p>
                      <ul className="grid gap-1">
                        {parts.map((part) => (
                          <li key={part.from} className="flex items-baseline gap-2">
                            <KindMark kind={part.kind} approved={part.approved} />
                            <span>
                              {tLeave(`kinds.${part.kind ?? 'away'}`)}
                              <span className="block text-muted">
                                {format.range(part.from, part.to)} ({tCommon('days', format.count(part.days))}
                                )
                              </span>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  }
                >
                  {squares}
                </GlanceMark>
              )}
              <span
                aria-hidden="true"
                className={cx(
                  'block truncate border-t pt-1 text-center text-[0.75rem] leading-tight',
                  month === now
                    ? 'border-t-2 border-ink font-semibold text-ink'
                    : 'border-control/60 text-muted',
                )}
              >
                <span className="sm:hidden">{format.number(Number(month.slice(5)))}</span>
                <span className="max-sm:hidden">{format.monthName(month, 'short')}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-note text-muted">
        {year.days.length === 0 ? (
          t('year.none', { year: format.text(String(year.year)) })
        ) : (
          <>
            <span>{t('year.square')}</span>
            <LeaveLegend days={year.days} />
          </>
        )}
      </figcaption>
      <GlanceWindow handle={glance} />
    </figure>
  );
}

/** Explains only the marks that are really there. */
export function LeaveLegend({ days }: { days: readonly DayOff[] }) {
  const t = useTranslations('timeOff.calendar');
  const has = (test: (look: string) => boolean) =>
    days.some((day) => test(leaveLook(day.kind, day.approved)));
  return (
    <>
      {has((look) => look.includes('border-balance')) && (
        <span className="inline-flex items-center gap-1.5">
          <KindMark kind="annual" />
          {t('balance')}
        </span>
      )}
      {has((look) => look.includes('border-other')) && (
        <span className="inline-flex items-center gap-1.5">
          <KindMark kind="sick" />
          {t('other')}
        </span>
      )}
      {days.some((day) => day.kind === null) && (
        <span className="inline-flex items-center gap-1.5">
          <KindMark kind={null} />
          {t('colleague')}
        </span>
      )}
      {days.some((day) => !day.approved) && (
        <span className="inline-flex items-center gap-1.5">
          <KindMark kind={days.some((day) => day.kind === null) ? null : 'annual'} approved={false} />
          {t('waiting')}
        </span>
      )}
    </>
  );
}
