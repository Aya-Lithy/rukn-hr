'use client';

import { Popover } from '@base-ui/react/popover';
import { useState, type ReactNode } from 'react';
import { cx } from './cx';
import { popupStyle } from './overlay-style';

export type GlanceHandle = Popover.Handle<ReactNode>;

/** One small window for all the marks of a chart. */
export function useGlance(): GlanceHandle {
  const [handle] = useState(() => Popover.createHandle<ReactNode>());
  return handle;
}

/**
 * A mark in a chart that has more to tell. A mouse opens it by pointing, and a finger or a keyboard by
 * pressing, so nobody is left out.
 */
export function GlanceMark({
  handle,
  label,
  details,
  className,
  style,
  children,
}: {
  handle: GlanceHandle;
  /** The whole story in one sentence, for a screen reader. */
  label: string;
  details: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  children?: ReactNode;
}) {
  return (
    <Popover.Trigger
      handle={handle}
      payload={details}
      openOnHover
      delay={60}
      aria-label={label}
      className={className}
      style={style}
    >
      {children}
    </Popover.Trigger>
  );
}

export function GlanceWindow({ handle }: { handle: GlanceHandle }) {
  return (
    <Popover.Root handle={handle}>
      {({ payload }) => (
        <Popover.Portal>
          <Popover.Positioner side="top" sideOffset={6} collisionPadding={8} className="z-50">
            <Popover.Popup
              initialFocus={false}
              className={cx(popupStyle, 'max-w-72 px-3.5 py-2.5 text-small')}
            >
              {payload}
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      )}
    </Popover.Root>
  );
}
