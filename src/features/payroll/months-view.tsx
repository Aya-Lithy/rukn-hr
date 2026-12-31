import 'server-only';
import { getTranslations } from 'next-intl/server';
import { compareRules, rulesFor } from '@/domain/law/rules';
import { previousMonth } from '@/domain/payroll/month';
import { getFormat } from '@/i18n/server';
import { Messages } from '@/i18n/messages';
import { Link } from '@/i18n/navigation';
import { requireSession } from '@/server/auth/session';
import { orNotFound } from '@/server/page';
import { listPayrollMonths } from '@/server/payroll/queries';
import { ButtonLink } from '@/ui/button-link';
import { Card, CardHead, Empty } from '@/ui/card';
import { cx } from '@/ui/cx';
import { Page, PageHead } from '@/ui/page';
import { Head, Heads, NumberCell, rowStyle, Table } from '@/ui/table';
import { Tag } from '@/ui/tag';
import { RuleChanges } from '../why/rule-changes';

/** Every month, with the one that needs work on top. */
export async function MonthsView() {
  const { scope } = await requireSession();
  const { schedule, months } = await orNotFound(listPayrollMonths(scope));
  const [t, tCommon, format] = [
    await getTranslations('payroll'),
    await getTranslations('common'),
    await getFormat(),
  ];
  const open = months.find((month) => month.month === schedule.open);
  // One empty month still has to be approved, because the next one waits for it. So only a company without
  // any pay at all gets the empty page.
  const isEmpty = months.every((month) => month.totals.people === 0);
  const newRules = [schedule.open, ...schedule.previews].find(
    (month) => rulesFor(month) !== rulesFor(previousMonth(month)),
  );
  const people = (count: number) => tCommon('people', format.count(count));

  return (
    <Messages only={['payroll']}>
      <Page
        margin={
          newRules && (
            <RuleChanges
              from={`${newRules}-01`}
              changes={compareRules(rulesFor(previousMonth(newRules)), rulesFor(newRules))}
            />
          )
        }
      >
        <PageHead
          title={
            isEmpty
              ? t('months.empty')
              : t(`run.title.${schedule.ready ? 'ready' : 'early'}`, { month: format.month(schedule.open) })
          }
          actions={
            !isEmpty && (
              <ButtonLink href={`/payroll/${schedule.open}`}>
                {t('months.open', { month: format.monthName(schedule.open) })}
              </ButtonLink>
            )
          }
        >
          {open && open.totals.people > 0
            ? t(`months.about.${schedule.ready ? 'ready' : 'early'}`, {
                people: people(open.totals.people),
                net: `${format.pounds(open.totals.net)} ${tCommon('currency')}`,
                date: format.date(schedule.readyOn, 'day'),
              })
            : !isEmpty && schedule.ready && t('run.empty')}
        </PageHead>

        <Card>
          <CardHead title={t('months.list')} />
          {isEmpty ? (
            <Empty
              title={t('months.noOne')}
              action={<ButtonLink href="/people/new">{tCommon('add')}</ButtonLink>}
            />
          ) : (
            <Table>
              <Heads>
                <Head>{t('months.name')}</Head>
                <Head end className="max-sm:hidden">
                  {t('months.people')}
                </Head>
                <Head end>{t('months.net')}</Head>
                <Head end className="max-sm:hidden">
                  {t('months.cost')}
                </Head>
              </Heads>
              <tbody className="divide-y divide-line">
                {months.map(({ month, status, totals }) => (
                  <tr key={month} className={cx(rowStyle, 'relative')}>
                    <th scope="row" className="py-3 text-start font-normal">
                      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <Link
                          href={`/payroll/${month}`}
                          className="font-medium underline-offset-4 group-hover:underline after:absolute after:inset-0 after:content-['']"
                        >
                          {format.month(month)}
                        </Link>
                        {status !== 'approved' && (
                          <Tag tone={status === 'open' ? 'wait' : 'plain'}>{t(`status.${status}`)}</Tag>
                        )}
                      </span>
                    </th>
                    <NumberCell className="py-3 text-muted max-sm:hidden">
                      {format.number(totals.people)}
                    </NumberCell>
                    <NumberCell className="py-3 font-medium">{format.money(totals.net)}</NumberCell>
                    <NumberCell className="py-3 text-muted max-sm:hidden">
                      {format.money(totals.employerCost)}
                    </NumberCell>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </Page>
    </Messages>
  );
}
