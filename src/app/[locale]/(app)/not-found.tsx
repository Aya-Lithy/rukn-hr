import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/ui/button-link';
import { Message } from '@/ui/message';

/** Inside the app the menu stays, so people can go on from here. */
export default async function NotFound() {
  const t = await getTranslations('common');
  return (
    <Message title={t('lost.title')} action={<ButtonLink href="/home">{t('lost.home')}</ButtonLink>}>
      {t('lost.about')}
    </Message>
  );
}
