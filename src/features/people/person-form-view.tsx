import 'server-only';
import { Messages } from '@/i18n/messages';
import { requireSession } from '@/server/auth/session';
import { idFrom, orNotFound } from '@/server/page';
import { getPersonForm } from '@/server/people/queries';
import { Page } from '@/ui/page';
import { PersonForm } from './person-form';

/** Loads the form: empty for someone new, or with the details of the person in the address. */
export async function PersonFormView({ params }: { params?: Promise<{ id: string }> }) {
  const [{ scope }, person] = [await requireSession(), await params];
  const data = await orNotFound(getPersonForm(scope, person && idFrom(person.id)));
  return (
    <Messages only={['people', 'payroll']}>
      <Page>
        {/* Fresh details bring a fresh form. An old one would write its old values over the new ones. */}
        <PersonForm key={JSON.stringify(data.person?.known ?? null)} data={data} />
      </Page>
    </Messages>
  );
}
