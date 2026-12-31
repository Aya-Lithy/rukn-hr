import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense, type ReactNode } from 'react';
import { getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/server/auth/session';
import { cast, personas } from '@/server/demo/cast';
import { countWaiting } from '@/server/leave/queries';
import { listRefs } from '@/server/people/queries';
import type { Role } from '@/domain/access/can';
import { Logo } from '@/ui/logo';
import { Bone } from '@/ui/skeleton';
import { Toasts } from '@/ui/toast';
import { AccountMenu } from './account-menu';
import { DemoStrip } from './demo-strip';
import { RailLinks, Tabs } from './nav-links';
import { SearchButton, SearchPanel, SearchProvider } from './search';

/** The frame around every page of the app. The frame itself is static, and what depends on the person streams in. */
export async function Shell({ children }: { children: ReactNode }) {
  const t = await getTranslations('shell');
  return (
    <SearchProvider dialog={<Search />}>
      <a
        href="#page"
        className="sr-only z-50 rounded-control bg-ink px-4 py-3 font-semibold text-canvas focus:not-sr-only focus:fixed focus:start-3 focus:top-3"
      >
        {t('skip')}
      </a>
      <Suspense fallback={<div className="h-10 frame print:hidden" />}>
        <Strip />
      </Suspense>

      <header className="flex items-center justify-between gap-2 frame px-4 pt-1 pb-2 sm:px-6 rail:hidden print:hidden">
        <Brand />
        <div className="-me-2 flex items-center">
          <SearchButton small />
          <Suspense fallback={<span className="size-11" />}>
            <Account small />
          </Suspense>
        </div>
      </header>

      <div className="rail:grid rail:grid-cols-[var(--rail-width)_minmax(0,1fr)] print:block">
        <div className="sticky top-(--strip-height) hidden h-[calc(100dvh-var(--strip-height))] flex-col gap-4 overflow-y-auto frame px-3.5 pt-6 pb-4 rail:flex print:hidden">
          <div className="px-2.5 pb-2.5">
            <Brand />
          </div>
          <SearchButton />
          <nav aria-label={t('nav.label')} className="flex-1">
            <Suspense fallback={<RailBones />}>
              <Rail />
            </Suspense>
          </nav>
          <Suspense fallback={<Bone className="mx-3 h-10" />}>
            <Account />
          </Suspense>
        </div>
        <main
          id="page"
          tabIndex={-1}
          className="mx-auto w-full max-w-[82rem] min-w-0 px-4 pt-6 pb-32 outline-none sm:px-6 rail:px-10 rail:pt-10 rail:pb-20 print:p-0"
        >
          {children}
        </main>
      </div>

      <nav
        aria-label={t('nav.label')}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-raised pb-[env(safe-area-inset-bottom)] rail:hidden print:hidden"
      >
        <Suspense fallback={<div className="h-14" />}>
          <TabBar />
        </Suspense>
      </nav>
      <Toasts />
    </SearchProvider>
  );
}

async function Brand() {
  const [t, locale] = [await getTranslations('common'), await getLocale()];
  return (
    <Link href="/home" className="inline-flex min-h-8 items-center rounded-tag">
      <Logo locale={locale} label={t('rukn')} />
    </Link>
  );
}

const RailBones = () => (
  <div aria-hidden="true" className="grid gap-4 px-3 py-2.5">
    {['w-20', 'w-24', 'w-28', 'w-20'].map((width, index) => (
      <Bone key={index} className={`h-5 ${width}`} />
    ))}
  </div>
);

async function Rail() {
  const { scope } = await requireSession();
  return <RailLinks role={scope.role} waiting={countWaiting(scope)} />;
}

async function TabBar() {
  const { scope } = await requireSession();
  return <Tabs role={scope.role} waiting={countWaiting(scope)} />;
}

async function Search() {
  const { scope } = await requireSession();
  return <SearchPanel role={scope.role} people={listRefs(scope)} />;
}

async function Account({ small }: { small?: boolean }) {
  const { scope, person } = await requireSession();
  const [t, nameOf] = [await getTranslations('shell'), await getNameOf()];
  return (
    <AccountMenu
      small={small}
      name={nameOf(person)}
      role={t(`roles.${scope.role}`)}
      profileHref={`/people/${scope.employeeId}`}
      payslipsHref="/payslips"
    />
  );
}

async function Strip() {
  const { scope, company } = await requireSession();
  if (!company.demoUntil) return null;
  const nameOf = await getNameOf();
  const people = (Object.entries(personas) as [Role, number][]).map(([role, code]) => {
    const member = cast.find((one) => one.code === code);
    return { role, name: member ? nameOf(member) : '' };
  });
  return <DemoStrip role={scope.role} personas={people} />;
}
