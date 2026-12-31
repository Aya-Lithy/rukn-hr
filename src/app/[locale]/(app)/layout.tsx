import { Shell } from '@/features/shell/shell';
import { DigitsProvider } from '@/i18n/client';
import { Messages } from '@/i18n/messages';
import { getDigits } from '@/i18n/server';

export default function AppLayout({ children }: LayoutProps<'/[locale]'>) {
  return (
    // The promise is passed on and not awaited: the frame of the page must not wait for a cookie.
    <DigitsProvider digits={getDigits()}>
      <Messages only={['shell']}>
        <Shell>{children}</Shell>
      </Messages>
    </DigitsProvider>
  );
}
