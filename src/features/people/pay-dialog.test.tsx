import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { YearMonth } from '@/domain/date';
import { egp } from '@/domain/money';
import { show } from '../../../tests/render';
import { setPay } from './actions';
import { PayDialog, type CurrentPay } from './pay-dialog';

vi.mock('./actions', () => ({ setPay: vi.fn() }));
beforeEach(() => {
  vi.mocked(setPay)
    .mockReset()
    .mockResolvedValue({ ok: true, value: { undo: [] } });
});

/* 9,000 in December. From January a raise to 12,000 is planned, and that one was a mistake. */
const payIn = (month: YearMonth): CurrentPay => ({
  basic: egp(month >= '2027-01' ? 12_000 : 9_000),
  allowances: 0,
});
const open = () =>
  show(
    <PayDialog
      open
      onClose={() => undefined}
      employeeId="a"
      name="Rana Hossam"
      payIn={payIn}
      openMonth="2026-12"
      onSaved={() => undefined}
    />,
  );
const save = () => screen.getByRole('button', { name: 'Save' });
const basic = () => screen.getByRole('textbox', { name: 'Basic salary' });

describe('a change of pay', () => {
  it('compares with the pay of the chosen month, so a planned mistake can be put right', async () => {
    const { user } = await open();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Starting with' }), '2027-01');
    expect(within(screen.getByRole('table')).getAllByText('12,000.00').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('radio', { name: 'A correction' }));
    await user.click(save());
    expect(setPay).toHaveBeenCalledExactlyOnceWith('a', {
      basic: egp(9_000),
      allowances: 0,
      from: '2027-01-01',
      reason: 'correction',
    });
  });

  it('is no raise when the total stays the same', async () => {
    const { user } = await open();
    await user.clear(basic());
    await user.type(basic(), '8500');
    await user.type(screen.getByRole('textbox', { name: /Allowances/ }), '500');
    await user.click(save());
    expect(setPay).not.toHaveBeenCalled();
    expect(await screen.findByText(/This is the pay of now/)).toBeInTheDocument();
    // Moving money between the two is what a correction is for.
    await user.click(screen.getByRole('radio', { name: 'A correction' }));
    await user.click(save());
    expect(setPay).toHaveBeenCalledTimes(1);
  });

  it('puts the focus on what is wrong', async () => {
    const { user } = await open();
    await user.click(save());
    await vi.waitFor(() => expect(basic()).toHaveFocus());
    expect(basic()).toBeInvalid();
  });
});
