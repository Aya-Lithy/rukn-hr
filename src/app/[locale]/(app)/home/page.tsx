import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { HrHome } from '@/features/home/hr-home';
import { OwnHome } from '@/features/home/own-home';
import { getNameOf } from '@/i18n/server';
import { requireSession } from '@/server/auth/session';
import { Card } from '@/ui/card';
import { Bone, BoneRows } from '@/ui/skeleton';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('home'))('title'),
});

export default function Page() {
  return (
    <Suspense fallback={<HomeBones />}>
      <Home />
    </Suspense>
  );
}

async function Home() {
  const { scope, person } = await requireSession();
  const name = (await getNameOf())(person);
  return scope.role === 'admin' ? (
    <HrHome scope={scope} name={name} />
  ) : (
    <OwnHome scope={scope} name={name} />
  );
}

const HomeBones = () => (
  <div className="margin:me-(--margin-width)">
    <Bone className="mb-2 h-4 w-40" />
    <Bone className="mb-3 h-9 w-72 max-w-full" />
    <Bone className="mb-7 h-4 w-96 max-w-full" />
    <Card className="mb-5 h-56" />
    <Card>
      <BoneRows rows={4} />
    </Card>
  </div>
);
