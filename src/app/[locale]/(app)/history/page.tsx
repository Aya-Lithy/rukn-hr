import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { HistoryView } from '@/features/history/history-view';
import { ListBones } from '@/features/shell/bones';

type Props = PageProps<'/[locale]/history'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('history'))('title'),
});

export default function Page({ searchParams }: Props) {
  return (
    <Suspense fallback={<ListBones rows={10} />}>
      <HistoryView searchParams={searchParams} />
    </Suspense>
  );
}
