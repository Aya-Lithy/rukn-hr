import { cx } from './cx';

export type Look = 'primary' | 'quiet' | 'plain' | 'danger' | 'onStrip' | 'plainOnStrip';
export type Size = 'normal' | 'small';

const looks: Record<Look, string> = {
  primary: 'border-ink bg-ink text-canvas hover:bg-ink/85',
  quiet: 'border-control/55 bg-surface text-ink hover:border-ink',
  plain: 'border-transparent text-ink hover:bg-ink/7',
  danger: 'border-late bg-late text-surface hover:bg-late/85',
  // On the dark strip, which stays dark in both themes.
  onStrip: 'border-strip-ink bg-strip-ink text-strip hover:bg-strip-ink/85 focus-visible:outline-strip-ink',
  plainOnStrip: 'border-strip-ink/45 text-strip-ink hover:border-strip-ink focus-visible:outline-strip-ink',
};
const sizes: Record<Size, string> = {
  normal: 'min-h-11 gap-2.5 px-4.5 py-2 text-base',
  small: 'min-h-9 gap-2 px-3 py-1 text-small',
};

/** One look for a button and for a link that acts like one. */
export const buttonStyle = (look: Look = 'primary', size: Size = 'normal', className?: string): string =>
  cx(
    'inline-flex items-center justify-center rounded-control border text-center leading-tight font-semibold no-underline select-none',
    'transition-[background-color,border-color,scale,opacity] active:scale-[0.985]',
    'disabled:opacity-45 aria-disabled:opacity-45',
    looks[look],
    sizes[size],
    className,
  );
