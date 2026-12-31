'use client';

import type { MouseEvent, ReactNode } from 'react';
import { Link, useRouter } from '@/i18n/navigation';
import type { Locale } from '@/i18n/routing';

/**
 * The same page in the other language. It takes along what stands behind the question mark, such as the page
 * that someone wanted before signing in. That is read on the click, so the page can still be built ahead.
 */
export function LanguageLink({
  path,
  other,
  children,
}: {
  path: string;
  other: Locale;
  children: ReactNode;
}) {
  const router = useRouter();
  const onClick = (event: MouseEvent) => {
    if (!location.search || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    router.push(`${path}${location.search}`, { locale: other });
  };
  return (
    <Link
      href={path}
      locale={other}
      lang={other}
      onClick={onClick}
      className="inline-flex min-h-11 items-center rounded-control px-3 font-medium transition-colors hover:bg-ink/7"
    >
      {children}
    </Link>
  );
}
