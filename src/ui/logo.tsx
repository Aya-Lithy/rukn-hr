import type { Locale } from '@/i18n/routing';
import { cx } from './cx';

/*
 * Rukn means corner.
 *
 * In square Kufic, the Arabic writing that has only right angles, the letter ر is a corner. Turn it half way
 * round and it is a small Latin r. The mark is these two corners with a number between them: two languages that
 * hold the same number. It looks the same upside down, so it never has to turn around for Arabic.
 *
 * All of it is drawn on whole units. `icon.svg` and the pictures for other sites repeat these shapes.
 */

/** The r, the number and the ر. For icons, and next to the name. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cx('size-6 shrink-0', className)}>
      <path
        d="M2.5 20V2.5H13M21.5 4V21.5H11"
        fill="none"
        stroke="currentColor"
        strokeWidth="5"
        strokeMiterlimit="10"
      />
      <path d="M9 9h6v6H9z" className="fill-spark" />
    </svg>
  );
}

/** The word ركن in square Kufic: every line is as wide as the space beside it. */
export function Kufic({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 9 6" aria-hidden="true" className={cx('shrink-0', className)}>
      <path d="M8.5 0v5.5H6M2 .5h4.5v3h-2v2H.5V2" fill="none" stroke="currentColor" />
      <path d="M2 2h1v1H2z" className="fill-spark" />
    </svg>
  );
}

/** The name in Latin letters, cut from the same corners. The k stands as tall as the mark. */
function Latin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 63 24" aria-hidden="true" className={cx('shrink-0', className)}>
      <path
        d="M2 24V10h8M15 8v14h11M26 8v16M34 0v24M50 24V10h11v14"
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path d="M36 13.6 40.8 8H46l-7 8 7.2 8H41l-5-5.6h-1v-4.8z" fill="currentColor" />
    </svg>
  );
}

/** The name of the product, for the top of a page. In Arabic the word itself is the logo. */
export function Logo({ locale, label }: { locale: Locale; label: string }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      {locale === 'ar' ? (
        <Kufic className="h-7.5" />
      ) : (
        <>
          <Mark />
          <Latin className="h-6" />
        </>
      )}
      <span className="sr-only">{label}</span>
    </span>
  );
}
