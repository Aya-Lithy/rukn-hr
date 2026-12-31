import 'server-only';
import { getTranslations } from 'next-intl/server';
import { daysBetween } from '@/domain/date';
import { groupHolidays } from '@/domain/law/holidays';
import { Messages } from '@/i18n/messages';
import { getFormat, getNameOf } from '@/i18n/server';
import { listAccess } from '@/server/auth/access';
import type { Session } from '@/server/auth/accounts';
import { requireSession } from '@/server/auth/session';
import { addComingHolidays } from '@/server/company/commands';
import { getCompanySettings, type CompanySettings } from '@/server/company/queries';
import { orNotFound } from '@/server/page';
import { Page, PageHead } from '@/ui/page';
import { ViewLinks } from '@/ui/view-links';
import { AccessCard } from './access-card';
import { CompanyForm } from './company-form';
import { HolidaysCard } from './holidays-card';

const views = ['company', 'holidays', 'access'] as const;
type View = (typeof views)[number];

/** The few things a company decides for itself: its week, its holidays, and who may open Rukn. */
export async function SettingsView({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ scope }, search] = [await requireSession(), await searchParams];
  await addComingHolidays(scope);
  const settings = await orNotFound(getCompanySettings(scope));
  const view = views.find((one) => one === search.view) ?? 'company';
  const Part = { company: Company, holidays: Holidays, access: Access }[view];
  return (
    <Messages only={['settings']}>
      <Page>
        <Part scope={scope} settings={settings} />
      </Page>
    </Messages>
  );
}

interface Props {
  scope: Session['scope'];
  settings: CompanySettings;
}

async function Views({ current }: { current: View }) {
  const t = await getTranslations('settings.views');
  return (
    <ViewLinks
      label={t('label')}
      current={current}
      views={views.map((name) => ({
        name,
        label: t(name),
        href: name === 'company' ? '/settings' : `/settings?view=${name}`,
      }))}
    />
  );
}

async function Company({ settings }: Props) {
  const [t, format, nameOf] = [
    await getTranslations('settings.company'),
    await getFormat(),
    await getNameOf(),
  ];
  const { nameEn, nameAr, restDays, extraLeaveDays } = settings;
  // "Friday and Saturday", but also "Saturday and Sunday": the list starts where the rest starts.
  const start = restDays.find((day) => !restDays.includes((day + 6) % 7)) ?? 0;
  const days = restDays
    .toSorted((a, b) => ((a - start + 7) % 7) - ((b - start + 7) % 7))
    .map((day) => format.weekdayName(day));
  return (
    <>
      <PageHead title={t('heading', { count: days.length, days: format.list(days) })}>
        {t('about', { company: nameOf(settings) })}
      </PageHead>
      <Views current="company" />
      <CompanyForm saved={{ nameEn, nameAr, restDays, extraLeaveDays }} />
    </>
  );
}

async function Holidays({ settings: { holidays, today } }: Props) {
  const [t, tCommon] = [await getTranslations('settings.holidays'), await getTranslations('common')];
  const [format, nameOf] = [await getFormat(), await getNameOf()];
  const groups = groupHolidays(holidays);
  const [next] = groups;
  const when = next && tCommon('inDays', format.count(Math.max(0, daysBetween(today, next.from))));
  return (
    <>
      <PageHead
        title={next ? t('heading', { holiday: format.text(nameOf(next.days[0]!)), when: when! }) : t('none')}
      >
        {t('about')}
      </PageHead>
      <Views current="holidays" />
      <HolidaysCard holidays={groups} today={today} />
    </>
  );
}

async function Access({ scope, settings: { nameEn, nameAr } }: Props) {
  const [t, format, rows] = [
    await getTranslations('settings.access'),
    await getFormat(),
    await listAccess(scope),
  ];
  return (
    <>
      <PageHead title={t('heading', format.count(rows.filter((row) => row.role).length))}>
        {t('about')}
      </PageHead>
      <Views current="access" />
      <AccessCard rows={rows} company={{ nameEn, nameAr }} />
    </>
  );
}
