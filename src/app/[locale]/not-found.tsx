import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { PublicHeader } from '@/features/landing/public-frame';
import { Messages } from '@/i18n/messages';
import { ButtonLink } from '@/ui/button-link';
import { Message } from '@/ui/message';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('common'))('lost.title'),
});

export default async function NotFound() {
  const t = await getTranslations('common');
  return (
    <Messages only={[]}>
      <PublicHeader path="/" />
      <main className="mx-auto max-w-[94rem] px-4 pb-24 sm:px-6 rail:px-10">
        <Message title={t('lost.title')} action={<ButtonLink href="/">{t('lost.home')}</ButtonLink>}>
          {t('lost.about')}
        </Message>
      </main>
    </Messages>
  );
}
