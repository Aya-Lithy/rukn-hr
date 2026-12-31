import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { DeadlinesView } from '@/features/deadlines/deadlines-view';
import { ListBones } from '@/features/shell/bones';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('deadlines'))('title'),
});

export default function Page() {
  return (
    <Suspense fallback={<ListBones />}>
      <DeadlinesView />
    </Suspense>
  );
}
