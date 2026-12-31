'use client';

import { DirectionProvider } from '@base-ui/react/direction-provider';
import { Tooltip } from '@base-ui/react/tooltip';
import { useLayoutEffect, type ReactNode } from 'react';
import { THEME_COOKIE } from '@/i18n/preferences';

/** Tells menus and sheets which way the page reads. */
export function UiProviders({ direction, children }: { direction: 'ltr' | 'rtl'; children: ReactNode }) {
  // Another language brings a new <html>, and the chosen theme stood on the old one.
  useLayoutEffect(() => {
    const theme = new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark)`).exec(document.cookie)?.[1];
    if (theme) document.documentElement.dataset.theme = theme;
  }, [direction]);
  return (
    <DirectionProvider direction={direction}>
      <Tooltip.Provider>{children}</Tooltip.Provider>
    </DirectionProvider>
  );
}
