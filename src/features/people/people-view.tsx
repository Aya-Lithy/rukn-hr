import 'server-only';
import { getTranslations } from 'next-intl/server';
import { can } from '@/domain/access/can';
import { Messages } from '@/i18n/messages';
import { getFormat } from '@/i18n/server';
import { requireSession } from '@/server/auth/session';
import { listPeople } from '@/server/people/queries';
import { ButtonLink } from '@/ui/button-link';
import { Page, PageHead } from '@/ui/page';
import { PeopleTable } from './people-table';

export async function PeopleView() {
  const { scope } = await requireSession();
  const { people, departments, today } = await listPeople(scope);
  const [t, format] = [await getTranslations('people'), await getFormat()];
  const isHr = can(scope, 'people.edit');
  const here = people.filter(
    (person) => person.hireDate <= today && (!person.endDate || person.endDate >= today),
  );
  return (
    <Messages only={['people']}>
      <Page>
        <PageHead
          title={t('count', format.count(here.length))}
          actions={
            isHr && (
              <ButtonLink href="/people/new" icon="plus">
                {t('add')}
              </ButtonLink>
            )
          }
        >
          {t('away', format.count(here.filter((person) => person.away).length))}
        </PageHead>
        <PeopleTable people={people} departments={departments} today={today} isHr={isHr} />
      </Page>
    </Messages>
  );
}
