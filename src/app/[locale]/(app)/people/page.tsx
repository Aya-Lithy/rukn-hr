import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { PeopleView } from '@/features/people/people-view';
import { ListBones } from '@/features/shell/bones';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('people'))('title'),
});

export default function Page() {
  return (
    <Suspense fallback={<ListBones rows={10} />}>
      <PeopleView />
    </Suspense>
  );
}
