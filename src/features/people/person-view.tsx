import 'server-only';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { IsoDate } from '@/domain/date';
import { Messages } from '@/i18n/messages';
import { getFormat, getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/server/auth/session';
import { idFrom, orNotFound } from '@/server/page';
import { getPerson, type PersonProfile } from '@/server/people/queries';
import { ButtonLink } from '@/ui/button-link';
import { Icon } from '@/ui/icon';
import { Notice } from '@/ui/notice';
import { Page, PageHead } from '@/ui/page';
import { PersonDeadlines } from '../deadlines/deadline-list';
import { RecentChanges } from '../history/recent-changes';
import { BalanceCard } from '../time-off/balance-card';
import { DetailsCard } from './details-card';
import { lengthOfWork, sayMonths } from './length';
import { PapersCard } from './papers-card';
import { PayCard } from './pay-card';
import { PersonMenu } from './person-menu';
import { PersonState } from './person-state';

const RECENT = 6;

/** One person. How much of the page there is depends on who is looking. */
export async function PersonView({ params }: { params: Promise<{ id: string }> }) {
  const [{ scope }, { id }] = [await requireSession(), await params];
  const profile = await orNotFound(getPerson(scope, idFrom(id)));
  const [t, tTimeOff, nameOf] = [
    await getTranslations('people'),
    await getTranslations('timeOff'),
    await getNameOf(),
  ];
  const { person, details, salaries, file, deadlines, history, today, openMonth } = profile;
  const name = nameOf(person);
  const isHr = openMonth !== null;
  const about = { employeeId: person.id, name };
  const jobAndTeam = [
    nameOf({ nameEn: person.jobEn, nameAr: person.jobAr }),
    person.department ? nameOf(person.department) : '',
  ];

  return (
    <Messages only={['people', 'payroll', 'deadlines', 'timeOff']}>
      <Page
        margin={
          history && (
            <RecentChanges
              entries={history.slice(0, RECENT)}
              title={t('profile.history')}
              href={`/history?of=${person.id}`}
            />
          )
        }
      >
        <PageHead
          back={{ href: '/people', label: t('title') }}
          title={name}
          actions={
            isHr && (
              <>
                <ButtonLink look="quiet" href={`/people/${person.id}/edit`}>
                  {t('profile.edit')}
                </ButtonLink>
                <ButtonLink look="quiet" href={`/time-off/new?for=${person.id}`}>
                  {t('profile.leave')}
                </ButtonLink>
                {!profile.isSelf && (
                  <PersonMenu {...about} hireDate={person.hireDate} endDate={person.endDate} today={today} />
                )}
              </>
            )
          }
        >
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-ink">{(await getFormat()).join(jobAndTeam)}</span>
            <PersonState
              person={{ ...person, away: profile.away, onProbation: person.probationEnd !== null }}
              today={today}
            />
          </p>
          <WhoIs profile={profile} />
        </PageHead>

        <div className="grid gap-5">
          {details === 'missing' && isHr && (
            <Notice
              tone="wait"
              title={t('profile.missing')}
              action={
                <ButtonLink href={`/people/${person.id}/edit`}>{t('profile.missingAction')}</ButtonLink>
              }
            >
              {t('profile.missingAbout')}
            </Notice>
          )}
          {deadlines && openMonth && (
            <PersonDeadlines
              deadlines={deadlines}
              today={today}
              openMonth={openMonth}
              title={t('profile.needs')}
            />
          )}
          {salaries && (
            <PayCard
              {...about}
              salaries={salaries}
              hasDisability={details !== 'missing' && details?.hasDisability === true}
              today={today}
              openMonth={openMonth}
            />
          )}
          {profile.seesBalance && (
            <BalanceCard scope={scope} employeeId={person.id} title={tTimeOff('title')} />
          )}
          {(details || file) && (
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <DetailsCard profile={profile} name={name} />
              {file && <PapersCard {...about} file={file} today={today} canEdit={isHr} />}
            </div>
          )}
          {!details && (
            <p className="flex items-start gap-2 text-small text-muted">
              <Icon name="info" className="mt-px size-4.5" />
              {t('profile.colleague', { name })}
            </p>
          )}
        </div>
      </Page>
    </Messages>
  );
}

/** How long someone has been here, who they report to and who reports to them. */
async function WhoIs({ profile: { person, manager, reports, today } }: { profile: PersonProfile }) {
  const [t, tCommon, format, nameOf] = [
    await getTranslations('people.profile'),
    await getTranslations('common'),
    await getFormat(),
    await getNameOf(),
  ];
  const link = (id: string) =>
    function PersonLink(chunks: ReactNode) {
      return (
        <Link href={`/people/${id}`} className="link">
          {chunks}
        </Link>
      );
    };
  return (
    <p>
      {sayWork(person)} {manager && t.rich('reportsTo', { name: nameOf(manager), person: link(manager.id) })}{' '}
      {reports.length > 0 && t('leads', { names: format.list(reports.map(nameOf)) })}
    </p>
  );

  function sayWork({ hireDate, endDate }: { hireDate: IsoDate; endDate: IsoDate | null }): string {
    if (hireDate > today) return t('starts', { date: format.date(hireDate) });
    if (endDate) return t(endDate < today ? 'left' : 'leaves', { date: format.date(endDate) });
    const months = lengthOfWork(hireDate, today);
    const date = format.date(hireDate);
    return months > 0
      ? t('here', { length: sayMonths(months, format, tCommon), date })
      : t('fresh', { date });
  }
}
