import { getTranslations } from 'next-intl/server';
import { isYearMonth } from '@/domain/date';
import { isLocale } from '@/i18n/routing';
import { getSession } from '@/server/auth/session';
import { getPayrollRun } from '@/server/payroll/queries';
import { payrollSheet } from '@/server/payroll/sheet';
import { Refusal } from '@/server/refusal';

/** Downloads one month as a file for Excel. The same access rules as the page: the query checks them. */
export async function GET(_request: Request, { params }: RouteContext<'/api/payroll/[locale]/[month]'>) {
  const { locale, month } = await params;
  if (!isLocale(locale) || !isYearMonth(month)) return new Response(null, { status: 404 });
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });

  try {
    const run = await getPayrollRun(session.scope, month);
    const t = await getTranslations({ locale, namespace: 'payroll.sheet' });
    const names = [
      'number',
      'nameEn',
      'nameAr',
      'gross',
      'insurance',
      'tax',
      'martyrs',
      'advance',
      'net',
      'company',
      'cost',
    ] as const;
    return new Response(
      payrollSheet(
        run,
        names.map((name) => t(name)),
      ),
      {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="rukn-payroll-${month}.csv"`,
          'Cache-Control': 'private, no-store',
        },
      },
    );
  } catch (error) {
    if (error instanceof Refusal) return new Response(null, { status: 404 });
    throw error;
  }
}
