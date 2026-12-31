'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useFormat } from '@/i18n/client';
import { Icon } from '@/ui/icon';

const VISIBLE = 4;

/** A number that is nobody else's business. It stays covered until someone asks, in case others see the screen. */
export function Secret({ value, name }: { value: string; name: string }) {
  const t = useTranslations('common');
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const covered = '•'.repeat(value.length - VISIBLE) + value.slice(-VISIBLE);
  return (
    <span className="inline-flex items-center gap-2">
      <bdi dir="ltr" className="tabular-nums">
        {format.text(open ? value : covered)}
      </bdi>
      <button
        type="button"
        aria-pressed={open}
        aria-label={`${t('show')}: ${name}`}
        onClick={() => setOpen((now) => !now)}
        className="-my-1 grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-ink/7 hover:text-ink aria-pressed:text-ink"
      >
        <Icon name="eye" className="size-4.5" />
      </button>
    </span>
  );
}
