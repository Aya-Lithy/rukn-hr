'use client';

import { useTranslations } from 'next-intl';
import type { YearMonth } from '@/domain/date';
import type { SourceId } from '@/domain/law/sources';
import type { Payslip } from '@/domain/payroll/payslip';
import { useFormat } from '@/i18n/client';
import { NoteHead, NoteLine, NoteTotal } from '@/ui/note';
import { LawLinks } from '../why/working-note';

const incomeLaws: SourceId[] = ['insurance', 'income-tax', 'martyrs-fund'];

/** From the agreed salary down to what arrives, for a month with nothing special in it. */
export function TakeHomeNote({ slip, month }: { slip: Payslip; month: YearMonth }) {
  const t = useTranslations('people.pay');
  const tLine = useTranslations('phrases.line');
  const tPayroll = useTranslations('payroll');
  const tCommon = useTranslations('common.why');
  const format = useFormat();
  return (
    <>
      <NoteHead ask={tCommon('ask')} title={t('netTitle')} />
      <dl>
        <NoteLine label={tPayroll('gross')} value={format.money(slip.gross)} />
        <NoteLine label={tLine('insurance')} value={format.money(-slip.insurance)} />
        <NoteLine label={tLine('tax')} value={format.money(-slip.tax)} />
        <NoteLine label={tLine('martyrs')} value={format.money(-slip.martyrs)} />
        <NoteTotal label={tPayroll('net')} value={format.money(slip.net)} />
      </dl>
      <p className="mt-3 text-note text-muted">{t('netRemark', { month: format.month(month) })}</p>
      <LawLinks ids={incomeLaws} />
    </>
  );
}

/** What stands on top of the salary for the company. */
export function CompanyCostNote({ slip }: { slip: Payslip }) {
  const t = useTranslations('people.pay');
  const tLine = useTranslations('phrases.line');
  const tPayroll = useTranslations('payroll');
  const tCommon = useTranslations('common.why');
  const format = useFormat();
  return (
    <>
      <NoteHead ask={tCommon('ask')} title={t('costTitle')} />
      <dl>
        <NoteLine label={tPayroll('gross')} value={format.money(slip.gross)} />
        <NoteLine label={tLine('employerInsurance')} value={format.money(slip.employerInsurance)} />
        <NoteTotal label={tPayroll('cost')} value={format.money(slip.employerCost)} />
      </dl>
      <LawLinks ids={['insurance']} />
    </>
  );
}
