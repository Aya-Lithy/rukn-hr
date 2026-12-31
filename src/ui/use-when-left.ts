'use client';

import { useEffectEvent, useLayoutEffect } from 'react';

/**
 * Runs when the person goes to another page. Next.js keeps the visited page alive behind the new one, so
 * whatever should not wait there until the next visit has to be cleared.
 */
export function useWhenLeft(clear: () => void): void {
  const onLeave = useEffectEvent(clear);
  useLayoutEffect(() => () => onLeave(), []);
}
