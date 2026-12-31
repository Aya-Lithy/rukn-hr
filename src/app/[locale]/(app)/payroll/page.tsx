import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { MonthsView } from '@/features/payroll/months-view';
import { ListBones } from '@/features/shell/bones';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('payroll'))('title'),
});

export default function Page() {
  return (
    <Suspense fallback={<ListBones />}>
      <MonthsView />
    </Suspense>
  );
}
