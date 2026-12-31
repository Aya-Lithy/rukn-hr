'use client';

import type { ComponentProps } from 'react';
import { cx } from './cx';
import { Icon, type IconName } from './icon';
import { Tooltip } from './tooltip';

/** A button that is only a picture. The label is required: it names the button and shows on hover. */
export function IconButton({
  icon,
  label,
  className,
  ...rest
}: Omit<ComponentProps<'button'>, 'aria-label' | 'children'> & { icon: IconName; label: string }) {
  return (
    <Tooltip text={label}>
      <button
        type="button"
        {...rest}
        aria-label={label}
        className={cx(
          'grid size-10 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-ink/7 hover:text-ink disabled:opacity-40',
          className,
        )}
      >
        <Icon name={icon} />
      </button>
    </Tooltip>
  );
}
