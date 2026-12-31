import type { ReactNode } from 'react';
import { cx } from './cx';

type Tone = 'plain' | 'wait' | 'late' | 'done';

const tones: Record<Tone, string> = {
  plain: 'bg-ink/8 text-muted',
  wait: 'bg-wait-soft text-wait-ink',
  late: 'bg-late-soft text-late-ink',
  done: 'bg-ink/8 text-ink',
};

/** One or two words about the state of something. The word carries the meaning, and the colour only helps. */
export function Tag({
  tone = 'plain',
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded-tag px-2 py-0.5 text-note font-medium whitespace-nowrap forced-colors:border',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
