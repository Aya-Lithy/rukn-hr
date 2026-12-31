'use client';

import { useCallback, useState } from 'react';
import { useWhenLeft } from './use-when-left';

export interface SettledRow<Item, Outcome> {
  item: Item;
  /** What was done with it. Null while it still waits. */
  outcome: Outcome | null;
}

/**
 * Keeps a line where it was after its work is done.
 *
 * The fresh list from the server no longer has the line, but the eye still looks for it there. So it stays,
 * says what happened and offers a way back, until the person leaves the page.
 */
export function useSettled<Item extends { id: string }, Outcome>(
  items: readonly Item[],
  order: (a: Item, b: Item) => number,
): {
  rows: SettledRow<Item, Outcome>[];
  settle: (item: Item, outcome: Outcome) => void;
  reopen: (id: string) => void;
} {
  const [settled, setSettled] = useState<ReadonlyMap<string, { item: Item; outcome: Outcome }>>(new Map());

  // On the next visit the list starts fresh, or an old "done" would hide a line that waits again.
  useWhenLeft(() => setSettled(new Map()));

  const settle = useCallback(
    (item: Item, outcome: Outcome) => setSettled((now) => new Map(now).set(item.id, { item, outcome })),
    [],
  );
  const reopen = useCallback(
    (id: string) =>
      setSettled((now) => {
        const next = new Map(now);
        next.delete(id);
        return next;
      }),
    [],
  );

  const open = items.filter((item) => !settled.has(item.id)).map((item) => ({ item, outcome: null }));
  const rows = [...open, ...settled.values()].sort((a, b) => order(a.item, b.item));
  return { rows, settle, reopen };
}
