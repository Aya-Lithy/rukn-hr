import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { show } from '../../tests/render';
import { SureButton } from './sure-button';

const draw = async (busy = false) => {
  const onSure = vi.fn();
  const sure = (isBusy: boolean) => (
    <>
      <SureButton sure="Yes, remove" label="Remove the holiday" onSure={onSure} busy={isBusy}>
        Remove
      </SureButton>
      <a href="/next">Next</a>
    </>
  );
  const { user, rerender } = await show(sure(busy));
  return { user, onSure, work: () => rerender(sure(true)) };
};
const first = () => screen.queryByRole('button', { name: 'Remove the holiday' });
const second = () => screen.queryByRole('button', { name: 'Yes, remove' });

describe('a button that asks first', () => {
  it('does nothing on the first press, and does its work on the second', async () => {
    const { user, onSure } = await draw();
    await user.click(first()!);
    expect(onSure).not.toHaveBeenCalled();
    expect(first()).toBeNull();
    await user.click(second()!);
    expect(onSure).toHaveBeenCalledTimes(1);
  });

  it('works with the keyboard alone, because the focus follows', async () => {
    const { user, onSure } = await draw();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(second()).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onSure).toHaveBeenCalledTimes(1);
  });

  it('takes looking away for a no', async () => {
    const { user, onSure } = await draw();
    await user.click(first()!);
    await user.click(document.body);
    expect(first()).toBeInTheDocument();
    expect(onSure).not.toHaveBeenCalled();
  });

  it('takes Escape for a no', async () => {
    const { user, onSure } = await draw();
    await user.click(first()!);
    await user.keyboard('{Escape}');
    expect(first()).toBeInTheDocument();
    expect(onSure).not.toHaveBeenCalled();
  });

  it('gives the focus back after Escape', async () => {
    const { user } = await draw();
    await user.click(first()!);
    await user.keyboard('{Escape}');
    expect(first()).toHaveFocus();
  });

  it('does not take the second click of a double click for an answer', async () => {
    const { user, onSure } = await draw();
    await user.dblClick(first()!);
    expect(onSure).not.toHaveBeenCalled();
    expect(second()).toBeInTheDocument();
  });

  it('takes no second yes while it works', async () => {
    const { user, onSure, work } = await draw();
    await user.click(first()!);
    await user.click(second()!);
    work();
    await user.click(second()!);
    expect(onSure).toHaveBeenCalledTimes(1);
  });
});
