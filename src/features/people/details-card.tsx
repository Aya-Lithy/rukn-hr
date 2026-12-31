import 'server-only';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { getFormat } from '@/i18n/server';
import type { PersonProfile } from '@/server/people/queries';
import { Card, CardHead } from '@/ui/card';
import { sayMonths } from './length';
import { Secret } from './secret';

/** Personal details and the terms of the job. The person and HR see them, and nobody else. */
export async function DetailsCard({ profile, name }: { profile: PersonProfile; name: string }) {
  const { person, details, isSelf } = profile;
  const [t, tPlaces, tCommon, format] = [
    await getTranslations('people.details'),
    await getTranslations('people.places'),
    await getTranslations('common'),
    await getFormat(),
  ];
  if (!details) return null;
  const known = details === 'missing' ? null : details;
  const born = known && format.date(known.birthDate);

  const lines: [label: string, value: ReactNode][] = [
    [t('nationalId'), known?.nationalId && <Secret value={known.nationalId} name={t('nationalId')} />],
    [
      t('born'),
      known && (known.governorate ? t('bornIn', { date: born!, place: tPlaces(known.governorate) }) : born),
    ],
    [t('phone'), known?.phone && <bdi dir="ltr">{format.text(known.phone)}</bdi>],
    [t('number'), format.number(person.code)],
    [
      t('contract'),
      person.contractEnd ? t('contractUntil', { date: format.date(person.contractEnd) }) : t('contractOpen'),
    ],
    [
      t('probation'),
      person.probationEnd
        ? t('probationUntil', { date: format.date(person.probationEnd) })
        : t('probationDone'),
    ],
    [
      t('earlier'),
      known && known.priorServiceMonths > 0 && sayMonths(known.priorServiceMonths, format, tCommon),
    ],
    [t('disability'), known?.hasDisability && format.text(t('disabilityMeans'))],
    [t('hazard'), known?.hazardousWork && format.text(t('hazardMeans'))],
  ];
  return (
    <Card>
      <CardHead title={t('title')} />
      <dl className="px-5 pb-2 sm:px-6">
        {lines
          .filter(([, value]) => Boolean(value))
          .map(([label, value]) => (
            <div
              key={label}
              className="border-t border-line py-2.5 first:border-0 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-4"
            >
              <dt className="text-small text-muted">{label}</dt>
              <dd className="min-w-0 break-words">{value}</dd>
            </div>
          ))}
      </dl>
      <p className="border-t border-line px-5 py-3 text-note text-muted sm:px-6">
        {isSelf ? t('privateOwn') : t('private', { name })}
      </p>
    </Card>
  );
}
