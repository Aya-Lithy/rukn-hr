import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { PersonFormView } from '@/features/people/person-form-view';
import { ListBones } from '@/features/shell/bones';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('people'))('form.new'),
});

export default function Page() {
  return (
    <Suspense fallback={<ListBones rows={6} />}>
      <PersonFormView />
    </Suspense>
  );
}
