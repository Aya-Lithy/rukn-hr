'use client';

import { useTranslations } from 'next-intl';
import { useDeferredValue, useState } from 'react';
import { previousMonth } from '@/domain/payroll/month';
import { useFormat, useNameOf } from '@/i18n/client';
import { matches } from '@/i18n/search';
import type { PayrollRun } from '@/server/payroll/queries';
import { buttonStyle } from '@/ui/button-style';
import { Card } from '@/ui/card';
import { Icon } from '@/ui/icon';
import { NoteHead } from '@/ui/note';
import { Notice } from '@/ui/notice';
import { Page, PageHead } from '@/ui/page';
import { SearchField, Segmented } from '@/ui/segmented';
import { RaiseButton } from '../people/raise-button';
import { ApproveButton } from './approve-button';
import { fits, isChanged, RunReasons, type RunFilter } from './run-reasons';
import { RunTable } from './run-table';
import { WhereItGoes } from './where-it-goes';

/** One month for everyone: what is paid, what changed, and the button that closes it. */
export function RunScreen({ run, locale }: { run: PayrollRun; locale: string }) {
  const t = useTranslations('payroll.run');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  const [filter, setFilter] = useState<RunFilter>('everyone');
  const [search, setSearch] = useState('');
  const text = useDeferredValue(search);
  const { month, status, schedule, totals, rows, approval } = run;
  const before = run.before && previousMonth(month);
  const shown = rows.filter(
    ({ person, ...row }) =>
      fits({ person, ...row }, filter) &&
      matches(text, [person.nameEn, person.nameAr, person.jobEn, person.jobAr]),
  );

  const reasons = before && (
    <RunReasons reasons={run.reasons} before={before} filter={filter} onFilter={setFilter} />
  );
  const whatChanged = before && t('reasons.title', { month: format.monthName(before) });
  const difference = format.money(totals.net - (run.before?.net ?? 0), { sign: true });

  return (
    <Page
      margin={
        <div className="max-w-md max-margin:hidden margin:sticky margin:top-[calc(var(--strip-height)+2rem)]">
          {whatChanged ? (
            <NoteHead ask={whatChanged} title={<bdi>{difference}</bdi>} />
          ) : (
            <p className="text-small text-muted">{t('reasons.first')}</p>
          )}
          {reasons}
        </div>
      }
    >
      <PageHead
        back={{ href: '/payroll', label: t('all') }}
        title={t(`title.${status === 'open' ? (schedule.ready ? 'ready' : 'early') : status}`, {
          month: format.month(month),
        })}
        actions={
          status === 'open' &&
          schedule.ready && (
            <ApproveButton month={month}>{rows.length > 0 && <WhereItGoes totals={totals} />}</ApproveButton>
          )
        }
      >
        {rows.length > 0 ? (
          <p>
            {t('about', {
              people: tCommon('people', format.count(totals.people)),
              net: format.pounds(totals.net),
              cost: format.pounds(totals.employerCost),
            })}
          </p>
        ) : (
          status === 'open' && schedule.ready && <p>{t('empty')}</p>
        )}
        {approval && (
          <p>
            {approval.by
              ? t('approvedBy', { name: nameOf(approval.by), when: format.moment(approval.at) })
              : t('approvedOn', { when: format.moment(approval.at) })}
          </p>
        )}
        {status === 'open' && !schedule.ready && (
          <p>{t('readyFrom', { date: format.date(schedule.readyOn, 'day') })}</p>
        )}
        {status === 'preview' && <p>{t('afterOthers', { month: format.monthName(schedule.open) })}</p>}
      </PageHead>

      {status !== 'approved' && <BelowMinimum run={run} />}

      {/* On a phone the margin comes after 28 names, and the reasons are wanted before them. */}
      {whatChanged && (
        <details className="group mb-4 rounded-card border border-line bg-surface margin:hidden">
          <summary className="flex min-h-12 list-none items-center gap-3 px-5 py-2 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span className="flex-1 font-medium">{whatChanged}</span>
            <bdi className="font-semibold figures">{difference}</bdi>
            <Icon name="down" className="size-4.5 text-muted transition-transform group-open:rotate-180" />
          </summary>
          <div className="px-5 pb-4 sm:px-6">{reasons}</div>
        </details>
      )}

      {rows.length > 0 && (
        <Card>
          <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
            <Segmented<'everyone' | 'changed'>
              label={t('show')}
              value={filter === 'everyone' ? 'everyone' : 'changed'}
              onChange={setFilter}
              options={[
                { value: 'everyone', label: t('everyone'), count: format.number(rows.length) },
                {
                  value: 'changed',
                  label: t('changed'),
                  count: format.number(rows.filter(isChanged).length),
                },
              ]}
            />
            <a
              href={`/api/payroll/${locale}/${month}`}
              download
              className={buttonStyle('plain', 'small', 'ms-auto sm:order-last sm:ms-0')}
            >
              <Icon name="download" className="size-4.5" />
              {t('sheet')}
            </a>
            <SearchField label={t('find')} value={search} onChange={setSearch} className="sm:ms-auto" />
          </div>
          {shown.length === 0 ? (
            <p className="px-5 py-8 text-muted sm:px-6">{t('nobody')}</p>
          ) : (
            <RunTable
              rows={shown}
              month={month}
              before={before}
              totals={shown.length === rows.length ? totals : null}
            />
          )}
        </Card>
      )}

      {run.left.length > 0 && (
        <p className="mt-3 px-1 text-small text-muted">
          {t('left', { names: format.list(run.left.map(nameOf)) })}
        </p>
      )}

      {rows.length > 0 && (
        <Card className="mt-6 max-w-xl px-5 py-4 sm:px-6">
          <h2 className="mb-2 voice text-heading">{t('where.title')}</h2>
          <WhereItGoes totals={totals} explain />
        </Card>
      )}
    </Page>
  );
}

function BelowMinimum({ run }: { run: PayrollRun }) {
  const t = useTranslations('payroll.run.minimum');
  const format = useFormat();
  const nameOf = useNameOf();
  const [first] = run.belowMinimum;
  if (!first) return null;
  const from = `${run.month}-01` as const;
  return (
    <Notice
      tone="wait"
      className="mb-5"
      title={t('title', { ...format.count(run.belowMinimum.length), minimum: format.pounds(first.minimum) })}
      action={<RaiseButton from={from} minimum={first.minimum} people={run.belowMinimum.length} />}
    >
      {t('about', {
        names: format.list(run.belowMinimum.map((row) => nameOf(row.person))),
        date: format.date(from),
      })}
    </Notice>
  );
}
