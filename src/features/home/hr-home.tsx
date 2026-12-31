import 'server-only';
import { getTranslations } from 'next-intl/server';
import { Messages } from '@/i18n/messages';
import { getFormat, getNameOf, getSay } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import type { Session } from '@/server/auth/accounts';
import { byUrgency } from '@/domain/deadlines/find';
import { addComingHolidays } from '@/server/company/commands';
import { getHrHome, type HrHome as Data } from '@/server/home/queries';
import { orNotFound } from '@/server/page';
import { ButtonLink } from '@/ui/button-link';
import { Card, CardHead } from '@/ui/card';
import { cx } from '@/ui/cx';
import { Icon } from '@/ui/icon';
import { Notice } from '@/ui/notice';
import { Page, PageHead } from '@/ui/page';
import { DueTag } from '../deadlines/due-tag';
import { WaitingCard } from '../time-off/waiting-card';
import { getHello } from './hello';
import { LawPanel } from './law-panel';
import { TeamMargin } from './team-margin';

const SHOWN_DEADLINES = 4;

/** What needs HR today, in the order in which it hurts. */
export async function HrHome({ scope, name }: { scope: Session['scope']; name: string }) {
  await addComingHolidays(scope);
  const home = await orNotFound(getHrHome(scope));
  const [t, format, hello] = [await getTranslations('home'), await getFormat(), await getHello(name)];
  const { waiting, payroll, lawChange, firstSteps } = home;
  // An empty month waits for its approval like any other. A company that has just started adds people first.
  const isReady = payroll.ready && (payroll.people > 0 || !firstSteps);
  const now = waiting.length > 0 ? (isReady ? 'both' : 'requests') : isReady ? 'payroll' : 'nothing';

  return (
    <Messages only={['home', 'timeOff', 'payroll']}>
      <Page margin={<TeamMargin away={home.away} holidays={home.holidays} />}>
        <PageHead above={format.date(home.today, 'weekday')} title={hello}>
          {t(`now.${now}`, { ...format.count(waiting.length), month: format.monthName(payroll.month) })}
        </PageHead>
        <div className="grid gap-5">
          {home.rulesEnd && (
            <Notice tone="wait" title={t('rulesEnd.title', { month: format.month(home.rulesEnd) })}>
              {t('rulesEnd.about')}
            </Notice>
          )}
          {firstSteps && <FirstSteps steps={firstSteps} ownId={scope.employeeId} />}
          {lawChange && <LawPanel law={lawChange} today={home.today} />}
          <WaitingCard requests={waiting} title={t('waitingTitle')} />
          {(isReady || payroll.people > 0) && (
            <div className="grid items-start gap-5 sm:grid-cols-2">
              <PayrollCard payroll={payroll} />
              <Deadlines home={home} />
            </div>
          )}
        </div>
      </Page>
    </Messages>
  );
}

async function PayrollCard({ payroll }: { payroll: Data['payroll'] }) {
  const [t, tRun, tCommon, format] = [
    await getTranslations('home.payroll'),
    await getTranslations('payroll.run'),
    await getTranslations('common'),
    await getFormat(),
  ];
  const month = format.monthName(payroll.month);
  return (
    <Card className="px-5 pt-4 pb-5 sm:px-6">
      <h2 className="voice text-heading">{t('title', { month })}</h2>
      {payroll.people === 0 ? (
        <p className="mt-2 text-muted">{tRun('empty')}</p>
      ) : (
        <>
          <p className="mt-2 text-small text-muted">
            {t('net', { people: tCommon('people', format.count(payroll.people)) })}
          </p>
          <p className="voice text-title tabular-nums">{format.money(payroll.net)}</p>
          <p className="mt-1 text-small text-muted">
            {payroll.changed !== null && `${t('changed', format.count(payroll.changed))}. `}
            {!payroll.ready && t('readyFrom', { date: format.date(payroll.readyOn, 'day') })}
          </p>
        </>
      )}
      <ButtonLink href={`/payroll/${payroll.month}`} look="quiet" className="mt-4">
        {t('open', { month })}
      </ButtonLink>
    </Card>
  );
}

async function Deadlines({ home }: { home: Data }) {
  const [t, tDeadlines, tCommon] = [
    await getTranslations('home.deadlines'),
    await getTranslations('deadlines'),
    await getTranslations('common'),
  ];
  const [format, nameOf, say] = [await getFormat(), await getNameOf(), await getSay()];
  // The panel about the new law already names the people under the minimum wage. So they come here only when
  // there is nothing else, and never leave the card empty.
  const others = home.deadlines.filter((deadline) => !home.lawChange || deadline.kind !== 'minimumWage');
  const deadlines = (others.length > 0 ? others : home.deadlines)
    .toSorted(byUrgency(home.today))
    .slice(0, SHOWN_DEADLINES);
  return (
    <Card>
      <CardHead title={t('title')}>
        {home.deadlines.length > 0 && (
          <Link href="/deadlines" className="link text-small font-medium">
            {t('all', format.count(home.deadlines.length))}
          </Link>
        )}
      </CardHead>
      {deadlines.length === 0 ? (
        <p className="px-5 pt-1 pb-5 text-muted sm:px-6">{t('none')}</p>
      ) : (
        <ul className="divide-y divide-line pb-1">
          {deadlines.map((deadline) => (
            <li key={deadline.id}>
              <Link
                href={`/deadlines#${deadline.id}`}
                title={say.phrase(deadline.message)}
                className="group flex items-center gap-4 px-5 py-2.5 transition-colors hover:bg-canvas/60 sm:px-6"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-medium underline-offset-4 group-hover:underline">
                    {nameOf(deadline.person)}
                  </span>
                  <span className="block text-small text-muted">{tDeadlines(`kinds.${deadline.kind}`)}</span>
                </span>
                <DueTag
                  deadline={deadline}
                  today={home.today}
                  format={format}
                  t={tDeadlines}
                  tCommon={tCommon}
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** For a new company. Each step goes away on its own once it is done. */
async function FirstSteps({ steps, ownId }: { steps: NonNullable<Data['firstSteps']>; ownId: string }) {
  const t = await getTranslations('home.steps');
  const list = [
    { name: 'details', href: `/people/${ownId}/edit`, done: steps.details },
    { name: 'people', href: '/people/new', done: steps.people },
    { name: 'holidays', href: '/settings?view=holidays', done: steps.holidays },
  ] as const;
  return (
    <Card>
      <div className="px-5 pt-4 pb-3 sm:px-6">
        <h2 className="voice text-heading">{t('title')}</h2>
        <p className="text-muted">{t('about')}</p>
      </div>
      <ol className="divide-y divide-line border-t border-line">
        {list.map(({ name, href, done }) => (
          <li key={name}>
            <Link
              href={href}
              className="group flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-canvas/60 sm:px-6"
            >
              <span
                className={cx(
                  'grid size-6 shrink-0 place-items-center rounded-tag border',
                  done ? 'border-ink bg-ink text-canvas' : 'border-control',
                )}
              >
                {done && <Icon name="check" className="size-4.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium underline-offset-4 group-hover:underline">
                  {t(name)}
                  {done && <span className="sr-only"> ({t('done')})</span>}
                </span>
                <span className="block text-small text-muted">{t(`${name}Why`)}</span>
              </span>
              <Icon name="next" className="text-muted" />
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
