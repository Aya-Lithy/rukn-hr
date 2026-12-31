import 'server-only';
import { getTranslations } from 'next-intl/server';
import type { Deadline } from '@/domain/deadlines/find';
import { Messages } from '@/i18n/messages';
import { getFormat } from '@/i18n/server';
import { requireSession } from '@/server/auth/session';
import { getDeadlinePage } from '@/server/deadlines/queries';
import { getTeamHome } from '@/server/home/queries';
import { orNotFound } from '@/server/page';
import { Page, PageHead } from '@/ui/page';
import { HolidaysAhead } from '../home/team-margin';
import { DeadlineBoard } from './deadline-list';

/** Every date that the law watches, the late ones first. */
export async function DeadlinesView() {
  const { scope } = await requireSession();
  const [{ deadlines, today, openMonth }, { holidays }] = await Promise.all([
    orNotFound(getDeadlinePage(scope)),
    getTeamHome(scope),
  ]);
  const [t, format] = [await getTranslations('deadlines.page'), await getFormat()];
  const count = (level: Deadline['level']) => deadlines.filter((deadline) => deadline.level === level).length;
  const [late, soon] = [count('overdue'), count('soon')];
  const title =
    late > 0
      ? t('late', format.count(late))
      : soon > 0
        ? format.text(t('soon', format.count(soon)))
        : t('calm');
  const about =
    late === 0
      ? t(soon > 0 ? 'notLate' : 'calmAbout')
      : soon > 0 && format.text(t('alsoSoon', format.count(soon)));

  return (
    <Messages only={['deadlines', 'people', 'payroll']}>
      <Page
        margin={
          <div className="max-w-md margin:pt-2">
            <HolidaysAhead holidays={holidays} />
          </div>
        }
      >
        <PageHead title={title}>{about}</PageHead>
        <DeadlineBoard deadlines={deadlines} today={today} openMonth={openMonth} />
      </Page>
    </Messages>
  );
}
