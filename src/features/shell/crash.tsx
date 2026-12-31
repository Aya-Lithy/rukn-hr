'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { startTransition } from 'react';
import { Button } from '@/ui/button';
import { Message } from '@/ui/message';

/** What stands in place of a page that broke. Trying again asks the server too, and not only the browser. */
export function Crash({ reset }: { reset: () => void }) {
  const t = useTranslations('common');
  const router = useRouter();
  const tryAgain = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  return (
    <Message title={t('crash.title')} action={<Button onClick={tryAgain}>{t('tryAgain')}</Button>}>
      {t('crash.about')}
    </Message>
  );
}
