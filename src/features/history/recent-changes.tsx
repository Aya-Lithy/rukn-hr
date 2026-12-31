import 'server-only';
import { getTranslations } from 'next-intl/server';
import { getFormat, getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import type { HistoryEntry } from '@/server/history/queries';
import { getSentence } from './sentence';

/** The last few changes about one person, for the margin of their page. */
export async function RecentChanges({
  entries,
  title,
  href,
}: {
  entries: readonly HistoryEntry[];
  title: string;
  href: string;
}) {
  const [t, tCommon] = [await getTranslations('history'), await getTranslations('common')];
  const [format, nameOf, sentence] = [await getFormat(), await getNameOf(), await getSentence()];
  if (entries.length === 0) return null;
  return (
    <section className="max-w-md margin:pt-2">
      <h2 className="mb-1 voice text-lead">{title}</h2>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id} className="border-t border-line py-2 text-small first:border-0">
            <p>{sentence(entry)}</p>
            <p className="text-note text-muted">
              {format.join([format.date(entry.day), entry.actor ? nameOf(entry.actor) : tCommon('rukn')])}
            </p>
          </li>
        ))}
      </ol>
      <Link href={href} className="link mt-2 inline-block text-small font-medium">
        {t('all')}
      </Link>
    </section>
  );
}
