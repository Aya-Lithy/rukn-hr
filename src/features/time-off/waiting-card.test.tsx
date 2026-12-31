import { screen, within } from '@testing-library/react';
import { Activity } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WaitingRequest } from '@/server/leave/queries';
import { Toasts } from '@/ui/toast';
import { translator } from '../../../tests/messages';
import { show } from '../../../tests/render';
import { answerRequest, reopenRequest } from './actions';
import { WaitingCard } from './waiting-card';

vi.mock('./actions', () => ({ answerRequest: vi.fn(), reopenRequest: vi.fn() }));

beforeEach(() => {
  vi.mocked(answerRequest).mockReset().mockResolvedValue({ ok: true, value: undefined });
  vi.mocked(reopenRequest).mockReset().mockResolvedValue({ ok: true, value: undefined });
});

const request = (id: string, nameEn: string, askedAt: string): WaitingRequest => ({
  id,
  person: { id: `person-${id}`, nameEn, nameAr: nameEn, jobEn: 'Clerk', jobAr: 'Clerk' },
  kind: 'annual',
  start: '2027-01-03',
  end: '2027-01-05',
  days: 3,
  status: 'waiting',
  note: null,
  answer: null,
  askedAt,
  canDecide: true,
  canCancel: false,
  leftAfter: 12,
  alsoAway: [],
});
const rana = request('a', 'Rana Hossam', '2026-12-27T08:00:00.000Z');
const omar = request('b', 'Omar Fathy', '2026-12-28T08:00:00.000Z');
const sara = request('c', 'Sara Adel', '2026-12-29T08:00:00.000Z');

const card = (requests: readonly WaitingRequest[]) => (
  <WaitingCard title="Waiting for you" requests={requests} />
);
const lines = () =>
  screen.getAllByRole('listitem').map((line) => /Rana|Omar|Sara/.exec(line.textContent)?.[0]);
const approve = (name: string) => screen.getByRole('button', { name: `Approve the request of ${name}` });
const undo = () => screen.getByRole('button', { name: 'Undo' });

it('puts requests of the same moment in the order of their days', async () => {
  const asked = '2026-12-29T08:00:00.000Z';
  const later = { ...request('a', 'Rana Hossam', asked), start: '2027-01-19' as const };
  const sooner = { ...request('b', 'Omar Fathy', asked), start: '2027-01-14' as const };
  await show(card([later, sooner]));
  expect(lines()).toEqual(['Omar', 'Rana']);
});

describe('a request that was answered', () => {
  it('stays in its place and says what happened, also when the fresh list comes without it', async () => {
    const { user, rerender } = await show(card([rana, omar, sara]));
    await user.click(approve('Omar Fathy'));
    expect(answerRequest).toHaveBeenCalledExactlyOnceWith({ id: 'b', answer: 'approved', note: undefined });
    expect(await screen.findByRole('status')).toHaveTextContent('Approved: Omar Fathy, 3 days.');
    rerender(card([rana, sara]));
    expect(lines()).toEqual(['Rana', 'Omar', 'Sara']);
    expect(within(screen.getAllByRole('listitem')[1]!).getByRole('status')).toBeInTheDocument();
  });

  it('keeps its line when it was the last one', async () => {
    const { user, rerender } = await show(card([rana]));
    await user.click(approve('Rana Hossam'));
    await screen.findByRole('status');
    rerender(card([]));
    expect(screen.getByRole('status')).toHaveTextContent('Approved: Rana Hossam, 3 days.');
  });

  it('gives the focus to Undo, so a keyboard does not lose its place', async () => {
    const { user } = await show(card([rana, omar]));
    approve('Rana Hossam').focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('status');
    expect(undo()).toHaveFocus();
  });

  it('waits again after Undo, and can be answered another time', async () => {
    const { user } = await show(card([rana, omar]));
    await user.click(approve('Rana Hossam'));
    await screen.findByRole('status');
    await user.click(undo());
    expect(reopenRequest).toHaveBeenCalledExactlyOnceWith('a');
    expect(
      await screen.findByRole('button', { name: 'Approve the request of Rana Hossam' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
    expect(lines()).toEqual(['Rana', 'Omar']);
    // The Undo button is gone. Its line is still there, so the next Tab goes on from it.
    expect(screen.getAllByRole('listitem')[0]).toHaveFocus();
  });

  it('is forgotten when the person leaves the page, so an old answer never hides a new question', async () => {
    const page = (mode: 'visible' | 'hidden') => <Activity mode={mode}>{card([rana])}</Activity>;
    const { user, rerender } = await show(page('visible'));
    await user.click(approve('Rana Hossam'));
    await screen.findByRole('status');
    rerender(page('hidden'));
    rerender(page('visible'));
    expect(approve('Rana Hossam')).toBeVisible();
  });
});

describe('declining', () => {
  const decline = () => screen.getByRole('button', { name: 'Decline the request of Rana Hossam' });

  it('gives the focus back when the person changes their mind', async () => {
    const { user } = await show(card([rana]));
    await user.click(decline());
    expect(screen.getByRole('textbox')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(decline()).toHaveFocus();
    await user.click(decline());
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(decline()).toHaveFocus();
    expect(answerRequest).not.toHaveBeenCalled();
  });
});

describe('an answer that the server refuses', () => {
  const refusal = translator('en', 'refusal');
  const withMessages = (
    <>
      {card([rana])}
      <Toasts />
    </>
  );

  it('changes nothing on the page, and says why', async () => {
    vi.mocked(answerRequest).mockResolvedValue({ ok: false, code: 'alreadyAnswered' });
    const { user } = await show(withMessages);
    await user.click(approve('Rana Hossam'));
    expect(approve('Rana Hossam')).toBeInTheDocument();
    expect((await screen.findAllByText(refusal('alreadyAnswered'))).length).toBeGreaterThan(0);
  });

  it('keeps the line of the answer when only the Undo fails', async () => {
    vi.mocked(reopenRequest).mockRejectedValue(new Error('offline'));
    const { user } = await show(withMessages);
    await user.click(approve('Rana Hossam'));
    await screen.findByRole('status');
    await user.click(undo());
    expect((await screen.findAllByText(refusal('offline'))).length).toBeGreaterThan(0);
    expect(undo()).toBeInTheDocument();
  });
});

describe('a no', () => {
  it('has room for a few words, and Escape changes nothing', async () => {
    const { user } = await show(card([rana]));
    await user.click(screen.getByRole('button', { name: 'Decline the request of Rana Hossam' }));
    const words = screen.getByRole('textbox', { name: /A few words for Rana/ });
    expect(words).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(answerRequest).not.toHaveBeenCalled();
  });

  it('goes to the server with its words', async () => {
    const { user } = await show(card([rana]));
    await user.click(screen.getByRole('button', { name: 'Decline the request of Rana Hossam' }));
    await user.keyboard('We close the year.');
    await user.click(screen.getByRole('button', { name: 'Decline' }));
    expect(answerRequest).toHaveBeenCalledExactlyOnceWith({
      id: 'a',
      answer: 'declined',
      note: 'We close the year.',
    });
    expect(await screen.findByText('Declined: Rana Hossam, 3 days.')).toBeInTheDocument();
  });
});
