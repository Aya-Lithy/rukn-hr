import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { Logo } from '@/ui/logo';
import { LanguageLink } from './language-link';

/** The top of every page outside the app: the name, the other language, and one way on. */
export async function PublicHeader({ path, children }: { path: string; children?: ReactNode }) {
  const [t, tShell, locale] = [
    await getTranslations('common'),
    await getTranslations('shell'),
    await getLocale(),
  ];
  return (
    <header className="frame">
      <div className="mx-auto flex max-w-[94rem] items-center justify-between gap-4 px-4 py-4 sm:px-6 rail:px-10 rail:py-5">
        <Link href="/" className="inline-flex min-h-8 items-center rounded-tag">
          <Logo locale={locale} label={t('rukn')} />
        </Link>
        <div className="flex items-center gap-1 sm:gap-2">
          <LanguageLink path={path} other={locale === 'ar' ? 'en' : 'ar'}>
            {tShell('account.otherLanguage')}
          </LanguageLink>
          {children}
        </div>
      </div>
    </header>
  );
}
