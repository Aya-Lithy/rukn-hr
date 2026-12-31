import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import type { Check, CheckLevel } from '@/domain/leave/request';
import { phrase } from '@/domain/working';
import { sayIn } from '../../../tests/messages';
import { show } from '../../../tests/render';
import { CheckList } from './check-list';

const check = (id: string, level: CheckLevel, key: string): Check => ({ id, level, message: phrase(key) });
const checks = [
  check('one', 'pass', 'check.birthFree'),
  check('two', 'warn', 'check.certificate'),
  check('three', 'block', 'check.empty'),
  check('four', 'pass', 'check.hajjFree'),
  check('five', 'block', 'check.hajjOnce'),
];

it.each(['en', 'ar'] as const)(
  'puts problems first, then warnings, then what is fine (%s)',
  async (locale) => {
    await show(<CheckList checks={checks} />, { locale });
    const shown = screen.getAllByRole('listitem').map((line) => line.textContent);
    // Inside a group, the order of the law stays.
    const order = ['check.empty', 'check.hajjOnce', 'check.certificate', 'check.birthFree', 'check.hajjFree'];
    expect(shown).toEqual(order.map((key) => sayIn(locale).phrase(phrase(key))));
  },
);
