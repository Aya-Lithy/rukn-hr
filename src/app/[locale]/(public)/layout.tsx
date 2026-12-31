import { Messages } from '@/i18n/messages';
import { Toasts } from '@/ui/toast';

/** Everything that a visitor sees before signing in. These pages are built ahead of time. */
export default function PublicLayout({ children }: LayoutProps<'/[locale]'>) {
  return (
    <Messages only={['auth']}>
      {children}
      <Toasts />
    </Messages>
  );
}
