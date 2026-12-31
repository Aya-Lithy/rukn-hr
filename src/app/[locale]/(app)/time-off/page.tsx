import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ListBones } from '@/features/shell/bones';
import { TimeOffView } from '@/features/time-off/time-off-view';

type Props = PageProps<'/[locale]/time-off'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('timeOff'))('title'),
});

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<ListBones rows={5} />}>
      <TimeOffView searchParams={searchParams} />
    </Suspense>
  );
}
