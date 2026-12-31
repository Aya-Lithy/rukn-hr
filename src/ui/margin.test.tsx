import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { show } from '../../tests/render';
import { MarginFrame, Why } from './margin';

const page = (
  <MarginFrame margin={<p>What is next</p>}>
    <Why title="Insurance" note={<a href="/law">The law on insurance</a>}>
      1,173.00
    </Why>
    <Why title="Tax" note={<p>Slice by slice</p>}>
      617.90
    </Why>
    <Why title="Net pay" note={<p>All of it together</p>}>
      8,404.00
    </Why>
    <button type="button">Print</button>
  </MarginFrame>
);
const number = (name: RegExp) => screen.getByRole('button', { name });
const note = (title: string) => screen.queryByRole('group', { name: new RegExp(title) });

describe('a number that explains itself', () => {
  it('opens its note beside the text, and closes it with a second press', async () => {
    const { user } = await show(page);
    const insurance = number(/1,173/);
    expect(insurance).toHaveAttribute('aria-expanded', 'false');
    await user.click(insurance);
    expect(insurance).toHaveAttribute('aria-expanded', 'true');
    expect(within(note('Insurance')!).getByRole('link')).toHaveTextContent('The law on insurance');
    // A screen reader can jump from the number to its note.
    expect(insurance.getAttribute('aria-controls')).toBe(note('Insurance')!.id);
    await user.click(insurance);
    expect(note('Insurance')).toBeNull();
    expect(insurance).toHaveFocus();
  });

  it('shows one note at a time', async () => {
    const { user } = await show(page);
    await user.click(number(/1,173/));
    await user.click(number(/617/));
    expect(note('Insurance')).toBeNull();
    expect(note('Tax')).toHaveTextContent('Slice by slice');
    expect(number(/1,173/)).toHaveAttribute('aria-expanded', 'false');
  });

  it('gives the margin back when the note is gone', async () => {
    const { user } = await show(page);
    const usual = screen.getByText('What is next').parentElement!;
    await user.click(number(/617/));
    expect(usual).toHaveClass('hidden');
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(usual).not.toHaveClass('hidden');
    expect(note('Tax')).toBeNull();
  });
});

describe('the margin with a keyboard', () => {
  it('closes with Escape, from the number and from inside the note', async () => {
    const { user } = await show(page);
    await user.click(number(/1,173/));
    await user.keyboard('{Escape}');
    expect(note('Insurance')).toBeNull();
    expect(number(/1,173/)).toHaveFocus();

    await user.keyboard('{Enter}{Tab}{Tab}');
    expect(screen.getByRole('link')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(note('Insurance')).toBeNull();
    expect(number(/1,173/)).toHaveFocus();
  });

  it('walks from number to number with the arrows, and stops at the ends', async () => {
    const { user } = await show(page);
    await user.click(number(/1,173/));
    await user.keyboard('{ArrowDown}');
    expect(number(/617/)).toHaveFocus();
    expect(note('Tax')).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(number(/8,404/)).toHaveFocus();
    expect(note('Net pay')).toBeInTheDocument();
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(number(/1,173/)).toHaveFocus();
    expect(note('Insurance')).toBeInTheDocument();
  });

  it('leaves the arrows alone while no note is open, so the page still scrolls', async () => {
    const { user } = await show(page);
    number(/1,173/).focus();
    await user.keyboard('{ArrowDown}');
    expect(number(/1,173/)).toHaveFocus();
    expect(note('Tax')).toBeNull();
  });

  it('goes into the note with Tab, and back to the number with Shift and Tab', async () => {
    const { user } = await show(page);
    await user.click(number(/1,173/));
    await user.tab();
    expect(note('Insurance')).toHaveFocus();
    await user.tab({ shift: true });
    expect(number(/1,173/)).toHaveFocus();
    expect(note('Insurance')).toBeInTheDocument();
  });

  it('finds the way back to the number from the first link of the note too', async () => {
    const { user } = await show(page);
    await user.click(number(/1,173/));
    await user.tab();
    await user.tab();
    expect(screen.getByRole('link')).toHaveFocus();
    await user.tab({ shift: true });
    expect([number(/1,173/), note('Insurance')]).toContain(document.activeElement);
  });

  it('goes on to the next number with Tab when no note is open', async () => {
    const { user } = await show(page);
    number(/1,173/).focus();
    await user.tab();
    expect(number(/617/)).toHaveFocus();
  });
});

describe('the margin on a small screen', () => {
  it('is a sheet that names the number, and closes with Escape', async () => {
    const { user } = await show(page, { wide: false });
    await user.click(number(/617/));
    const sheet = await screen.findByRole('dialog', { name: 'Tax' });
    expect(sheet).toHaveTextContent('Slice by slice');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(number(/617/)).toHaveFocus());
    // And it can open again.
    await user.click(number(/8,404/));
    expect(await screen.findByRole('dialog', { name: 'Net pay' })).toHaveTextContent('All of it together');
  });
});

describe('the margin in Arabic', () => {
  it('asks and closes in Arabic, and the arrows work the same way', async () => {
    const { user } = await show(page, { locale: 'ar' });
    await user.click(screen.getByRole('button', { name: /1,173.*من أين جاء الرقم؟/ }));
    expect(screen.getByRole('group', { name: 'حساب Insurance' })).toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    expect(number(/617/)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'إغلاق' }));
    expect(screen.queryByRole('group')).toBeNull();
  });
});
