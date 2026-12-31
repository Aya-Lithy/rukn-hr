import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { SignUpView } from '@/features/auth/auth-views';

export const generateMetadata = async (): Promise<Metadata> => ({
  title: (await getTranslations('auth.signUp'))('title'),
});

export default SignUpView;
