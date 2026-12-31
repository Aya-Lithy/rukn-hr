'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useFormat } from '@/i18n/client';
import type { Digits } from '@/i18n/format';
import { usePathname, useRouter } from '@/i18n/navigation';
import { DIGITS_COOKIE, isTheme, THEME_COOKIE, themes, type Theme } from '@/i18n/preferences';
import type { IconName } from '@/ui/icon';
import { Icon } from '@/ui/icon';
import { Menu, MenuChoices, MenuItem, MenuLine, MenuLink } from '@/ui/menu';
import { useAct } from '../use-act';
import { signOut } from './actions';

const remember = (name: string, value: string) => {
  document.cookie = `${name}=${value}; path=/; max-age=31536000; samesite=lax`;
};

const themeIcons: Record<Theme, IconName> = { system: 'monitor', light: 'sun', dark: 'moon' };

/** Inside the menu, so it only runs in the browser, where the current theme is known. */
export function ThemeChoices() {
  const t = useTranslations('shell.account');
  const [theme, setTheme] = useState<Theme>(() => {
    const now = document.documentElement.dataset.theme;
    return isTheme(now) ? now : 'system';
  });
  return (
    <MenuChoices
      label={t('theme')}
      value={theme}
      onChange={(next) => {
        setTheme(next);
        remember(THEME_COOKIE, next);
        if (next === 'system') delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = next;
      }}
      options={themes.map((value) => ({ value, label: t(`themes.${value}`), icon: themeIcons[value] }))}
    />
  );
}

function DigitChoices() {
  const t = useTranslations('shell.account');
  const router = useRouter();
  const [, startTransition] = useTransition();
  const { digits } = useFormat();
  return (
    <MenuChoices<Digits>
      label={t('digits')}
      value={digits}
      onChange={(next) => {
        remember(DIGITS_COOKIE, next);
        startTransition(() => router.refresh());
      }}
      options={[
        { value: 'arab', label: '١٢٣' },
        { value: 'latn', label: '123' },
      ]}
    />
  );
}

/** The same page in the other language. */
export function useOtherLanguage(): { switchTo: () => void; label: string; lang: string } {
  const locale = useLocale();
  const t = useTranslations('shell.account');
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const other = locale === 'ar' ? 'en' : 'ar';
  return {
    label: t('otherLanguage'),
    lang: other,
    switchTo: () =>
      router.replace(search ? `${pathname}?${search}` : pathname, { locale: other, scroll: false }),
  };
}

export function AccountMenu({
  name,
  role,
  profileHref,
  payslipsHref,
  small = false,
}: {
  name: string;
  role: string;
  profileHref: string;
  payslipsHref: string;
  small?: boolean;
}) {
  const t = useTranslations('shell.account');
  const locale = useLocale();
  const other = useOtherLanguage();
  const { busy, run } = useAct();

  return (
    <Menu
      align={small ? 'end' : 'start'}
      side={small ? 'bottom' : 'top'}
      trigger={
        small ? (
          <button
            type="button"
            aria-label={`${t('open')}: ${name}`}
            className="grid size-11 place-items-center rounded-control text-ink hover:bg-ink/7"
          >
            <Icon name="person" className="size-5.5" />
          </button>
        ) : (
          <button
            type="button"
            className="flex w-full items-center gap-3 rounded-control px-3 py-2 text-start transition-colors hover:bg-ink/5 data-popup-open:bg-ink/7"
          >
            <span className="sr-only">{t('open')}: </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate leading-snug font-medium">{name}</span>
              <span className="block truncate text-note text-muted">{role}</span>
            </span>
            <Icon name="down" className="size-4.5 rotate-180 text-muted" />
          </button>
        )
      }
    >
      <MenuLink href={profileHref} icon="person">
        {t('profile')}
      </MenuLink>
      <MenuLink href={payslipsHref} icon="payslip">
        {t('payslips')}
      </MenuLink>
      <MenuLine />
      <MenuItem icon="globe" onClick={other.switchTo}>
        <span lang={other.lang} dir="auto">
          {other.label}
        </span>
      </MenuItem>
      {locale === 'ar' && <DigitChoices />}
      <ThemeChoices />
      <MenuLine />
      <MenuItem icon="signOut" disabled={busy} onClick={() => run(() => signOut(locale))}>
        {t('signOut')}
      </MenuItem>
    </Menu>
  );
}
