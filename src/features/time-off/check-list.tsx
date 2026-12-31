'use client';

import type { Check } from '@/domain/leave/request';
import { useSay } from '@/i18n/client';
import { cx } from '@/ui/cx';
import { Icon, type IconName } from '@/ui/icon';

const looks: Record<Check['level'], { icon: IconName; tone: string }> = {
  pass: { icon: 'check', tone: 'text-good' },
  warn: { icon: 'info', tone: 'text-wait-ink' },
  block: { icon: 'cross', tone: 'text-late' },
};

/** What the law and the balance say about a request. Problems come first. */
export function CheckList({ checks }: { checks: readonly Check[] }) {
  const say = useSay();
  const order = ['block', 'warn', 'pass'];
  return (
    <ul className="grid gap-2 text-small">
      {checks
        .toSorted((a, b) => order.indexOf(a.level) - order.indexOf(b.level))
        .map((check) => (
          <li key={check.id} className="flex items-start gap-2">
            <Icon name={looks[check.level].icon} className={cx('mt-0.5 size-4.5', looks[check.level].tone)} />
            <span className={cx(check.level === 'block' && 'font-medium')}>{say.phrase(check.message)}</span>
          </li>
        ))}
    </ul>
  );
}
