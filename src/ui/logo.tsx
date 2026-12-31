import { cx } from './cx';

/** Rukn means corner. The mark is a corner and the square dot of Kufic writing. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cx('size-8 shrink-0', className)}>
      <rect width="32" height="32" rx="7" className="fill-ink" />
      <path d="M21.5 7v14.5H8" fill="none" strokeWidth="4.6" className="stroke-surface" />
      <rect x="9.6" y="9.4" width="4.8" height="4.8" className="fill-spark" />
    </svg>
  );
}

/** The word ركن in square Kufic, built from right angles only. */
export function Kufic({ className }: { className?: string }) {
  return (
    <svg viewBox="4 6 161 79" aria-hidden="true" className={className}>
      <g fill="none" stroke="currentColor" strokeWidth="10" strokeLinejoin="miter">
        <path d="M160 25V75H131" />
        <path d="M69 11H109V51H29" />
        <path d="M34 51V80H9V51" />
      </g>
      <rect x="16" y="22" width="10" height="10" className="fill-spark" />
    </svg>
  );
}
