import 'server-only';
import { getTranslations } from 'next-intl/server';
import { getFormat } from '@/i18n/server';
import { Messages } from '@/i18n/messages';
import { Link } from '@/i18n/navigation';
import { nextMonth } from '@/domain/payroll/month';
import { requireSession } from '@/server/auth/session';
import { getPayslip, listMyPayslips } from '@/server/payroll/queries';
import { ButtonLink } from '@/ui/button-link';
import { Card, CardHead } from '@/ui/card';
import { Icon } from '@/ui/icon';
import { Page, PageHead } from '@/ui/page';
import { PayslipPaper } from './paper';

/** The latest payslip in full, and the way to the older ones. */
export async function MyPayslips() {
  const { scope } = await requireSession();
  const [t, format] = [await getTranslations('payroll'), await getFormat()];
  const [latest, ...earlier] = await listMyPayslips(scope);
  if (!latest) return <Page>{<PageHead title={t('mine.none')}>{t('mine.noneAbout')}</PageHead>}</Page>;
  const { slip, change } = await getPayslip(scope, scope.employeeId, latest.month);

  return (
    <Messages only={['payroll']}>
      <Page margin={<p className="max-w-md text-small text-muted margin:pt-2">{t('mine.about')}</p>}>
        <PageHead
          title={t('mine.title', { amount: format.pounds(latest.net), month: format.month(latest.month) })}
          actions={
            <ButtonLink look="quiet" href={`/payslips/${latest.month}`}>
              {t('mine.open')}
            </ButtonLink>
          }
        >
          {t('mine.next', { month: format.monthName(nextMonth(latest.month)) })}
        </PageHead>
        <PayslipPaper slip={slip} before={change && { month: change.from, lines: change.lines }} />
        {earlier.length > 0 && (
          <Card className="mt-6">
            <CardHead title={t('mine.list')} />
            <ul className="divide-y divide-line pb-1">
              {earlier.map(({ month, net }) => (
                <li key={month}>
                  <Link
                    href={`/payslips/${month}`}
                    className="group flex min-h-12 items-center gap-4 px-5 py-2 transition-colors hover:bg-canvas/60 sm:px-6"
                  >
                    <span className="flex-1 font-medium underline-offset-4 group-hover:underline">
                      {format.month(month)}
                    </span>
                    <span className="figures">{format.money(net)}</span>
                    <Icon name="next" className="size-4.5 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Page>
    </Messages>
  );
}
