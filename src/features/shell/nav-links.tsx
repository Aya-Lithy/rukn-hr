'use client';

import { useTranslations } from 'next-intl';
import { use, useLayoutEffect, useState } from 'react';
import type { Role } from '@/domain/access/can';
import { useFormat } from '@/i18n/client';
import { Link, usePathname } from '@/i18n/navigation';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Sheet } from '@/ui/sheet';
import { isCurrent, navOf, tabsOf, type NavItem } from './nav';

/** How many requests wait for an answer. It comes later than the links, and the links do not wait for it. */
function WaitingBadge({ waiting, small = false }: { waiting: Promise<number>; small?: boolean }) {
  const t = useTranslations('shell.nav');
  const format = useFormat();
  const count = use(waiting);
  if (count === 0) return null;
  return (
    <span
      className={cx(
        'grid place-items-center rounded-tag bg-wait text-[#3a2800] tabular-nums',
        small
          ? 'absolute -end-2.5 -top-1.5 h-4.5 min-w-4.5 px-1 text-[0.6875rem] leading-none font-semibold'
          : 'ms-auto h-5.5 min-w-5.5 px-1.5 text-note leading-none font-semibold',
      )}
    >
      <span aria-hidden="true">{format.number(count)}</span>
      <span className="sr-only">{t('waiting', format.count(count))}</span>
    </span>
  );
}

export function RailLinks({ role, waiting }: { role: Role; waiting: Promise<number> }) {
  const t = useTranslations('shell.nav');
  const pathname = usePathname();
  return (
    <ul className="grid gap-0.5">
      {navOf(role).map((item) => {
        const current = isCurrent(pathname, item.href);
        return (
          <li key={item.name}>
            <Link
              href={item.href}
              aria-current={current ? 'page' : undefined}
              className={cx(
                'flex min-h-10 items-center gap-3 rounded-control px-3 py-1.5 font-medium transition-colors',
                current ? 'bg-surface text-ink' : 'text-muted hover:bg-ink/5 hover:text-ink',
              )}
            >
              <Icon name={item.icon} />
              {t(item.name)}
              {item.name === 'timeOff' && <WaitingBadge waiting={waiting} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

const tabStyle = (current: boolean) =>
  cx(
    'relative flex min-h-14 w-full flex-col items-center justify-center gap-0.5 px-1 pt-1.5 pb-1 text-[0.75rem] leading-tight font-medium',
    current ? 'text-ink' : 'text-muted',
  );
const Here = () => <span aria-hidden="true" className="absolute inset-x-4 top-0 h-[3px] bg-ink" />;

export function Tabs({ role, waiting }: { role: Role; waiting: Promise<number> }) {
  const t = useTranslations('shell.nav');
  const pathname = usePathname();
  const { tabs, rest } = tabsOf(role);
  const [open, setOpen] = useState(false);
  const inRest = rest.some((item) => isCurrent(pathname, item.href));

  useLayoutEffect(() => () => setOpen(false), [pathname]);

  const tab = (item: NavItem) => {
    const current = isCurrent(pathname, item.href);
    return (
      <li key={item.name} className="flex-1">
        <Link href={item.href} aria-current={current ? 'page' : undefined} className={tabStyle(current)}>
          {current && <Here />}
          <span className="relative">
            <Icon name={item.icon} className="size-5.5" />
            {item.name === 'timeOff' && <WaitingBadge waiting={waiting} small />}
          </span>
          {t(item.name)}
        </Link>
      </li>
    );
  };

  return (
    <>
      <ul className="mx-auto flex max-w-xl">
        {tabs.map(tab)}
        {rest.length > 0 && (
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-haspopup="dialog"
              className={tabStyle(inRest)}
            >
              {inRest && <Here />}
              <Icon name="dots" className="size-5.5" />
              {t('more')}
            </button>
          </li>
        )}
      </ul>
      <Sheet open={open} onOpenChange={setOpen} title={t('more')}>
        <ul className="grid gap-1 pb-2">
          {rest.map((item) => (
            <li key={item.name}>
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                aria-current={isCurrent(pathname, item.href) ? 'page' : undefined}
                className="flex min-h-12 items-center gap-3 rounded-control px-2 font-medium aria-[current]:bg-ink/7"
              >
                <Icon name={item.icon} className="text-muted" />
                {t(item.name)}
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
