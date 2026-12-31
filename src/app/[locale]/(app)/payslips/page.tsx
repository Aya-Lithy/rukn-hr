import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { MyPayslips } from '@/features/payroll/my-payslips';
import { ListBones } from '@/features/shell/bones';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('payroll'))('slip.allMine'),
});

export default function Page() {
  return (
    <Suspense fallback={<ListBones />}>
      <MyPayslips />
    </Suspense>
  );
}
