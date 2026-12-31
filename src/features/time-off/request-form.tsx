'use client';

import { useTranslations } from 'next-intl';
import { useState, type SubmitEvent } from 'react';
import { addDays, addMonths, eachDay, type IsoDate } from '@/domain/date';
import { leaveKinds, type LeaveKind } from '@/domain/leave/kinds';
import { isWorkingDay, MATERNITY, reviewRequest, type RequestFacts } from '@/domain/leave/request';
import type { SourceId } from '@/domain/law/sources';
import { useFormat, useNameOf } from '@/i18n/client';
import { useRouter } from '@/i18n/navigation';
import type { PersonRef } from '@/server/people/refs';
import { Button } from '@/ui/button';
import { Choices, SelectField, TextArea } from '@/ui/field';
import { Page, PageHead } from '@/ui/page';
import { RangeCalendar, type Range } from '@/ui/range-calendar';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { LawLinks } from '../why/working-note';
import { ask, cancelRequest } from './actions';
import { CheckList } from './check-list';

const usual: readonly LeaveKind[] = ['annual', 'casual', 'sick'];

/** Some leave has the length that the law gives it. The person only chooses the first day. */
const lastDayOf: Partial<Record<LeaveKind, (start: IsoDate) => IsoDate>> = {
  maternity: (start) => addDays(addMonths(start, MATERNITY.months), -1),
  hajj: (start) => addDays(addMonths(start, 1), -1),
  birth: (start) => start,
};

export function RequestForm({
  person,
  facts,
  holidays,
  people,
}: {
  person: PersonRef;
  facts: RequestFacts;
  holidays: readonly { day: IsoDate; nameEn: string; nameAr: string }[];
  /** HR can record leave for anyone. Null for someone who asks for themselves. */
  people: readonly PersonRef[] | null;
}) {
  const t = useTranslations('timeOff.ask');
  const tCommon = useTranslations('common');
  const tLeave = useTranslations('leave');
  const format = useFormat();
  const nameOf = useNameOf();
  const router = useRouter();
  const { busy, run } = useAct();
  const [kind, setKind] = useState<LeaveKind>('annual');
  const [range, setRange] = useState<Range | null>(null);
  const [note, setNote] = useState('');
  const [showAll, setShowAll] = useState(false);
  const [shownFor, setShownFor] = useState(person.id);
  const [picked, setPicked] = useState<string | null>(null);

  const suits = (one: LeaveKind) =>
    (one !== 'maternity' || facts.person.gender === 'female') &&
    (one !== 'birth' || facts.person.gender === 'male');
  const clear = () => {
    setKind('annual');
    setRange(null);
    setNote('');
  };
  if (person.id !== shownFor) {
    setShownFor(person.id);
    setPicked(null);
    // Whoever picks another name in the list keeps the days. Whoever comes from another page starts empty.
    if (person.id !== picked) {
      clear();
    } else if (!suits(kind)) {
      setKind('annual');
      setRange(null);
    }
  }
  const review = range && reviewRequest({ kind, ...range }, facts);
  const count = review?.days.length ?? 0;
  const free = range && review ? eachDay(range.start, range.end).length - count : 0;
  const holidayNames = new Map(holidays.map((holiday) => [holiday.day, format.text(nameOf(holiday))]));
  const endFor = lastDayOf[kind];
  const name = nameOf(person);
  const days = tCommon('days', format.count(count));

  const kinds = leaveKinds.filter((one) => (showAll || usual.includes(one) || one === kind) && suits(one));

  const chooseKind = (next: LeaveKind) => {
    setKind(next);
    const fixed = lastDayOf[next];
    if (fixed && range) setRange({ start: range.start, end: fixed(range.start) });
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!range || !review?.allowed) return;
    run(
      () => ask({ employeeId: person.id, kind, ...range, note: note.trim() || undefined }),
      ({ id }) => {
        // Next.js keeps this page. The next request starts empty.
        clear();
        router.push('/time-off');
        toast.done(people ? t('recorded', { name, days }) : t('asked', { days }), {
          label: tCommon('undo'),
          run: () => run(() => cancelRequest(id), () => toast.done(tCommon('undone'))), // prettier-ignore
        });
      },
    );
  };

  const sources = [
    ...new Set((review?.checks ?? []).flatMap((check): SourceId[] => (check.source ? [check.source] : []))),
  ];

  return (
    <form onSubmit={submit}>
      <Page
        margin={
          <div className="max-w-md rounded-card border border-line bg-surface p-5 margin:sticky margin:top-[calc(var(--strip-height)+2rem)]">
            <div aria-live="polite">
              {range && review ? (
                <>
                  <h2 className="voice text-[1.375rem] leading-(--lh-title)">{t('count', { days })}</h2>
                  <p className="text-muted">
                    {format.join([tLeave(`kinds.${kind}`), format.range(range.start, range.end)])}
                  </p>
                  {free > 0 && count > 0 && (
                    <p className="mt-1 text-small text-muted">{t('free', format.count(free))}</p>
                  )}
                  <div className="mt-4 border-t border-line pt-4">
                    <CheckList checks={review.checks} />
                    <LawLinks ids={sources} />
                  </div>
                </>
              ) : (
                <>
                  <h2 className="voice text-[1.375rem] leading-(--lh-title)">{t('none')}</h2>
                  <p className="mt-1 text-small text-muted">{t('noneAbout')}</p>
                </>
              )}
            </div>
            <Button type="submit" busy={busy} disabled={!review?.allowed} className="mt-5 w-full">
              {count > 0 ? t(people ? 'sendFor' : 'send', format.count(count)) : t('sendNone')}
            </Button>
          </div>
        }
      >
        <PageHead
          back={{ href: '/time-off', label: useTranslations('timeOff')('title') }}
          title={people ? t('titleFor', { name }) : t('title')}
        >
          {t(people ? 'aboutFor' : 'about')}
        </PageHead>
        <div className="grid gap-8">
          {people && (
            <SelectField
              label={t('who')}
              className="max-w-sm"
              value={person.id}
              onChange={(id) => {
                setPicked(id);
                router.replace(`/time-off/new?for=${id}`, { scroll: false });
              }}
              options={people.map((one) => ({ value: one.id, label: nameOf(one) }))}
            />
          )}
          <div>
            <Choices<LeaveKind>
              label={t('kind')}
              columns="sm:grid-cols-3"
              value={kind}
              onChange={chooseKind}
              options={kinds.map((one) => ({
                value: one,
                label: tLeave(`kinds.${one}`),
                about: tLeave(`about.${one}`),
              }))}
            />
            {!showAll && (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="mt-2 min-h-9 text-small font-medium underline underline-offset-4"
              >
                {t('more')}
              </button>
            )}
          </div>
          <fieldset>
            <legend className="font-medium">{t('days')}</legend>
            <p className="mb-3 text-small text-muted">{t(endFor ? 'firstDay' : 'daysHint')}</p>
            <div className="rounded-card border border-line bg-surface p-3 sm:p-5">
              <RangeCalendar
                value={range}
                onChange={setRange}
                today={facts.today}
                counted={new Set(review?.days)}
                endFor={endFor}
                markOf={(day) => ({
                  free: !isWorkingDay(day, facts.calendar),
                  holiday: holidayNames.get(day),
                  taken: facts.booked.has(day),
                })}
              />
            </div>
          </fieldset>
          <TextArea
            label={t('note')}
            hint={t('noteHint')}
            optional
            maxLength={500}
            value={note}
            onChange={setNote}
            className="max-w-xl"
          />
        </div>
      </Page>
    </form>
  );
}
