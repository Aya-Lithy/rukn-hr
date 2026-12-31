'use client';

import { useTranslations } from 'next-intl';
import type { YearMonth } from '@/domain/date';
import type { PayTotals } from '@/domain/payroll/month';
import { useFormat, useJobOf, useNameOf } from '@/i18n/client';
import { Link } from '@/i18n/navigation';
import type { RunRow } from '@/server/payroll/queries';
import { cx } from '@/ui/cx';
import { Why } from '@/ui/margin';
import { Head, Heads, NumberCell, rowStyle, Table, TotalCell } from '@/ui/table';
import { Tag } from '@/ui/tag';
import { ChangeNote } from './change-note';

/** Everyone on one month's payroll. The last column says what changed, and why. */
export function RunTable({
  rows,
  month,
  before,
  totals,
}: {
  rows: readonly RunRow[];
  month: YearMonth;
  before: YearMonth | null;
  /** Only when every row is on the screen: a total under half a list would be a trap. */
  totals: PayTotals | null;
}) {
  const t = useTranslations('payroll');
  const format = useFormat();
  const nameOf = useNameOf();
  const jobOf = useJobOf();
  const onTablet = 'max-sm:hidden';
  // On a middle-sized screen the margin takes the room that these two would need.
  const onWide = 'max-wide:hidden';

  return (
    <Table>
      <caption className="sr-only">{format.month(month)}</caption>
      <Heads>
        <Head>{t('run.columns.person')}</Head>
        <Head end className={onTablet}>
          {t('gross')}
        </Head>
        <Head end className={onWide}>
          {t('insurance')}
        </Head>
        <Head end className={onWide}>
          {t('tax')}
        </Head>
        <Head end>{t('net')}</Head>
        <Head end>{t('run.columns.change')}</Head>
      </Heads>
      <tbody className="divide-y divide-line">
        {rows.map((row) => (
          <tr key={row.person.id} data-wire="under" className={rowStyle}>
            <th scope="row" className="py-2.5 text-start font-normal">
              <Link
                href={`/payroll/${month}/${row.person.id}`}
                className="font-medium underline-offset-4 group-hover:underline"
              >
                {nameOf(row.person)}
              </Link>
              <span className="block text-note text-muted">{jobOf(row.person)}</span>
            </th>
            <NumberCell className={onTablet}>{format.money(row.amounts.gross)}</NumberCell>
            <NumberCell className={cx(onWide, 'text-muted')}>
              {format.money(row.amounts.insurance)}
            </NumberCell>
            <NumberCell className={cx(onWide, 'text-muted')}>{format.money(row.amounts.tax)}</NumberCell>
            <NumberCell className="font-semibold">{format.money(row.amounts.net)}</NumberCell>
            <NumberCell>
              <Change row={row} before={before} />
            </NumberCell>
          </tr>
        ))}
      </tbody>
      {totals && (
        <tfoot>
          <tr className="border-t border-line align-baseline">
            <th scope="row" className="py-3 text-start font-semibold">
              {t('run.total')}
            </th>
            <TotalCell className={onTablet}>{format.money(totals.gross)}</TotalCell>
            <TotalCell className={onWide}>{format.money(totals.insurance)}</TotalCell>
            <TotalCell className={onWide}>{format.money(totals.tax)}</TotalCell>
            <TotalCell>{format.money(totals.net)}</TotalCell>
            <td />
          </tr>
        </tfoot>
      )}
    </Table>
  );
}

function Change({ row, before }: { row: RunRow; before: YearMonth | null }) {
  const t = useTranslations('payroll');
  const format = useFormat();
  const name = useNameOf()(row.person);
  if (row.isNew) return <Tag>{t('run.isNew')}</Tag>;
  if (!before || !row.change) return null;
  if (row.change.steps.length === 0) return <span className="text-note text-muted">{t('run.noChange')}</span>;
  return (
    <Why
      title={`${name}: ${t('change.total')}`}
      note={<ChangeNote {...row.change} from={before} name={name} />}
    >
      <bdi>{format.money(row.change.amount, { sign: true })}</bdi>
    </Why>
  );
}
