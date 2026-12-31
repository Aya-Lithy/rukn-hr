'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button } from './button';
import { cx } from './cx';
import { Icon } from './icon';

/** Stands where a line of work stood, says what happened, and offers the way back. */
export function SettledLine({
  children,
  good = true,
  busy,
  onUndo,
}: {
  children: ReactNode;
  /** A cross instead of a tick, for a "no". */
  good?: boolean;
  busy?: boolean;
  onUndo?: () => void;
}) {
  const t = useTranslations('common');
  const line = useRef<HTMLDivElement>(null);

  // The button that was pressed is gone. Without this, a keyboard would be sent back to the top of the page.
  useEffect(
    () => (line.current?.querySelector('button') ?? line.current)?.focus({ preventScroll: true }),
    [],
  );

  // After Undo this line is gone too. If it had the focus, the list item around it takes over.
  useLayoutEffect(() => {
    const here = line.current;
    return () => {
      if (here?.contains(document.activeElement)) here.closest('li')?.focus({ preventScroll: true });
    };
  }, []);

  return (
    <div ref={line} tabIndex={-1} className="flex min-h-9 animate-arrive items-center gap-3 rounded-tag">
      <Icon name={good ? 'check' : 'cross'} className={cx(good ? 'text-good' : 'text-muted')} />
      <p role="status" className="min-w-0 flex-1">
        {children}
      </p>
      {onUndo && (
        <Button size="small" look="plain" icon="undo" busy={busy} onClick={onUndo}>
          {t('undo')}
        </Button>
      )}
    </div>
  );
}
