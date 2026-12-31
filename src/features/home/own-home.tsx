import 'server-only';
import { getTranslations } from 'next-intl/server';
import { Messages } from '@/i18n/messages';
import { getFormat, getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import type { Session } from '@/server/auth/accounts';
import { getTeamHome, type TeamHome } from '@/server/home/queries';
import { listRequestsOf, listWaiting, type LeaveRequestView } from '@/server/leave/queries';
import { listMyPayslips } from '@/server/payroll/queries';
import { ButtonLink } from '@/ui/button-link';
import { Card, CardHead } from '@/ui/card';
import { Page, PageHead } from '@/ui/page';
import { BalanceCard } from '../time-off/balance-card';
import { RequestRows } from '../time-off/own-requests';
import { WaitingCard } from '../time-off/waiting-card';
import { getHello } from './hello';
import { TeamMargin } from './team-margin';

const SHOWN_REQUESTS = 3;

/** For everyone who is not HR: their own days and their own pay. A manager also sees who waits for them. */
export async function OwnHome({ scope, name }: { scope: Session['scope']; name: string }) {
  const [team, waiting, requests, payslips] = await Promise.all([
    getTeamHome(scope),
    listWaiting(scope),
    listRequestsOf(scope, scope.employeeId, 12),
    listMyPayslips(scope),
  ]);
  const [t, tTimeOff, format, hello] = [
    await getTranslations('home'),
    await getTranslations('timeOff'),
    await getFormat(),
    await getHello(name),
  ];
  // What is still to come matters more than what is over.
  const ahead = requests.filter((request) => request.status !== 'cancelled' && request.end >= team.today);
  const shown = [...ahead.reverse(), ...requests.filter((request) => !ahead.includes(request))].slice(
    0,
    SHOWN_REQUESTS,
  );
  const [latest] = payslips;

  return (
    <Messages only={['home', 'timeOff', 'payroll']}>
      <Page margin={<TeamMargin away={team.away} holidays={team.holidays} />}>
        <PageHead above={format.date(team.today, 'weekday')} title={hello}>
          {await sayNow(scope, team, waiting.length, ahead)}
        </PageHead>
        <div className="grid gap-5">
          <WaitingCard requests={waiting} title={t('waitingTitle')} />
          <BalanceCard
            scope={scope}
            employeeId={scope.employeeId}
            title={t('leave.title')}
            action={
              <ButtonLink href="/time-off/new" icon="plus">
                {tTimeOff('ask.action')}
              </ButtonLink>
            }
          />
          <div className="grid items-start gap-5 sm:grid-cols-2">
            <Card className="px-5 pt-4 pb-5 sm:px-6">
              <h2 className="voice text-heading">{t('payslip.title')}</h2>
              {latest ? (
                <>
                  <p className="mt-2 text-small text-muted">{format.month(latest.month)}</p>
                  <p className="voice text-title tabular-nums">{format.money(latest.net)}</p>
                  <ButtonLink href={`/payslips/${latest.month}`} look="quiet" className="mt-4">
                    {t('payslip.open', { month: format.monthName(latest.month) })}
                  </ButtonLink>
                </>
              ) : (
                <p className="mt-1 text-muted">{t('payslip.none')}</p>
              )}
            </Card>
            <Card>
              <CardHead title={tTimeOff('mine.title')}>
                {requests.length > shown.length && (
                  <Link href="/time-off" className="link text-small font-medium">
                    {(await getTranslations('common'))('all')}
                  </Link>
                )}
              </CardHead>
              {shown.length > 0 ? (
                <RequestRows requests={shown} />
              ) : (
                <p className="px-5 pt-1 pb-5 text-muted sm:px-6">{tTimeOff('mine.none')}</p>
              )}
            </Card>
          </div>
        </div>
      </Page>
    </Messages>
  );
}

/** The one sentence that this person should read today. */
async function sayNow(
  scope: Session['scope'],
  team: TeamHome,
  waiting: number,
  ahead: readonly LeaveRequestView[],
): Promise<string> {
  const [t, tCommon, format, nameOf] = [
    await getTranslations('home.now'),
    await getTranslations('common'),
    await getFormat(),
    await getNameOf(),
  ];
  if (waiting > 0) return t('requests', format.count(waiting));
  const away = team.away.find(({ person }) => person.id === scope.employeeId);
  if (away) return t('onLeave', { date: format.date(away.until, 'day') });
  const asked = ahead.find((request) => request.status === 'waiting');
  if (asked) return t('asked', { days: format.range(asked.start, asked.end) });
  const [holiday] = team.holidays;
  if (!holiday) return t('nothing');
  if (holiday.inDays === 0) return t('holidayToday', { name: format.text(nameOf(holiday)) });
  return t('holiday', {
    name: format.text(nameOf(holiday)),
    when: tCommon('inDays', format.count(holiday.inDays)),
  });
}
