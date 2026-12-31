import 'server-only';
import { getTranslations } from 'next-intl/server';
import { daysBetween, monthOf, type IsoDate } from '@/domain/date';
import { rulesFor } from '@/domain/law/rules';
import { getFormat, getNameOf } from '@/i18n/server';
import { Link } from '@/i18n/navigation';
import type { LawChange } from '@/server/home/queries';
import { Card } from '@/ui/card';
import { Icon } from '@/ui/icon';
import { RaiseButton } from '../people/raise-button';
import { ChangedRules, RuleLaws } from '../why/rule-changes';

/** What a new law does to this very company, and the button that settles it. */
export async function LawPanel({ law, today }: { law: LawChange; today: IsoDate }) {
  const [t, tCommon, format, nameOf] = [
    await getTranslations('home.law'),
    await getTranslations('common'),
    await getFormat(),
    await getNameOf(),
  ];
  const month = monthOf(law.from);
  // A month that is approved cannot change any more. Then the raise starts with the first month that is open.
  const minimum = rulesFor(monthOf(law.raiseFrom)).minimumWage;
  const { belowMinimum, insurance } = law;
  return (
    <Card aria-labelledby="new-rules" className="overflow-hidden">
      <div className="px-5 pt-4 pb-5 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6">
          <h2 id="new-rules" className="voice text-[1.375rem] leading-(--lh-title)">
            {t(law.started ? 'since' : 'from', { date: format.date(law.from, 'day') })}
          </h2>
          <p className="text-small text-muted">
            {law.started
              ? tCommon('daysAgo', format.count(daysBetween(law.from, today)))
              : tCommon('inDays', format.count(daysBetween(today, law.from)))}
          </p>
        </div>
        <ChangedRules changes={law.changes} className="mt-3 grid gap-x-8 sm:grid-cols-3" />
      </div>

      {belowMinimum.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line bg-wait-soft px-5 py-4 sm:px-6">
          <div className="min-w-0 flex-1 basis-72">
            <p className="font-semibold">
              {t('below', { ...format.count(belowMinimum.length), minimum: format.pounds(minimum) })}
            </p>
            <ul className="flex flex-wrap gap-x-4 text-small">
              {belowMinimum.map(({ person, pay }) => (
                <li key={person.id}>
                  <Link href={`/people/${person.id}`} className="underline-offset-4 hover:underline">
                    {t('earns', { name: nameOf(person), pay: format.pounds(pay) })}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <RaiseButton from={law.raiseFrom} minimum={minimum} people={belowMinimum.length} />
        </div>
      ) : (
        <p className="flex items-center gap-2.5 border-t border-line px-5 py-3 text-small sm:px-6">
          <Icon name="check" className="text-good" />
          {t('belowNone', { minimum: format.pounds(minimum) })}
        </p>
      )}

      <div className="border-t border-line px-5 pt-3.5 pb-4 text-small sm:px-6">
        {insurance.people > 0 && (
          <p className="mb-2.5 max-w-prose">
            {t('insurance', {
              employees: format.pounds(Math.abs(insurance.employees)),
              people: tCommon('people', format.count(insurance.people)),
              company: format.pounds(insurance.company),
            })}{' '}
            <Link href={`/payroll/${month}`} className="link font-medium">
              {t('see', { month: format.monthName(month) })}
            </Link>
          </p>
        )}
        <RuleLaws changes={law.changes} inline />
      </div>
    </Card>
  );
}
