import 'server-only';
import { getTranslations } from 'next-intl/server';
import { addDays, type IsoDate } from '@/domain/date';
import { getFormat, getNameOf } from '@/i18n/server';
import { requireSession } from '@/server/auth/session';
import { listHistory, type HistoryEntry } from '@/server/history/queries';
import { idFrom, orNotFound } from '@/server/page';
import { ButtonLink } from '@/ui/button-link';
import { Card, Empty } from '@/ui/card';
import { Page, PageHead } from '@/ui/page';
import { getSentence } from './sentence';

type Search = Promise<Record<string, string | string[] | undefined>>;

/** Who changed what, and when. For the day when two people remember it differently. */
export async function HistoryView({ searchParams }: { searchParams: Search }) {
  const [{ scope }, { before, of }] = [await requireSession(), await searchParams];
  const subjectId = typeof of === 'string' ? idFrom(of) : undefined;
  // The address is open to anyone's typing. The database takes only a whole number.
  const typed = Number(before);
  const from = Number.isSafeInteger(typed) && typed > 0 ? typed : undefined;
  const { entries, next, subject, today } = await orNotFound(listHistory(scope, { before: from, subjectId }));
  const [t, nameOf] = [await getTranslations('history'), await getNameOf()];
  const hrefOf = (more: Record<string, string>) => {
    const search = new URLSearchParams({ ...(subjectId && { of: subjectId }), ...more }).toString();
    return search ? `/history?${search}` : '/history';
  };

  return (
    <Page>
      <PageHead
        back={subject ? { href: `/people/${subject.id}`, label: nameOf(subject) } : undefined}
        title={subject ? t('of', { name: nameOf(subject) }) : t('heading')}
        actions={
          subject && (
            <ButtonLink look="quiet" href="/history">
              {t('all')}
            </ButtonLink>
          )
        }
      >
        {t('about')}
      </PageHead>
      <ol className="grid gap-5">
        {[...Map.groupBy(entries, (entry) => entry.day)].map(([day, list]) => (
          <li key={day}>
            <Day day={day} today={today} entries={list} />
          </li>
        ))}
      </ol>
      {entries.length === 0 && (
        <Card>
          <Empty title={t('none')} />
        </Card>
      )}
      {(next || from) && (
        <div className="mt-6 flex flex-wrap gap-2">
          {next && (
            <ButtonLink look="quiet" href={hrefOf({ before: String(next) })}>
              {t('older')}
            </ButtonLink>
          )}
          {from && (
            <ButtonLink look="plain" href={hrefOf({})}>
              {t('newest')}
            </ButtonLink>
          )}
        </div>
      )}
    </Page>
  );
}

async function Day({
  day,
  today,
  entries,
}: {
  day: IsoDate;
  today: IsoDate;
  entries: readonly HistoryEntry[];
}) {
  const [t, tCommon] = [await getTranslations('history'), await getTranslations('common')];
  const [format, nameOf, sentence] = [await getFormat(), await getNameOf(), await getSentence()];
  const date = day.slice(0, 4) === today.slice(0, 4) ? format.date(day, 'weekday') : format.date(day);
  const near = day === today ? tCommon('today') : day === addDays(today, -1) ? t('yesterday') : null;
  return (
    <Card>
      <h2 className="flex flex-wrap items-baseline gap-x-2 px-5 pt-3.5 pb-2 sm:px-6">
        {near && <span className="voice text-lead">{near}</span>}
        <span className={near ? 'text-small text-muted' : 'voice text-lead'}>{date}</span>
      </h2>
      <ul className="divide-y divide-line border-t border-line">
        {entries.map((entry) => (
          <li key={entry.id} className="flex gap-4 px-5 py-2.5 sm:px-6">
            <time
              dateTime={entry.at}
              className="w-18 shrink-0 pt-px text-small whitespace-nowrap text-muted tabular-nums"
            >
              {format.time(entry.at)}
            </time>
            <div className="min-w-0">
              <p>{sentence(entry)}</p>
              <p className="text-small text-muted">{entry.actor ? nameOf(entry.actor) : tCommon('rukn')}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
