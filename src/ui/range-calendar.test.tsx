import { act, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { addDays, eachDay, type IsoDate } from '@/domain/date';
import { createFormat } from '@/i18n/format';
import type { Locale } from '@/i18n/routing';
import { show } from '../../tests/render';
import { RangeCalendar, type DayMark, type Range } from './range-calendar';

/* Today is Wednesday 30 December 2026. December and January are on the screen. */
const today: IsoDate = '2026-12-30';

function Calendar({
  onValue,
  ...rest
}: {
  onValue?: (value: Range) => void;
  endFor?: (start: IsoDate) => IsoDate;
  markOf?: (day: IsoDate) => DayMark;
}) {
  const [value, setValue] = useState<Range | null>(null);
  return (
    <RangeCalendar
      value={value}
      today={today}
      markOf={() => ({})}
      counted={new Set(value ? eachDay(value.start, value.end) : [])}
      {...rest}
      onChange={(next) => {
        setValue(next);
        onValue?.(next);
      }}
    />
  );
}

/** Finds a day by the name that a screen reader says. */
const day = (date: IsoDate, locale: Locale = 'en') => {
  const name = createFormat(locale, locale === 'ar' ? 'arab' : 'latn').date(date, 'weekday');
  return screen.getByLabelText((label) => label.startsWith(name));
};
const chosen = () => screen.getAllByRole('button', { pressed: true }).length;

describe('choosing a period', () => {
  it('takes one press for one day, and a second one to make it longer', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Calendar onValue={onValue} />);
    await user.click(day('2027-01-04'));
    expect(onValue).toHaveBeenLastCalledWith({ start: '2027-01-04', end: '2027-01-04' });
    await user.click(day('2027-01-06'));
    expect(onValue).toHaveBeenLastCalledWith({ start: '2027-01-04', end: '2027-01-06' });
    expect(chosen()).toBe(3);
    // The third press starts again.
    await user.click(day('2027-01-12'));
    expect(onValue).toHaveBeenLastCalledWith({ start: '2027-01-12', end: '2027-01-12' });
  });

  it('may go backwards, and across the end of a year', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Calendar onValue={onValue} />);
    await user.click(day('2027-01-03'));
    await user.click(day('2026-12-29'));
    expect(onValue).toHaveBeenLastCalledWith({ start: '2026-12-29', end: '2027-01-03' });
  });

  it('needs only the first day when the law sets the length', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Calendar onValue={onValue} endFor={(start) => addDays(start, 9)} />);
    await user.click(day('2027-01-04'));
    expect(onValue).toHaveBeenLastCalledWith({ start: '2027-01-04', end: '2027-01-13' });
    await user.click(day('2027-01-05'));
    expect(onValue).toHaveBeenLastCalledWith({ start: '2027-01-05', end: '2027-01-14' });
  });
});

describe('the calendar with a keyboard', () => {
  it('is one stop for Tab after its two buttons, and starts at today', async () => {
    const { user } = await show(<Calendar />);
    await user.tab();
    expect(screen.getByRole('button', { name: 'Previous month' })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(day(today)).toHaveFocus();
    await user.tab();
    expect(document.body).toHaveFocus();
  });

  it.each([
    ['en', 'ArrowRight', 'ArrowLeft'],
    ['ar', 'ArrowLeft', 'ArrowRight'],
  ] as const)('moves the way the reader reads (%s)', async (locale, forward, back) => {
    const { user } = await show(<Calendar />, { locale });
    await user.click(day('2027-01-04', locale));
    await user.keyboard(`{${forward}}`);
    expect(day('2027-01-05', locale)).toHaveFocus();
    await user.keyboard(`{${back}}{${back}}`);
    expect(day('2027-01-03', locale)).toHaveFocus();
    // Up and down are the same in both.
    await user.keyboard('{ArrowDown}');
    expect(day('2027-01-10', locale)).toHaveFocus();
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(day('2026-12-27', locale)).toHaveFocus();
  });

  it('knows that a week in Egypt goes from Saturday to Friday', async () => {
    const { user } = await show(<Calendar />);
    await user.click(day('2027-01-05'));
    await user.keyboard('{Home}');
    expect(day('2027-01-02')).toHaveFocus();
    await user.keyboard('{Home}{End}');
    expect(day('2027-01-08')).toHaveFocus();
  });

  it('chooses with Enter and with Space', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Calendar onValue={onValue} />);
    await user.tab();
    await user.tab();
    await user.tab();
    await user.keyboard('{Enter}{ArrowRight}{ArrowRight} ');
    expect(onValue).toHaveBeenLastCalledWith({ start: '2026-12-30', end: '2027-01-01' });
  });

  it('brings a month that is not on the screen, and keeps the focus on the day', async () => {
    const { user } = await show(<Calendar />);
    await user.click(day('2027-01-31'));
    await user.keyboard('{ArrowRight}');
    expect(day('2027-02-01')).toHaveFocus();
    // From the 31st of a month to the last day of a shorter one.
    await user.keyboard('{ArrowLeft}{PageDown}');
    expect(day('2027-02-28')).toHaveFocus();
    await user.keyboard('{PageUp}{PageUp}{PageUp}');
    expect(day('2026-11-28')).toHaveFocus();
    expect(screen.getAllByRole('table')[0]).toHaveAccessibleName('November 2026');
  });

  it('goes on from the day that has the focus, also after turning the pages', async () => {
    const { user } = await show(<Calendar />);
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    act(() => day('2027-02-01').focus());
    await user.keyboard('{ArrowDown}');
    expect(day('2027-02-08')).toHaveFocus();
  });

  it('stops on a phone at the month that is seen, and speaks of that one only', async () => {
    const markOf = (date: IsoDate): DayMark => (date === '2027-01-07' ? { holiday: 'Christmas' } : {});
    const { user } = await show(<Calendar markOf={markOf} />, { wide: false });
    expect(screen.queryByText(/Christmas/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByText(/Christmas/)).toBeInTheDocument();
    // The calendar opened on 30 December. That day is no longer drawn, so January takes the focus.
    await user.tab();
    expect(day('2027-01-01')).toHaveFocus();
  });

  it('can still be reached after someone turned the pages with the mouse', async () => {
    const { user } = await show(<Calendar />);
    const next = screen.getByRole('button', { name: 'Next month' });
    await user.click(next);
    await user.click(next);
    await user.tab();
    expect(day('2027-02-01')).toHaveFocus();
  });
});

describe('what the calendar says about a day', () => {
  const marks: Partial<Record<IsoDate, DayMark>> = {
    '2027-01-01': { free: true },
    '2027-01-05': { taken: true },
    '2027-01-07': { free: true, holiday: 'Christmas' },
  };

  it('tells a screen reader what the eye sees', async () => {
    await show(<Calendar markOf={(date) => marks[date] ?? {}} />);
    expect(day(today)).toHaveAccessibleName(/today$/i);
    expect(day('2027-01-01')).toHaveAccessibleName(/day off$/);
    expect(day('2027-01-05')).toHaveAccessibleName(/already in a request$/);
    // The name of the holiday says enough.
    expect(day('2027-01-07')).toHaveAccessibleName(/Christmas$/);
    expect(day('2027-01-07')).not.toHaveAccessibleName(/day off/);
  });

  it('explains only the marks that are on the screen', async () => {
    const { user } = await show(<Calendar markOf={(date) => marks[date] ?? {}} />);
    const legend = screen.getByRole('list', { hidden: true });
    expect(within(legend).getAllByRole('listitem', { hidden: true })).toHaveLength(2);
    expect(legend).toHaveTextContent('Christmas');
    const next = screen.getByRole('button', { name: 'Next month' });
    await user.click(next);
    await user.click(next);
    expect(screen.queryByRole('list', { hidden: true })).toBeNull();
  });
});
