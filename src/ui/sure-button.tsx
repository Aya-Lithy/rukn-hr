'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from './button';
import type { Look } from './button-style';

/**
 * Asks "are you sure?" in the place of the button itself. For small things that cannot be undone and are not
 * worth a dialog. Looking away, or Escape, means no.
 */
export function SureButton({
  children,
  sure,
  onSure,
  busy,
  look = 'plain',
  label,
}: {
  children: ReactNode;
  sure: string;
  onSure: () => void;
  busy?: boolean;
  look?: Look;
  /** For a screen reader, when the button alone does not say what it is about. */
  label?: string;
}) {
  const [asking, setAsking] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const escaped = useRef(false);

  // One button takes the place of the other, so the focus has to follow. After a click elsewhere it stays there.
  useEffect(() => {
    if (asking || escaped.current) ref.current?.querySelector('button')?.focus();
    escaped.current = false;
  }, [asking]);

  return (
    <span ref={ref} className="inline-flex">
      {asking ? (
        <Button
          key="sure"
          size="small"
          look="danger"
          busy={busy}
          // The second click of a double click lands here before anyone could read the question.
          onClick={(event) => event.detail > 1 || onSure()}
          onBlur={() => busy || setAsking(false)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            escaped.current = true;
            setAsking(false);
          }}
        >
          {sure}
        </Button>
      ) : (
        <Button key="ask" size="small" look={look} aria-label={label} onClick={() => setAsking(true)}>
          {children}
        </Button>
      )}
    </span>
  );
}
