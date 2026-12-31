import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { IsoDate } from '@/domain/date';
import { egp, type Money } from '@/domain/money';
import { show } from '../../tests/render';
import { DateField, MoneyField, noDate, NumberField, partsFrom, readDate, type DateParts } from './field';

const box = (name: string | RegExp) => screen.getByRole<HTMLInputElement>('textbox', { name });

describe('an amount', () => {
  function Pay({ start = null, onValue }: { start?: Money | null; onValue: (value: Money | null) => void }) {
    const [value, setValue] = useState<Money | null>(start);
    return (
      <MoneyField
        label="Basic pay"
        value={value}
        onChange={(next) => {
          setValue(next);
          onValue(next);
        }}
      />
    );
  }

  it('is read while it is typed, and tidied up when the person moves on', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Pay onValue={onValue} />);
    await user.type(box('Basic pay'), '12500.5');
    expect(onValue).toHaveBeenLastCalledWith(egp(12_500.5));
    // Nothing jumps under the fingers.
    expect(box('Basic pay')).toHaveValue('12500.5');
    await user.tab();
    expect(box('Basic pay')).toHaveValue('12,500.50');
  });

  it.each([
    ['arab', '١٢٬٥٠٠'],
    ['latn', '12,500'],
  ] as const)(
    'takes both kinds of digits in Arabic, and shows the ones the reader chose (%s)',
    async (digits, shown) => {
      for (const typed of ['١٢٥٠٠', '12500', '١٢٬٥٠٠', '12,500']) {
        const onValue = vi.fn();
        const { user, unmount } = await show(<Pay onValue={onValue} />, { locale: 'ar', digits });
        await user.type(box('Basic pay'), typed);
        expect(onValue, typed).toHaveBeenLastCalledWith(egp(12_500));
        await user.tab();
        expect(box('Basic pay')).toHaveValue(shown);
        unmount();
      }
    },
  );

  it('is replaced as a whole when someone types into a filled field', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Pay start={egp(9_000)} onValue={onValue} />);
    await user.tab();
    await user.keyboard('9500');
    expect(onValue).toHaveBeenLastCalledWith(egp(9_500));
  });

  it('keeps something unreadable on the screen, and never calls it empty', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Pay onValue={onValue} />);
    await user.type(box('Basic pay'), '12a');
    await user.tab();
    expect(box('Basic pay')).toHaveValue('12a');
    expect(onValue).toHaveBeenLastCalledWith(NaN);
    await user.clear(box('Basic pay'));
    expect(onValue).toHaveBeenLastCalledWith(null);
  });

  it('shows a new amount that comes from outside, even over something unreadable', async () => {
    function WithHelp() {
      const [value, setValue] = useState<Money | null>(null);
      return (
        <>
          <MoneyField label="Basic pay" value={value} onChange={setValue} />
          <button onClick={() => setValue(egp(8_500))}>Use 8,500</button>
        </>
      );
    }
    const { user } = await show(<WithHelp />);
    await user.type(box('Basic pay'), '12a');
    await user.click(screen.getByRole('button', { name: 'Use 8,500' }));
    expect(box('Basic pay')).toHaveValue('8,500');
  });

  it('tells a screen reader what is wrong', async () => {
    await show(
      <MoneyField
        label="Bonus"
        hint="For this month"
        error="Write a number."
        value={null}
        onChange={() => undefined}
      />,
    );
    expect(box('Bonus')).toBeInvalid();
    expect(box('Bonus')).toHaveAccessibleDescription('For this month Write a number.');
  });
});

describe('a small number', () => {
  function Days({ allowMinus, onValue }: { allowMinus?: boolean; onValue: (value: number | null) => void }) {
    const [value, setValue] = useState<number | null>(null);
    return (
      <NumberField
        label="Days"
        suffix="days"
        allowMinus={allowMinus}
        value={value}
        onChange={(next) => {
          setValue(next);
          onValue(next);
        }}
      />
    );
  }
  const type = async (typed: string, allowMinus = false) => {
    const onValue = vi.fn();
    const { user, unmount } = await show(<Days allowMinus={allowMinus} onValue={onValue} />, {
      locale: 'ar',
    });
    await user.type(box('Days'), typed);
    await user.tab();
    const shown = box('Days').value.replace(/[\u061c\u200e\u200f]/g, '');
    unmount();
    return [onValue.mock.lastCall?.[0] as number | null, shown];
  };

  it('takes Arabic and Latin digits', async () => {
    expect(await type('١٢')).toEqual([12, '١٢']);
    expect(await type('12')).toEqual([12, '١٢']);
  });

  it('takes a minus only where one makes sense', async () => {
    expect(await type('-3', true)).toEqual([-3, '−٣']);
    expect(await type('−٣', true)).toEqual([-3, '−٣']);
    expect(await type('-3')).toEqual([NaN, '-3']);
  });

  it('is a whole number or a mistake, never a guess', async () => {
    expect(await type('1.5')).toEqual([NaN, '1.5']);
    expect(await type('ten')).toEqual([NaN, 'ten']);
  });

  it('can be edited again after it was tidied up, minus and all', async () => {
    const onValue = vi.fn();
    const { user } = await show(<Days allowMinus onValue={onValue} />, { locale: 'ar' });
    await user.type(box('Days'), '-3');
    await user.tab();
    // One more digit at the end of what stands there now.
    await user.click(box('Days'));
    await user.keyboard('{End}0');
    expect(onValue).toHaveBeenLastCalledWith(-30);
  });
});

describe('a date that people know by heart', () => {
  function Birthday({
    start = noDate,
    onDate,
  }: {
    start?: DateParts;
    onDate: (date: IsoDate | null) => void;
  }) {
    const [value, setValue] = useState(start);
    return (
      <DateField
        label="Birthday"
        value={value}
        onChange={(next) => {
          setValue(next);
          onDate(readDate(next));
        }}
      />
    );
  }

  it('is typed in three parts, and is a date only when all three are there', async () => {
    const onDate = vi.fn();
    const { user } = await show(<Birthday onDate={onDate} />);
    expect(screen.getByRole('group', { name: 'Birthday' })).toBeInTheDocument();
    await user.type(box('Day'), '5');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Month' }), 'March');
    expect(onDate).toHaveBeenLastCalledWith(null);
    await user.type(box('Year'), '1998');
    expect(onDate).toHaveBeenLastCalledWith('1998-03-05');
  });

  it('takes Arabic digits, and shows them as the reader wants them', async () => {
    const onDate = vi.fn();
    const { user, unmount } = await show(<Birthday onDate={onDate} />, { locale: 'ar' });
    await user.type(box('اليوم'), '٢٩');
    await user.selectOptions(screen.getByRole('combobox', { name: 'الشهر' }), 'فبراير');
    await user.type(box('السنة'), '2000');
    expect(onDate).toHaveBeenLastCalledWith('2000-02-29');
    expect(box('السنة')).toHaveValue('٢٠٠٠');
    unmount();
    await show(<Birthday start={partsFrom('2000-02-29')} onDate={onDate} />, {
      locale: 'ar',
      digits: 'latn',
    });
    expect([box('اليوم').value, box('السنة').value]).toEqual(['29', '2000']);
  });

  it('marks a day that its month does not have, before anyone presses save', async () => {
    const onDate = vi.fn();
    const { user } = await show(<Birthday start={partsFrom('1999-02-28')} onDate={onDate} />);
    expect(box('Day')).toBeValid();
    await user.clear(box('Day'));
    await user.type(box('Day'), '29');
    expect(box('Day')).toBeInvalid();
    expect(onDate).toHaveBeenLastCalledWith(null);
    // 2000 was a leap year.
    await user.clear(box('Year'));
    await user.type(box('Year'), '2000');
    expect(box('Day')).toBeValid();
    expect(onDate).toHaveBeenLastCalledWith('2000-02-29');
  });

  it('is not a date yet when the year has two digits', () => {
    expect(readDate({ day: '5', month: '3', year: '98' })).toBeNull();
  });
});
