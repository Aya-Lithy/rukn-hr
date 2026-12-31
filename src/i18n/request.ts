import { notFound } from 'next/navigation';
import { locale as localeOfPage } from 'next/root-params';
import { getRequestConfig } from 'next-intl/server';
import { TIME_ZONE } from '@/domain/date';
import { isLocale } from './routing';

export default getRequestConfig(async ({ locale: asked }) => {
  const locale = asked ?? (await localeOfPage());
  if (!isLocale(locale)) notFound();
  const { default: messages } = await (locale === 'ar' ? import('@messages/ar') : import('@messages/en'));
  return { locale, messages, timeZone: TIME_ZONE };
});
