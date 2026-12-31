import { NextIntlClientProvider } from 'next-intl';
import { getMessages } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { Messages as All } from '@messages/en';

export type Namespace = keyof All;

/** Every interactive part of the app may use these. */
const shared = ['common', 'phrases', 'leave', 'refusal'] as const satisfies readonly Namespace[];

/** Sends the browser only the text that this part of the page can show. */
export async function Messages({ only, children }: { only: readonly Namespace[]; children: ReactNode }) {
  const all = await getMessages();
  const names = new Set<Namespace>([...shared, ...only]);
  const some = Object.fromEntries([...names].map((name) => [name, all[name]]));
  return <NextIntlClientProvider messages={some}>{children}</NextIntlClientProvider>;
}
