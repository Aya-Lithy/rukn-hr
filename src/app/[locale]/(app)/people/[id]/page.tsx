import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { PersonView } from '@/features/people/person-view';
import { ListBones } from '@/features/shell/bones';

type Props = PageProps<'/[locale]/people/[id]'>;

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('people'))('title'),
});

export default function Page({ params }: Props) {
  return (
    <Suspense fallback={<ListBones rows={6} />}>
      <PersonView params={params} />
    </Suspense>
  );
}
