'use client';

import { Autocomplete } from '@base-ui/react/autocomplete';
import { Dialog } from '@base-ui/react/dialog';
import { useLocale, useTranslations } from 'next-intl';
import {
  createContext,
  Suspense,
  use,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import type { Role } from '@/domain/access/can';
import { useJobOf, useNameOf } from '@/i18n/client';
import { useRouter } from '@/i18n/navigation';
import { matches } from '@/i18n/search';
import type { PersonRef } from '@/server/people/refs';
import { cx } from '@/ui/cx';
import { Icon, type IconName } from '@/ui/icon';
import { backdropStyle } from '@/ui/overlay-style';
import { navOf } from './nav';

const SearchContext = createContext<() => void>(() => {});
/** The text lives outside the panel, so what someone types while the panel still loads is not lost. */
const TextContext = createContext<[string, (text: string) => void]>(['', () => {}]);

const inputStyle = 'min-h-14 w-full bg-transparent text-lead outline-none placeholder:text-muted';

interface Entry {
  id: string;
  label: string;
  about?: string;
  href: string;
  icon: IconName;
  words: string[];
}
type Group = { name: 'actions' | 'pages' | 'people'; items: Entry[] };

/** One key press to reach any person or page: Ctrl K, or ⌘ K on a Mac. */
export function SearchProvider({ children, dialog }: { children: ReactNode; dialog: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const t = useTranslations('shell.search');

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      // With an Arabic keyboard the same key writes «ن». Then its place on the keyboard counts.
      const isK = event.key.toLowerCase() === 'k' || (event.code === 'KeyK' && !/^[a-z]$/i.test(event.key));
      if ((event.metaKey || event.ctrlKey) && isK) {
        event.preventDefault();
        setOpen((now) => !now);
      }
    };
    addEventListener('keydown', onKeyDown);
    return () => removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <SearchContext value={() => setOpen(true)}>
      {children}
      <Dialog.Root
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(isOpen) => isOpen || setText('')}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className={cx(backdropStyle, 'z-40')} />
          <Dialog.Popup className="fixed inset-x-3 top-3 z-50 mx-auto max-w-xl overflow-hidden rounded-card border border-line bg-raised text-ink shadow-float transition-[opacity,translate] duration-150 ease-settle outline-none data-ending-style:opacity-0 data-starting-style:-translate-y-2 data-starting-style:opacity-0 sm:top-[12vh]">
            <Dialog.Title className="sr-only">{t('label')}</Dialog.Title>
            <SearchContext value={() => setOpen(false)}>
              <TextContext value={[text, setText]}>
                <Suspense fallback={<LoadingPanel />}>{dialog}</Suspense>
              </TextContext>
            </SearchContext>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </SearchContext>
  );
}

/** Already takes the text, and hands it over to the real panel. */
function LoadingPanel() {
  const t = useTranslations('shell.search');
  const [text, setText] = use(TextContext);
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon name="search" className="text-muted" />
        <input
          autoFocus
          aria-label={t('label')}
          placeholder={t('hint')}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={inputStyle}
        />
      </div>
      <div className="h-72" />
    </>
  );
}

export function SearchPanel({ role, people: loading }: { role: Role; people: Promise<PersonRef[]> }) {
  const t = useTranslations('shell');
  const locale = useLocale();
  const nameOf = useNameOf();
  const jobOf = useJobOf();
  const router = useRouter();
  const close = use(SearchContext);
  const people = use(loading);
  const [text, setText] = use(TextContext);

  const actions: Entry[] = [
    {
      id: 'ask',
      label: t(role === 'admin' ? 'search.recordLeave' : 'search.askLeave'),
      href: '/time-off/new',
      icon: 'timeOff',
      words: ['leave', 'vacation', 'holiday', 'إجازة'],
    },
    ...(role === 'admin'
      ? [
          {
            id: 'add',
            label: t('search.addPerson'),
            href: '/people/new',
            icon: 'plus',
            words: ['hire', 'new', 'تعيين', 'جديد'],
          } satisfies Entry,
        ]
      : []),
    {
      id: 'payslip',
      label: t('search.openPayslip'),
      href: '/payslips',
      icon: 'payslip',
      words: ['salary', 'pay', 'مرتب', 'راتب'],
    },
  ];
  const pages: Entry[] = navOf(role).map((item) => ({
    id: item.name,
    label: t(`nav.${item.name}`),
    href: item.href,
    icon: item.icon,
    words: [item.name],
  }));
  const everyone: Entry[] = people.map((person) => ({
    id: person.id,
    label: nameOf(person),
    about: jobOf(person),
    href: `/people/${person.id}`,
    icon: 'person',
    words: [person.nameEn, person.nameAr, person.jobEn, person.jobAr],
  }));

  const find = (items: Entry[]) =>
    text.trim() ? items.filter((item) => matches(text, [item.label, ...item.words])) : items;
  const groups: Group[] = [
    { name: 'actions' as const, items: find(actions) },
    // People come first once someone types a name, because that is what they usually look for.
    { name: 'people' as const, items: text.trim() ? find(everyone).slice(0, 8) : [] },
    { name: 'pages' as const, items: find(pages) },
  ].filter((group) => group.items.length > 0);

  return (
    <Autocomplete.Root
      inline
      open
      items={groups}
      filteredItems={groups}
      filter={null}
      autoHighlight="always"
      locale={locale}
      value={text}
      onValueChange={(value, details) => details.reason === 'item-press' || setText(value)}
      itemToStringValue={(item: Entry) => item.label}
    >
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon name="search" className="text-muted" />
        <Autocomplete.Input
          autoFocus
          onFocus={(event) => event.target.setSelectionRange(text.length, text.length)}
          aria-label={t('search.label')}
          placeholder={t('search.hint')}
          className={inputStyle}
        />
        <Dialog.Close className="rounded-tag border border-control/60 px-1.5 py-0.5 text-note text-muted hover:text-ink">
          Esc
        </Dialog.Close>
      </div>
      <Autocomplete.Empty className="px-4 py-8 text-muted empty:hidden">
        {groups.length === 0 ? t('search.nothing', { text }) : null}
      </Autocomplete.Empty>
      <Autocomplete.List className="max-h-[min(26rem,60dvh)] scroll-py-2 overflow-y-auto overscroll-contain p-2 empty:hidden">
        {(group: Group) => (
          <Autocomplete.Group key={group.name} items={group.items} className="pb-1">
            <Autocomplete.GroupLabel className="px-3 pt-2 pb-1 text-note font-medium text-muted">
              {t(`search.${group.name}`)}
            </Autocomplete.GroupLabel>
            <Autocomplete.Collection>
              {(item: Entry) => (
                <Autocomplete.Item
                  key={item.id}
                  value={item}
                  onClick={() => {
                    close();
                    router.push(item.href);
                  }}
                  className="flex min-h-11 cursor-default items-center gap-3 rounded-control px-3 py-1.5 outline-none select-none data-highlighted:bg-ink/7"
                >
                  <Icon name={item.icon} className="text-muted" />
                  <span className="min-w-0 flex-1 truncate font-medium">{item.label}</span>
                  {item.about && <span className="truncate text-small text-muted">{item.about}</span>}
                </Autocomplete.Item>
              )}
            </Autocomplete.Collection>
          </Autocomplete.Group>
        )}
      </Autocomplete.List>
      <p className="hidden border-t border-line px-4 py-2 text-note text-muted sm:block">
        {t('search.keys')}
      </p>
    </Autocomplete.Root>
  );
}

const never = () => () => {};
const useIsMac = () =>
  useSyncExternalStore(
    never,
    () => /mac|iphone|ipad/i.test(navigator.platform),
    () => false,
  );

export function SearchButton({ small = false }: { small?: boolean }) {
  const t = useTranslations('shell.search');
  const open = use(SearchContext);
  const isMac = useIsMac();
  if (small) {
    return (
      <button
        type="button"
        onClick={open}
        aria-label={t('open')}
        className="grid size-11 place-items-center rounded-control text-ink hover:bg-ink/7"
      >
        <Icon name="search" className="size-5.5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={open}
      aria-keyshortcuts="Control+K Meta+K"
      className="flex min-h-10 w-full items-center gap-3 rounded-control border border-control/55 px-3 text-start text-muted transition-colors hover:border-ink hover:text-ink"
    >
      <Icon name="search" />
      <span className="flex-1">{t('open')}</span>
      <kbd dir="ltr" aria-hidden="true" className="font-sans text-note">
        {isMac ? '⌘ K' : 'Ctrl K'}
      </kbd>
    </button>
  );
}
