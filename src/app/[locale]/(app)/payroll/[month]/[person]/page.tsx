import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { isYearMonth } from '@/domain/date';
import { PayslipBones, PayslipView } from '@/features/payroll/payslip-view';
import { requireSession } from '@/server/auth/session';
import { idFrom } from '@/server/page';

type Props = PageProps<'/[locale]/payroll/[month]/[person]'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('payroll'))('title'),
});

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<PayslipBones />}>
      <Slip params={params} />
    </Suspense>
  );
}

async function Slip({ params }: Pick<Props, 'params'>) {
  const [{ scope }, { month, person }] = [await requireSession(), await params];
  if (!isYearMonth(month)) notFound();
  return <PayslipView scope={scope} employeeId={idFrom(person)} month={month} mine={false} />;
}
