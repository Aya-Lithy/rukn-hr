import 'server-only';
import { getTranslations } from 'next-intl/server';
import { getFormat, getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import type { AwayPerson, HolidayAhead } from '@/server/home/queries';
import { KindMark } from '../time-off/kind-mark';

/** Beside the home page: who is not here today, and which days nobody will be. */
export async function TeamMargin({
  away,
  holidays,
}: {
  away: readonly AwayPerson[];
  holidays: readonly HolidayAhead[];
}) {
  const [t, tLeave] = [await getTranslations('home'), await getTranslations('leave')];
  const [format, nameOf] = [await getFormat(), await getNameOf()];
  return (
    <div className="grid max-w-md gap-8 margin:pt-2">
      <section>
        <h2 className="mb-1 voice text-lead">{t('away.title')}</h2>
        {away.length === 0 ? (
          <p className="text-small text-muted">{t('away.nobody')}</p>
        ) : (
          <ul>
            {away.map(({ person, until, kind }) => (
              <li key={person.id} className="border-t border-line py-2 text-small first:border-0">
                <Link
                  href={`/people/${person.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {nameOf(person)}
                </Link>
                <p className="flex items-center gap-2 text-muted">
                  <KindMark kind={kind} />
                  <span>
                    {kind ? `${tLeave(`kinds.${kind}`)} ` : ''}
                    {t('away.until', { date: format.date(until, 'day') })}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <HolidaysAhead holidays={holidays} />
    </div>
  );
}

/** The next public holidays, and whether the Cabinet has confirmed them. */
export async function HolidaysAhead({ holidays }: { holidays: readonly HolidayAhead[] }) {
  const [t, tCommon, format, nameOf] = [
    await getTranslations('home.holidays'),
    await getTranslations('common'),
    await getFormat(),
    await getNameOf(),
  ];
  return (
    <section>
      <h2 className="mb-1 voice text-lead">{t('title')}</h2>
      {holidays.length === 0 ? (
        <p className="text-small text-muted">{t('none')}</p>
      ) : (
        <ul>
          {holidays.map((holiday) => (
            <li key={holiday.from} className="border-t border-line py-2 text-small first:border-0">
              <p className="flex justify-between gap-4">
                <span className="font-medium">{format.text(nameOf(holiday))}</span>
                <span className="shrink-0 text-muted">{tCommon('inDays', format.count(holiday.inDays))}</span>
              </p>
              <p className="text-muted">
                {format.range(holiday.from, holiday.to)}
                {!holiday.confirmed && <span className="block text-note">{t('expected')}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
