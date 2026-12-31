import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { isYearMonth } from '@/domain/date';
import { PayslipBones, PayslipView } from '@/features/payroll/payslip-view';
import { requireSession } from '@/server/auth/session';

type Props = PageProps<'/[locale]/payslips/[month]'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('payroll'))('slip.mine'),
});

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<PayslipBones />}>
      <Slip params={params} />
    </Suspense>
  );
}

async function Slip({ params }: Pick<Props, 'params'>) {
  const [{ scope }, { month }] = [await requireSession(), await params];
  if (!isYearMonth(month)) notFound();
  return <PayslipView scope={scope} employeeId={scope.employeeId} month={month} mine />;
}
