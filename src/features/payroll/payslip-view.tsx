import 'server-only';
import { getTranslations } from 'next-intl/server';
import type { YearMonth } from '@/domain/date';
import { Messages } from '@/i18n/messages';
import { getFormat, getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import type { Scope } from '@/server/db/scope';
import { orNotFound } from '@/server/page';
import { getPayslip, type PayslipPage } from '@/server/payroll/queries';
import { Card } from '@/ui/card';
import { Kufic } from '@/ui/logo';
import { NoteHead } from '@/ui/note';
import { Page, PageHead } from '@/ui/page';
import { Bone, BoneRows } from '@/ui/skeleton';
import { Tag } from '@/ui/tag';
import { ChangeNote } from './change-note';
import { ExtrasDialog } from './extras-dialog';
import { PayslipPaper } from './paper';
import { PrintButton } from './print-button';

/** One payslip. HR opens it from the payroll, and everyone else from their own list. */
export async function PayslipView({
  scope,
  employeeId,
  month,
  mine,
}: {
  scope: Scope;
  employeeId: string;
  month: YearMonth;
  mine: boolean;
}) {
  const page = await orNotFound(getPayslip(scope, employeeId, month));
  const [t, tLine, tCommon, format, nameOf] = [
    await getTranslations('payroll'),
    await getTranslations('phrases.line'),
    await getTranslations('common'),
    await getFormat(),
    await getNameOf(),
  ];
  const { person, slip, change, status, months, year } = page;
  const name = nameOf(person);
  const monthName = format.month(month);

  return (
    <Messages only={['payroll']}>
      <Page margin={<WhatChanged page={page} />}>
        <PageHead
          back={
            mine
              ? { href: '/payslips', label: t('slip.allMine') }
              : { href: `/payroll/${month}`, label: t('slip.back', { month: format.monthName(month) }) }
          }
          above={
            <span className="inline-flex items-center gap-2">
              {mine ? t('slip.mine') : t('slip.title', { month: monthName })}
              {status !== 'approved' && (
                <Tag tone={status === 'open' ? 'wait' : 'plain'}>{t(`status.${status}`)}</Tag>
              )}
            </span>
          }
          title={mine ? monthName : name}
          actions={
            <>
              <PrintButton />
              {page.extras && (
                <ExtrasDialog
                  employeeId={employeeId}
                  name={name}
                  month={month}
                  extras={page.extras}
                  gross={slip.gross}
                />
              )}
            </>
          }
        >
          <p>
            {t(`slip.sentence.${status}`, {
              amount: format.pounds(slip.net),
              currency: tCommon('currency'),
              month: format.monthName(month),
            })}{' '}
            {change && change.steps.length > 0 && (
              <>
                {t(change.amount > 0 ? 'change.more' : 'change.less', {
                  amount: format.pounds(Math.abs(change.amount)),
                  month: format.monthName(change.from),
                })}
                .
              </>
            )}
          </p>
        </PageHead>

        <PrintHead
          page={page}
          name={name}
          job={nameOf({ nameEn: person.jobEn, nameAr: person.jobAr })}
          company={nameOf(page.company)}
        />
        <PayslipPaper slip={slip} before={change && { month: change.from, lines: change.lines }} />

        <div className="mt-6 grid gap-6 sm:grid-cols-2">
          <Card className="px-5 py-4 sm:px-6">
            <h2 className="voice text-lead">
              {t('slip.yearSoFar', { year: format.text(String(year.year)) })}
            </h2>
            <p className="mb-2 text-small text-muted">{t('slip.yearNote', format.count(year.months))}</p>
            <dl className="divide-y divide-line text-small">
              {(
                [
                  [t('gross'), year.gross],
                  [t('insurance'), -year.insurance],
                  [t('tax'), -year.tax],
                  [tLine('martyrs'), -year.martyrs],
                  // Most people never take an advance. The lines still have to add up for those who do.
                  ...(year.advance ? [[tLine('advance'), -year.advance] as const] : []),
                  [t('net'), year.net],
                ] as const
              ).map(([label, amount]) => (
                <div key={label} className="flex justify-between gap-4 py-2 last:font-semibold">
                  <dt>{label}</dt>
                  <dd className="figures">
                    <bdi>{format.money(amount)}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          </Card>
          <MonthList
            months={months}
            current={month}
            hrefOf={(one) => (mine ? `/payslips/${one}` : `/payroll/${one}/${employeeId}`)}
          />
        </div>
      </Page>
    </Messages>
  );
}

async function WhatChanged({ page: { change, slip } }: { page: PayslipPage }) {
  const [t, format] = [await getTranslations('payroll'), await getFormat()];
  return (
    <div className="max-w-md margin:sticky margin:top-[calc(var(--strip-height)+2rem)]">
      {change && change.steps.length > 0 ? (
        <ChangeNote steps={change.steps} amount={change.amount} from={change.from} />
      ) : (
        <>
          <NoteHead ask={t('net')} title={<bdi className="tabular-nums">{format.money(slip.net)}</bdi>} />
          <p className="text-small text-muted">
            {change ? t('change.same', { month: format.monthName(change.from) }) : t('change.new')}
          </p>
        </>
      )}
      <p className="mt-5 border-t border-line pt-3 text-small text-muted">{t('slip.hint')}</p>
    </div>
  );
}

async function MonthList({
  months,
  current,
  hrefOf,
}: {
  months: YearMonth[];
  current: YearMonth;
  hrefOf: (month: YearMonth) => string;
}) {
  const [t, format] = [await getTranslations('payroll'), await getFormat()];
  return (
    <nav aria-label={t('slip.months')} className="print:hidden">
      <h2 className="mb-3 voice text-lead">{t('slip.months')}</h2>
      <ul className="flex flex-wrap gap-1.5">
        {months
          .toReversed()
          .slice(0, 12)
          .map((month) => (
            <li key={month}>
              <Link
                href={hrefOf(month)}
                aria-current={month === current ? 'page' : undefined}
                className="inline-flex min-h-9 items-center rounded-control border border-control/55 px-3 text-small font-medium transition-colors hover:border-ink aria-[current]:border-ink aria-[current]:bg-ink aria-[current]:text-canvas"
              >
                {format.month(month)}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}

/** Only on paper: whose payslip this is and which company it comes from. */
async function PrintHead({
  page,
  name,
  job,
  company,
}: {
  page: PayslipPage;
  name: string;
  job: string;
  company: string;
}) {
  const [t, format] = [await getTranslations('payroll'), await getFormat()];
  return (
    <div className="mb-4 hidden items-end justify-between border-b border-ink pb-3 print:flex">
      <div>
        <p className="font-semibold">{company}</p>
        <p>
          {format.join([name, job])}. {t('slip.number', { n: format.number(page.person.code) })}.{' '}
          {t('slip.since', { date: format.date(page.person.hireDate) })}
        </p>
      </div>
      <Kufic className="h-7" />
    </div>
  );
}

export function PayslipBones() {
  return (
    <div className="margin:me-(--margin-width)">
      <Bone className="mb-3 h-4 w-40" />
      <Bone className="mb-2 h-9 w-64" />
      <Bone className="mb-7 h-4 w-72" />
      <Card>
        <BoneRows rows={7} />
      </Card>
    </div>
  );
}
