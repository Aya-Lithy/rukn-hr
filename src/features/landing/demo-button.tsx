'use client';

import { useLocale } from 'next-intl';
import type { ReactNode } from 'react';
import { Button } from '@/ui/button';
import type { Look, Size } from '@/ui/button-style';
import { openDemo } from '../shell/actions';
import { useAct } from '../use-act';

/** Opens a private demo company. No form and no email: the product has to earn those first. */
export function DemoButton({
  children,
  look,
  size,
  className,
}: {
  children: ReactNode;
  look?: Look;
  size?: Size;
  className?: string;
}) {
  const locale = useLocale();
  const { busy, run } = useAct();
  return (
    <Button
      data-demo
      look={look}
      size={size}
      busy={busy}
      className={className}
      onClick={() => run(() => openDemo(locale))}
    >
      {children}
    </Button>
  );
}
