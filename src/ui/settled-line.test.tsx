import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { show } from '../../tests/render';
import { SettledLine } from './settled-line';

it('takes the focus itself when there is no way back', async () => {
  await show(<SettledLine>The link was copied.</SettledLine>);
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByRole('status')).toHaveTextContent('The link was copied.');
  expect(document.activeElement).toContainElement(screen.getByRole('status'));
});
