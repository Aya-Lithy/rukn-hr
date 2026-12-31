import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthBones, JoinView } from '@/features/auth/auth-views';

/** The address holds a secret, so it must not travel on to another site or into a search engine. */
export const metadata: Metadata = { robots: { index: false }, referrer: 'no-referrer' };

export default function Page({ params }: PageProps<'/[locale]/join/[token]'>) {
  return (
    <Suspense fallback={<AuthBones />}>
      <JoinView token={params.then(({ token }) => token)} />
    </Suspense>
  );
}
