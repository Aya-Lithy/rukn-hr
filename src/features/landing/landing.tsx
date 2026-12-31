import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import { cacheLife } from 'next/cache';
import { firstDay, lastDay, monthOf, partsOf, shiftMonth, type IsoDate } from '@/domain/date';
import { groupHolidays, holidayNames, nationalHolidays } from '@/domain/law/holidays';
import { compareRules, ruleBook } from '@/domain/law/rules';
import { sources } from '@/domain/law/sources';
import { Messages } from '@/i18n/messages';
import { getStaticFormat } from '@/i18n/server';
import { today } from '@/server/clock';
import { cast, personas } from '@/server/demo/cast';
import { ButtonLink } from '@/ui/button-link';
import { Kufic } from '@/ui/logo';
import { bigTitle } from './big-title';
import { DemoButton } from './demo-button';
import { HeroPayslip } from './hero-payslip';
import { LeaveCounter } from './leave-counter';
import { PublicHeader } from './public-frame';
import { RuleCounter } from './rule-counter';

/** The page is built ahead of time and does not know when it is read. So "today" may be one day old here. */
async function recentDay(): Promise<IsoDate> {
  'use cache';
  cacheLife('days');
  return today();
}

const part = 'mx-auto max-w-[94rem] px-4 sm:px-6 rail:px-10';
const REPO = 'https://github.com/Aya-Lithy/rukn-hr';

/** What Rukn is, shown with Rukn itself: the payslip, the rules and the calendar here are the real ones. */
export async function Landing() {
  const [t, locale, format, day] = [
    await getTranslations('landing'),
    await getLocale(),
    await getStaticFormat(),
    await recentDay(),
  ];
  const person = cast.find((one) => one.code === personas.employee);
  const [before, after] = ruleBook.slice(-2);
  if (!person || !before || !after)
    throw new Error('The landing page needs its example person and two sets of rules.');
  const isPast = monthOf(day) >= after.from;

  const { year } = partsOf(day);
  const holidays = [year, year + 1].flatMap(nationalHolidays).filter((holiday) => holiday.day >= day);
  const names = holidays.map(({ id, day: on }) => ({ day: on, ...holidayNames[id] }));

  return (
    <Messages only={['landing', 'payroll', 'law']}>
      <PublicHeader path="/">
        <ButtonLink href="/sign-in" look="quiet">
          {t('nav.signIn')}
        </ButtonLink>
      </PublicHeader>

      <main>
        <div className={part}>
          <HeroPayslip
            month={monthOf(day)}
            person={format.join(
              locale === 'ar' ? [person.nameAr, person.jobAr] : [person.nameEn, person.jobEn],
            )}
          >
            <h1 className="voice text-[clamp(2.5rem,1.4rem+3.6vw,4.25rem)] leading-[1.08] font-[720]! [&:lang(ar)]:leading-[1.3]">
              {t('hero.title')}
            </h1>
            <p className="mt-5 max-w-lg text-lead text-muted">{t('hero.about')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <DemoButton>{t('hero.demo')}</DemoButton>
              <ButtonLink href="/sign-up" look="quiet">
                {t('hero.start')}
              </ButtonLink>
            </div>
            <p className="mt-4 max-w-md text-small text-muted">{t('hero.demoAbout')}</p>
          </HeroPayslip>
        </div>

        <section className="mt-20 border-y border-line bg-surface py-14 rail:mt-28 rail:py-20">
          <div className={part}>
            <RuleCounter
              title={t(isPast ? 'rules.past' : 'rules.ahead', { date: format.date(firstDay(after.from)) })}
              before={shiftMonth(after.from, -1)}
              after={after.from}
              changes={compareRules(before, after)}
            />
          </div>
        </section>

        <section className={`${part} py-14 rail:py-24`}>
          <LeaveCounter
            today={day}
            last={holidays.at(-1)?.day ?? lastDay(monthOf(day))}
            holidays={groupHolidays(names).flatMap((group) => group.days)}
          />
        </section>

        <section aria-labelledby="more" className={`${part} pb-16 rail:pb-28`}>
          <h2 id="more" className={`max-w-3xl ${bigTitle}`}>
            {t('more.title')}
          </h2>
          <dl className="mt-8 grid gap-x-12 sm:grid-cols-2 margin:grid-cols-3">
            {(['payroll', 'deadlines', 'undo', 'roles', 'arabic', 'law'] as const).map((item) => (
              <div key={item} className="border-t border-ink py-5 margin:pb-10">
                <dt className="voice text-heading">{t(`more.${item}.title`)}</dt>
                <dd className="mt-1.5 max-w-prose text-muted">
                  {item === 'law' ? format.text(t('more.law.about')) : t(`more.${item}.about`)}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="bg-strip text-strip-ink">
        <div
          className={`${part} grid gap-x-16 gap-y-12 py-14 rail:grid-cols-[minmax(0,1fr)_auto] rail:items-end rail:py-20`}
        >
          <div>
            <h2 className={`max-w-2xl ${bigTitle}`}>{t('close.title')}</h2>
            <p className="mt-3 max-w-xl text-lead opacity-80">{t('close.about')}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <DemoButton look="onStrip">{t('hero.demo')}</DemoButton>
              <ButtonLink href="/sign-up" look="plainOnStrip">
                {t('hero.start')}
              </ButtonLink>
            </div>
          </div>
          <Kufic className="h-24 self-end sm:h-32 rail:h-44" />
        </div>
        <div
          className={`${part} flex flex-wrap items-baseline justify-between gap-x-10 gap-y-3 border-t border-strip-ink/20 py-6 text-small`}
        >
          <p className="max-w-3xl opacity-80">{t('footer.about')}</p>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {(
              [
                [REPO, t('footer.code')],
                [sources['labour.124'].url, format.text(t('footer.law'))],
              ] as const
            ).map(([href, label]) => (
              <li key={href}>
                <a
                  href={href}
                  className="inline-block py-1 underline underline-offset-4 focus-visible:outline-strip-ink"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </footer>
    </Messages>
  );
}
