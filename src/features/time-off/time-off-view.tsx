import 'server-only';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { can } from '@/domain/access/can';
import { isYearMonth, monthOf, shiftMonth, type YearMonth } from '@/domain/date';
import { Messages } from '@/i18n/messages';
import { getFormat } from '@/i18n/server';
import { requireSession } from '@/server/auth/session';
import { thisMonth } from '@/server/clock';
import type { Session } from '@/server/auth/accounts';
import {
  getTeamCalendar,
  listBalances,
  listRecentRequests,
  listRequestsOf,
  listWaiting,
} from '@/server/leave/queries';
import { getTeamHome } from '@/server/home/queries';
import { ButtonLink } from '@/ui/button-link';
import { Card, CardHead, Empty } from '@/ui/card';
import { Page, PageHead } from '@/ui/page';
import { BoneRows } from '@/ui/skeleton';
import { ViewLinks } from '@/ui/view-links';
import { HolidaysAhead } from '../home/team-margin';
import { BalanceCard } from './balance-card';
import { BalancesTable } from './balances-table';
import { RequestRows } from './own-requests';
import { TeamCalendar } from './team-calendar';
import { WaitingCard } from './waiting-card';

type View = 'calendar' | 'requests' | 'balances' | 'mine';

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Leave, for everyone: who waits for an answer, who is away, and how many days are left. */
export async function TimeOffView({ searchParams }: { searchParams: Search }) {
  const [{ scope }, search] = [await requireSession(), await searchParams];
  const [t, format] = [await getTranslations('timeOff'), await getFormat()];
  const isHr = can(scope, 'leave.adjust');
  const answers = scope.role !== 'employee';
  const [waiting, { holidays }] = await Promise.all([listWaiting(scope), getTeamHome(scope)]);

  const open: View[] = isHr
    ? ['calendar', 'requests', 'balances', 'mine']
    : answers
      ? ['calendar', 'requests', 'mine']
      : [];
  const view = open.find((one) => one === search.view) ?? 'calendar';
  const month = isYearMonth(search.month) ? search.month : thisMonth();

  return (
    <Messages only={['timeOff']}>
      <Page
        margin={
          <div className="max-w-md margin:pt-2">
            <HolidaysAhead holidays={holidays} />
          </div>
        }
      >
        <PageHead
          title={
            !answers
              ? t('title')
              : waiting.length > 0
                ? t('waiting.some', format.count(waiting.length))
                : t('waiting.none')
          }
          actions={
            <ButtonLink href="/time-off/new" icon="plus">
              {t(isHr ? 'ask.record' : 'ask.action')}
            </ButtonLink>
          }
        >
          {answers && waiting.length === 0 && t('waiting.noneAbout')}
        </PageHead>

        <WaitingCard requests={waiting} title={t('waiting.title')} hideTitle className="mb-7" />
        {open.length > 0 && (
          <ViewLinks
            label={t('views.label')}
            current={view}
            views={open.map((name) => ({
              name,
              label: t(`views.${name}`),
              href: name === 'calendar' ? '/time-off' : `/time-off?view=${name}`,
            }))}
          />
        )}
        <Suspense
          // Another view starts with bones. Another month keeps the old one on the screen until it is there.
          key={view}
          fallback={
            <Card>
              <BoneRows rows={6} />
            </Card>
          }
        >
          {!answers && <Mine scope={scope} />}
          {(!answers || view === 'calendar') && (
            <Calendar scope={scope} month={month} className={answers ? undefined : 'mt-5'} />
          )}
          {answers && view === 'mine' && <Mine scope={scope} />}
          {answers && view === 'requests' && <Requests scope={scope} />}
          {isHr && view === 'balances' && <Balances scope={scope} />}
        </Suspense>
      </Page>
    </Messages>
  );
}

async function Calendar({
  scope,
  month,
  className,
}: {
  scope: Session['scope'];
  month: YearMonth;
  className?: string;
}) {
  const calendar = await getTeamCalendar(scope, month);
  const now = monthOf(calendar.today);
  const hrefOf = (one: YearMonth) => (one === now ? '/time-off' : `/time-off?month=${one}`);
  return (
    <div className={className}>
      <TeamCalendar
        calendar={calendar}
        hrefOf={{
          before: hrefOf(shiftMonth(month, -1)),
          after: hrefOf(shiftMonth(month, 1)),
          now: month === now ? null : hrefOf(now),
        }}
      />
    </div>
  );
}

async function Mine({ scope }: { scope: Session['scope'] }) {
  const [t, requests] = [await getTranslations('timeOff'), await listRequestsOf(scope, scope.employeeId)];
  return (
    <div className="grid gap-5">
      <BalanceCard scope={scope} employeeId={scope.employeeId} title={t('views.mine')} />
      <Card>
        <CardHead title={t('mine.title')} />
        {requests.length > 0 ? <RequestRows requests={requests} /> : <Empty title={t('mine.none')} />}
      </Card>
    </div>
  );
}

async function Requests({ scope }: { scope: Session['scope'] }) {
  const [t, requests] = [await getTranslations('timeOff.requests'), await listRecentRequests(scope)];
  return (
    <Card>
      <CardHead title={t('title')} />
      {requests.length > 0 ? <RequestRows requests={requests} named /> : <Empty title={t('none')} />}
    </Card>
  );
}

async function Balances({ scope }: { scope: Session['scope'] }) {
  const { year, rows } = await listBalances(scope);
  return <BalancesTable year={year} rows={rows} />;
}
