import 'server-only';
import { getTranslations } from 'next-intl/server';
import { firstName } from '@/domain/people/name';
import { hourNow } from '@/server/clock';

/** "Good morning, Mona", by the clock in Cairo. */
export async function getHello(name: string): Promise<string> {
  const t = await getTranslations('home.hello');
  const hour = hourNow();
  const part = hour >= 4 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : 'evening';
  return t(part, { name: firstName(name) });
}
