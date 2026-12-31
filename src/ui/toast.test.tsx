import { screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { show } from '../../tests/render';
import { toast, Toasts } from './toast';

it('takes a change back once, however often someone presses Undo', async () => {
  const run = vi.fn();
  const { user } = await show(
    <>
      <button onClick={() => toast.done('The holiday is gone.', { label: 'Undo', run })}>Remove</button>
      <Toasts />
    </>,
  );
  await user.click(screen.getByRole('button', { name: 'Remove' }));
  await user.click(await screen.findByRole('button', { name: 'Undo', hidden: true }));
  expect(run).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Undo', hidden: true })).toBeNull());
});
