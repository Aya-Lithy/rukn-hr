import { screen } from '@testing-library/react';
import { Activity, useState } from 'react';
import { expect, it } from 'vitest';
import { show } from '../../tests/render';
import { useWhenLeft } from './use-when-left';

function Secret() {
  const [text, setText] = useState('');
  const [visits, setVisits] = useState(1);
  useWhenLeft(() => {
    setText('');
    setVisits(visits + 1);
  });
  return (
    <>
      <input aria-label="Password" value={text} onChange={(event) => setText(event.target.value)} />
      <p>Visit {visits}</p>
    </>
  );
}

it('clears what should not wait for the next visit, and reads the newest values', async () => {
  const page = (mode: 'visible' | 'hidden') => (
    <Activity mode={mode}>
      <Secret />
    </Activity>
  );
  const { user, rerender } = await show(page('visible'));
  await user.type(screen.getByLabelText('Password'), 'a long password');
  for (const visit of [2, 3]) {
    rerender(page('hidden'));
    rerender(page('visible'));
    expect(screen.getByLabelText('Password')).toHaveValue('');
    expect(screen.getByText(`Visit ${visit}`)).toBeVisible();
  }
});
