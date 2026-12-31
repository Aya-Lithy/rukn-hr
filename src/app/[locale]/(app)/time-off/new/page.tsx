import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { ListBones } from '@/features/shell/bones';
import { NewRequest } from '@/features/time-off/new-request';

type Props = PageProps<'/[locale]/time-off/new'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('timeOff'))('ask.title'),
});

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<ListBones rows={6} />}>
      <NewRequest searchParams={searchParams} />
    </Suspense>
  );
}
