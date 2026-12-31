import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { isYearMonth } from '@/domain/date';
import { RunScreen } from '@/features/payroll/run-screen';
import { ListBones } from '@/features/shell/bones';
import { Messages } from '@/i18n/messages';
import { requireSession } from '@/server/auth/session';
import { orNotFound } from '@/server/page';
import { getPayrollRun } from '@/server/payroll/queries';

type Props = PageProps<'/[locale]/payroll/[month]'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('payroll'))('title'),
});

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<ListBones />}>
      <Run params={params} />
    </Suspense>
  );
}

async function Run({ params }: Pick<Props, 'params'>) {
  const [{ scope }, { month }] = [await requireSession(), await params];
  if (!isYearMonth(month)) notFound();
  const run = await orNotFound(getPayrollRun(scope, month));
  return (
    <Messages only={['payroll']}>
      <RunScreen key={month} run={run} locale={await getLocale()} />
    </Messages>
  );
}
