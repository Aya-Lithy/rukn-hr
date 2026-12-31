import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { SettingsView } from '@/features/settings/settings-view';
import { ListBones } from '@/features/shell/bones';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('settings'))('title'),
});

export default function Page({ searchParams }: PageProps<'/[locale]/settings'>) {
  return (
    <Suspense fallback={<ListBones />}>
      <SettingsView searchParams={searchParams} />
    </Suspense>
  );
}
