'use client';

import type { ComponentProps, ReactNode } from 'react';
import { buttonStyle, type Look, type Size } from './button-style';
import { cx } from './cx';
import { Icon, type IconName } from './icon';

type Props = ComponentProps<'button'> & {
  look?: Look;
  size?: Size;
  icon?: IconName;
  /** The work has started. The button keeps its size and the focus, but takes no second press. */
  busy?: boolean;
  children: ReactNode;
};

export function Button({
  look,
  size,
  icon,
  busy = false,
  className,
  children,
  onClick,
  type = 'button',
  ...rest
}: Props) {
  return (
    <button
      {...rest}
      type={type}
      aria-busy={busy || undefined}
      onClick={(event) => {
        if (busy) event.preventDefault();
        else onClick?.(event);
      }}
      className={buttonStyle(look, size, cx('relative', busy && 'cursor-progress', className))}
    >
      {icon && <Icon name={icon} className={cx(size === 'small' && 'size-4.5', busy && 'opacity-0')} />}
      <span className={cx('transition-opacity', busy && 'opacity-0')}>{children}</span>
      {busy && <Busy />}
    </button>
  );
}

/** Three square dots that take turns. */
export function Busy({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx('absolute inset-0 flex items-center justify-center gap-1.5', className)}
    >
      {[0, 200, 400].map((delay) => (
        <span
          key={delay}
          style={{ animationDelay: `${delay}ms` }}
          className="size-1.5 animate-breathe bg-current"
        />
      ))}
    </span>
  );
}
