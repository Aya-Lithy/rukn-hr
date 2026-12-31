import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { Mark } from '@/ui/logo';
import { LanguageLink } from './language-link';

/** The top of every page outside the app: the name, the other language, and one way on. */
export async function PublicHeader({ path, children }: { path: string; children?: ReactNode }) {
  const [t, tShell, locale] = [
    await getTranslations('common'),
    await getTranslations('shell'),
    await getLocale(),
  ];
  return (
    <header className="mx-auto flex max-w-[94rem] items-center justify-between gap-4 px-4 py-4 sm:px-6 rail:px-10 rail:py-6">
      <Link href="/" className="inline-flex items-center gap-2.5 rounded-tag">
        <Mark />
        <span className="voice text-[1.375rem] leading-none">{t('rukn')}</span>
      </Link>
      <div className="flex items-center gap-1 sm:gap-2">
        <LanguageLink path={path} other={locale === 'ar' ? 'en' : 'ar'}>
          {tShell('account.otherLanguage')}
        </LanguageLink>
        {children}
      </div>
    </header>
  );
}
