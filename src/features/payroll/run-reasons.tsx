'use client';

import { useTranslations } from 'next-intl';
import type { YearMonth } from '@/domain/date';
import type { RunChange, RunReason } from '@/domain/payroll/change';
import { useFormat } from '@/i18n/client';
import type { RunRow } from '@/server/payroll/queries';
import { cx } from '@/ui/cx';

export type RunFilter = 'everyone' | 'changed' | RunReason;

export const isChanged = (row: RunRow): boolean => row.isNew || (row.change?.steps.length ?? 0) > 0;

export function fits(row: RunRow, filter: RunFilter): boolean {
  if (filter === 'everyone') return true;
  if (filter === 'changed') return isChanged(row);
  if (filter === 'starts') return row.isNew;
  return row.change?.steps.some((step) => step.reason === filter) ?? false;
}

/** Rounding is not about anyone in particular, and someone who left has no row to show. */
const canFilter = (reason: RunReason): boolean => reason !== 'rounding' && reason !== 'leaves';

/** Why the total is not last month's. Each reason is also a button that shows its people. */
export function RunReasons({
  reasons,
  before,
  filter,
  onFilter,
}: {
  reasons: readonly RunChange[];
  before: YearMonth;
  filter: RunFilter;
  onFilter: (filter: RunFilter) => void;
}) {
  const t = useTranslations('payroll');
  const tCommon = useTranslations('common');
  const format = useFormat();
  if (reasons.length === 0) {
    return (
      <p className="text-small text-muted">{t('run.reasons.none', { month: format.monthName(before) })}</p>
    );
  }
  const row =
    '-mx-2 grid w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 rounded-tag px-2 py-2 text-start text-small';
  return (
    <>
      <ul>
        {reasons.map(({ reason, people, amount }) => {
          const content = (
            <>
              <span>
                <span className="block group-aria-pressed:font-semibold">
                  {t(`change.reasons.${reason}`)}
                </span>
                {reason !== 'rounding' && (
                  <span className="text-note text-muted">{tCommon('people', format.count(people))}</span>
                )}
              </span>
              <bdi className="font-medium figures">{format.money(amount, { sign: true })}</bdi>
            </>
          );
          return (
            <li key={reason} className="border-t border-line">
              {canFilter(reason) ? (
                <button
                  type="button"
                  aria-pressed={filter === reason}
                  onClick={() => onFilter(filter === reason ? 'everyone' : reason)}
                  className={cx(row, 'group transition-colors hover:bg-ink/5 aria-pressed:bg-ink/8')}
                >
                  {content}
                </button>
              ) : (
                <div className={row}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-note text-muted">{t('run.reasons.about')}</p>
      {filter !== 'everyone' && (
        <button
          type="button"
          onClick={() => onFilter('everyone')}
          className="mt-2 min-h-8 text-small font-medium underline underline-offset-4"
        >
          {t('run.reasons.all')}
        </button>
      )}
    </>
  );
}
