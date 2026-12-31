import 'server-only';
import { getTranslations } from 'next-intl/server';
import { can } from '@/domain/access/can';
import { Messages } from '@/i18n/messages';
import { getNameOf } from '@/i18n/server';
import { requireSession } from '@/server/auth/session';
import { getRequestPage } from '@/server/leave/queries';
import { idFrom, orNotFound } from '@/server/page';
import { listRefs } from '@/server/people/queries';
import { ButtonLink } from '@/ui/button-link';
import { Card, Empty } from '@/ui/card';
import { Page, PageHead } from '@/ui/page';
import { RequestForm } from './request-form';

/** Asking for time off, or HR writing down leave for someone who called in sick. */
export async function NewRequest({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ scope }, { for: asked }] = [await requireSession(), await searchParams];
  const isHr = can(scope, 'people.edit');
  const employeeId = isHr && typeof asked === 'string' ? idFrom(asked) : scope.employeeId;
  const [{ person, facts, holidays }, people] = await Promise.all([
    orNotFound(getRequestPage(scope, employeeId)),
    isHr ? listRefs(scope) : null,
  ]);

  if (!facts) {
    const [t, nameOf] = [await getTranslations('timeOff'), await getNameOf()];
    return (
      <Page>
        <PageHead back={{ href: '/time-off', label: t('title') }} title={t('ask.title')} />
        <Card>
          <Empty
            title={t('ask.missing', { name: nameOf(person) })}
            action={
              isHr && <ButtonLink href={`/people/${person.id}/edit`}>{t('ask.missingAction')}</ButtonLink>
            }
          >
            {t('ask.missingAbout')}
          </Empty>
        </Card>
      </Page>
    );
  }
  return (
    <Messages only={['timeOff']}>
      <RequestForm person={person} facts={facts} holidays={holidays} people={people} />
    </Messages>
  );
}
