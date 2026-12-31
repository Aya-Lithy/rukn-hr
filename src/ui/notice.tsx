import type { ReactNode } from 'react';
import { cx } from './cx';
import { Icon, type IconName } from './icon';

type Tone = 'wait' | 'late' | 'plain';

const tones: Record<Tone, { box: string; icon: IconName }> = {
  wait: { box: 'border-wait/60 bg-wait-soft', icon: 'warning' },
  late: { box: 'border-late/50 bg-late-soft', icon: 'warning' },
  plain: { box: 'border-line bg-surface', icon: 'info' },
};

/** Something to know before going on, with the way to settle it. */
export function Notice({
  tone = 'plain',
  title,
  children,
  action,
  className,
}: {
  tone?: Tone;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const { box, icon } = tones[tone];
  return (
    <section
      className={cx(
        'flex flex-wrap items-center gap-x-6 gap-y-3 rounded-card border px-5 py-4',
        box,
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 basis-72 items-start gap-3">
        <Icon name={icon} className="mt-0.5" />
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {children && <div className="text-small">{children}</div>}
        </div>
      </div>
      {action}
    </section>
  );
}
