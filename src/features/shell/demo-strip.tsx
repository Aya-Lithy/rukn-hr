'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { Role } from '@/domain/access/can';
import { useFormat } from '@/i18n/client';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Menu, MenuChoices, MenuItem, MenuLine } from '@/ui/menu';
import { useAct } from '../use-act';
import { signOut, switchPersona } from './actions';

/** Says that nothing here is real, and lets a visitor look at the same company through other eyes. */
export function DemoStrip({
  role,
  personas,
}: {
  role: Role;
  personas: readonly { role: Role; name: string }[];
}) {
  const t = useTranslations('shell');
  const locale = useLocale();
  const format = useFormat();
  const { busy, run } = useAct();
  const you = personas.find((persona) => persona.role === role);

  const choose = (next: Role) => next === role || run(() => switchPersona(next, locale));

  return (
    <div data-strip className="bg-strip text-strip-ink rail:sticky rail:top-0 rail:z-30 print:hidden">
      <div className="mx-auto flex h-10 max-w-[94rem] items-center justify-between gap-4 px-4 text-note sm:px-6">
        <p className="py-1.5">
          <span className="sm:hidden">{t('demo.short')}</span>
          <span className="max-sm:hidden">{t('demo.about')}</span>
        </p>
        <Menu
          trigger={
            <button
              type="button"
              aria-busy={busy}
              className={cx(
                '-me-2 flex min-h-10 items-center gap-1.5 rounded-tag px-2 font-medium transition-opacity hover:underline hover:underline-offset-4 focus-visible:outline-strip-ink',
                busy && 'opacity-60',
              )}
            >
              {t('demo.you', { name: you?.name ?? '', role: t(`demo.roles.${role}`) })}
              <Icon name="down" className="size-4" />
            </button>
          }
        >
          <MenuChoices<Role>
            label={t('demo.switch')}
            value={role}
            onChange={choose}
            options={personas.map((persona) => ({
              value: persona.role,
              label: format.join([persona.name, t(`demo.roles.${persona.role}`)]),
              about: t(`demo.${persona.role}`),
            }))}
          />
          <MenuLine />
          <MenuItem icon="signOut" onClick={() => run(() => signOut(locale))}>
            {t('demo.leave')}
          </MenuItem>
        </Menu>
      </div>
    </div>
  );
}
