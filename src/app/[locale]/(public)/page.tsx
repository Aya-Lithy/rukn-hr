import type { Metadata } from 'next';
import { Landing } from '@/features/landing/landing';
import { locales } from '@/i18n/routing';

export const generateMetadata = async ({ params }: PageProps<'/[locale]'>): Promise<Metadata> => ({
  alternates: {
    canonical: `/${(await params).locale}`,
    languages: Object.fromEntries(locales.map((locale) => [locale, `/${locale}`])),
  },
});

export default Landing;
