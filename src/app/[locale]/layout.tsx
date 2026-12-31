import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { THEME_COOKIE } from '@/i18n/preferences';
import { directionOf, isLocale, routing, type Locale } from '@/i18n/routing';
import { UiProviders } from '@/ui/providers';
import '../globals.css';

export const generateStaticParams = () => routing.locales.map((locale) => ({ locale }));

export async function generateMetadata(): Promise<Metadata> {
  const [t, locale] = [await getTranslations('meta'), await getLocale()];
  // Vercel fills this in. Links to pictures have to be complete addresses for other sites to show them.
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return {
    metadataBase: host ? new URL(`https://${host}`) : null,
    title: { default: t('title'), template: `%s · ${t('name')}` },
    description: t('description'),
    applicationName: t('name'),
    openGraph: {
      type: 'website',
      siteName: t('name'),
      locale: locale === 'ar' ? 'ar_EG' : 'en_GB',
      images: { url: `/link-${locale}.png`, width: 1200, height: 630, alt: t('title') },
    },
    twitter: { card: 'summary_large_image' },
  };
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#eef3f2' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1716' },
  ],
};

/** The two files that the first screen needs in each language. The others load when they are used. */
const firstFonts: Record<Locale, string[]> = {
  en: ['plex-latin-400', 'kufam-latin'],
  ar: ['plex-arabic-400', 'kufam-arabic'],
};

/** Runs before the first paint, so a chosen theme never flashes in the wrong colour. */
const applyTheme = `try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/);if(m)document.documentElement.dataset.theme=m[1]}catch(e){}`;

export default async function RootLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} dir={directionOf(locale)} suppressHydrationWarning>
      <head>
        {firstFonts[locale].map((name) => (
          <link
            key={name}
            rel="preload"
            href={`/fonts/${name}.v1.woff2`}
            as="font"
            type="font/woff2"
            crossOrigin="anonymous"
          />
        ))}
        <script dangerouslySetInnerHTML={{ __html: applyTheme }} />
      </head>
      <body>
        <UiProviders direction={directionOf(locale)}>{children}</UiProviders>
      </body>
    </html>
  );
}
