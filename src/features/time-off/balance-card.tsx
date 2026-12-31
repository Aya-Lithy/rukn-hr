import 'server-only';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { partsOf } from '@/domain/date';
import { getFormat } from '@/i18n/server';
import type { Scope } from '@/server/db/scope';
import { getPersonYear } from '@/server/home/queries';
import { getBalance } from '@/server/leave/queries';
import { Card } from '@/ui/card';
import { Why } from '@/ui/margin';
import { WorkingNote } from '../why/working-note';
import { YearChart } from './year-chart';

/** The days someone has left, how that was worked out, and where the others went. */
export async function BalanceCard({
  scope,
  employeeId,
  title,
  action,
}: {
  scope: Scope;
  employeeId: string;
  title: string;
  action?: ReactNode;
}) {
  const [t, tCommon, format] = [
    await getTranslations('timeOff.balance'),
    await getTranslations('common'),
    await getFormat(),
  ];
  const [balance, year] = await Promise.all([
    getBalance(scope, employeeId),
    getPersonYear(scope, employeeId),
  ]);
  // In the last two months people already plan the next year, and it has a balance of its own.
  const next =
    year && partsOf(year.today).month >= 11
      ? (await getBalance(scope, employeeId, year.year + 1))?.balance
      : null;
  const known = balance?.balance;
  const days = (count: number) => tCommon('days', format.count(count));
  return (
    <Card className="px-5 pt-4 pb-5 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h2 className="font-medium text-muted">{title}</h2>
          {balance ? (
            <>
              <p className="voice text-[2rem] leading-tight">
                {known ? (
                  <Why
                    title={t('leftTitle', { year: format.text(String(known.year)) })}
                    note={
                      <WorkingNote
                        title={t('leftTitle', { year: format.text(String(known.year)) })}
                        working={known.working}
                      />
                    }
                  >
                    {t('left', { days: days(balance.left) })}
                  </Why>
                ) : (
                  t('left', { days: days(balance.left) })
                )}
              </p>
              {known && (
                <p className="mt-1 text-small text-muted">
                  {t('of', { days: days(known.entitled), year: format.text(String(known.year)) })}
                </p>
              )}
            </>
          ) : (
            <p className="mt-1 max-w-prose">{t('missing')}</p>
          )}
        </div>
        {action}
      </div>
      {year && year.leaveFrom > year.today && (
        <p className="mt-3 text-small text-muted">{t('from', { date: format.date(year.leaveFrom) })}</p>
      )}
      {year && (
        <div className="mt-6">
          <YearChart year={year} />
        </div>
      )}
      {next && (
        <p className="mt-4 border-t border-line pt-3 text-small text-muted">
          {t('next', { year: format.text(String(next.year)), days: days(next.entitled) })}
        </p>
      )}
    </Card>
  );
}
