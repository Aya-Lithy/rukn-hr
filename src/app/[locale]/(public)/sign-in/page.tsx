import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SignInView } from '@/features/auth/auth-views';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('auth.signIn'))('title'),
});

export default SignInView;
