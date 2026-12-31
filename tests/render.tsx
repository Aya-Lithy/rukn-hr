import { act, render, type RenderResult } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { vi } from 'vitest';
import { DigitsProvider } from '@/i18n/client';
import type { Digits } from '@/i18n/format';
import { directionOf, type Locale } from '@/i18n/routing';
import { UiProviders } from '@/ui/providers';
import { allMessages } from './messages';

interface Look {
  locale?: Locale;
  digits?: Digits;
  /** Room for the margin beside the text, or a small screen with a sheet. */
  wide?: boolean;
}

/** Draws a part of the app the way a reader gets it: with the messages, the digits and the direction. */
export async function show(
  ui: ReactNode,
  { locale = 'en', digits = 'arab', wide = true }: Look = {},
): Promise<RenderResult & { user: UserEvent }> {
  document.documentElement.lang = locale;
  document.documentElement.dir = directionOf(locale);
  vi.stubGlobal('matchMedia', (query: string) =>
    Object.assign(new EventTarget(), {
      matches: query.includes('width') ? wide : false,
      media: query,
      addListener() {},
      removeListener() {},
    }),
  );
  const around = ({ children }: { children: ReactNode }) => (
    <NextIntlClientProvider
      locale={locale}
      messages={allMessages[locale]}
      timeZone="Africa/Cairo"
      onError={(error) => {
        throw error;
      }}
    >
      <DigitsProvider digits={digits}>
        <UiProviders direction={directionOf(locale)}>{children}</UiProviders>
      </DigitsProvider>
    </NextIntlClientProvider>
  );
  const user = userEvent.setup();
  // The async form lets anything that waits for a promise finish before the test looks.
  const result = await act(async () => {
    const drawn = render(ui, { wrapper: around });
    await Promise.resolve();
    return drawn;
  });
  return Object.assign(result, { user });
}
