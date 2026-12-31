'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, type ReactNode } from 'react';
import { firstDay, maxDate, monthOf, type IsoDate, type YearMonth } from '@/domain/date';
import { byUrgency, type Deadline } from '@/domain/deadlines/find';
import { rulesFor } from '@/domain/law/rules';
import { useFormat, useNameOf, useSay } from '@/i18n/client';
import { Link } from '@/i18n/navigation';
import type { DeadlineView } from '@/server/deadlines/queries';
import { Card, CardHead, PartTitle } from '@/ui/card';
import { SettledLine } from '@/ui/settled-line';
import { useSettled } from '@/ui/use-settled';
import { RaiseButton } from '../people/raise-button';
import { useAct } from '../use-act';
import { LawLinks } from '../why/working-note';
import { DeadlineAction, type Done } from './deadline-action';
import { DueTag } from './due-tag';

interface Dates {
  today: IsoDate;
  /** The first month whose pay can still change. */
  openMonth: YearMonth;
}
type Props = Dates & { deadlines: readonly DeadlineView[] };

const levels = ['overdue', 'soon', 'later'] as const satisfies readonly Deadline['level'][];

/**
 * Everything the law expects HR to act on. The late part comes first, and the same kind of work stands
 * together, so the rule is named once and the same button can be pressed down the list.
 */
export function DeadlineBoard({ deadlines, today, openMonth }: Props) {
  const t = useTranslations('deadlines');
  const format = useFormat();
  const nameOf = useNameOf();
  const { rows, settle, reopen } = useSettled<DeadlineView, Done>(deadlines, byUrgency(today));

  return levels.map((level) => {
    const kinds = Map.groupBy(
      rows.filter((row) => row.item.level === level),
      (row) => row.item.kind,
    );
    if (kinds.size === 0) return null;
    return (
      <section key={level} aria-labelledby={level} className="mb-8">
        <PartTitle id={level}>{format.text(t(`groups.${level}`))}</PartTitle>
        <div className="grid gap-4">
          {[...kinds].map(([kind, group]) => (
            <Card key={kind} aria-labelledby={`${level}-${kind}`}>
              <CardHead id={`${level}-${kind}`} title={t(`kinds.${kind}`)}>
                <LawLinks ids={[group[0]!.item.source]} className="" />
              </CardHead>
              {kind === 'minimumWage' && (
                <RaiseAll
                  waiting={group.filter((row) => !row.outcome).map((row) => row.item)}
                  openMonth={openMonth}
                />
              )}
              <ul className="divide-y divide-line">
                {group.map(({ item, outcome }) => (
                  <Row key={item.id} id={item.id}>
                    {outcome ? (
                      <DoneLine done={outcome} onReopen={() => reopen(item.id)} />
                    ) : (
                      <Work deadline={item} {...{ today, openMonth }} onDone={(done) => settle(item, done)}>
                        <Link
                          href={`/people/${item.person.id}`}
                          className="font-semibold underline-offset-4 hover:underline"
                        >
                          {nameOf(item.person)}
                        </Link>
                      </Work>
                    )}
                  </Row>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>
    );
  });
}

/** The same for one person, on their own page. There the kind of work is the headline. */
export function PersonDeadlines({ deadlines, today, openMonth, title }: Props & { title: string }) {
  const t = useTranslations('deadlines');
  const { rows, settle, reopen } = useSettled<DeadlineView, Done>(deadlines, byUrgency(today));
  if (rows.length === 0) return null;
  return (
    <Card aria-labelledby="needs">
      <CardHead id="needs" title={title} />
      <ul className="divide-y divide-line">
        {rows.map(({ item, outcome }) => (
          <Row key={item.id} id={item.id}>
            {outcome ? (
              <DoneLine done={outcome} onReopen={() => reopen(item.id)} />
            ) : (
              <Work deadline={item} {...{ today, openMonth }} onDone={(done) => settle(item, done)} law>
                <span className="font-semibold">{t(`kinds.${item.kind}`)}</span>
              </Work>
            )}
          </Row>
        ))}
      </ul>
    </Card>
  );
}

function Work({
  deadline,
  today,
  openMonth,
  onDone,
  law = false,
  children,
}: Dates & { deadline: DeadlineView; onDone: (done: Done) => void; law?: boolean; children: ReactNode }) {
  const t = useTranslations('deadlines');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const say = useSay();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div className="min-w-0 flex-1 basis-80">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {children}
          <DueTag deadline={deadline} today={today} format={format} t={t} tCommon={tCommon} />
        </p>
        <p className="mt-0.5 max-w-prose text-small text-muted">{say.phrase(deadline.message)}</p>
        {law && <LawLinks ids={[deadline.source]} className="mt-1" />}
      </div>
      <DeadlineAction {...{ deadline, today, openMonth, onDone }} />
    </div>
  );
}

function DoneLine({ done: { text, undo }, onReopen }: { done: Done; onReopen: () => void }) {
  const { busy, run } = useAct();
  return (
    <SettledLine busy={busy} onUndo={undo && (() => run(undo, onReopen))}>
      {text}
    </SettledLine>
  );
}

/** A new minimum wage reaches several people on the same day, so one button settles it for all of them. */
function RaiseAll({ waiting, openMonth }: { waiting: readonly Deadline[]; openMonth: YearMonth }) {
  const t = useTranslations('deadlines.actions');
  const format = useFormat();
  const [first] = waiting;
  if (!first || waiting.length < 2) return null;
  const from = maxDate(first.due, firstDay(openMonth));
  const minimum = rulesFor(monthOf(from)).minimumWage;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line px-5 pt-1 pb-4 sm:px-6">
      <p>{t('minimumAbout', { minimum: format.pounds(minimum), date: format.date(from) })}</p>
      <RaiseButton size="small" from={from} minimum={minimum} people={waiting.length} />
    </div>
  );
}

/** One line, which other pages can link to. The browser cannot jump to it by itself, because it arrives late. */
function Row({ id, children }: { id: string; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const row = ref.current;
    if (!row || decodeURIComponent(location.hash.slice(1)) !== id) return;
    row.scrollIntoView({ block: 'center' });
    row.focus({ preventScroll: true });
    // Only a colour, and only the browser knows the address. So no state, and no second render.
    row.dataset.target = '';
    // Next.js keeps a visited page alive, so the colour has to go when the person leaves.
    return () => {
      delete row.dataset.target;
    };
  }, [id]);
  return (
    <li
      ref={ref}
      id={id}
      tabIndex={-1}
      className="px-5 py-3.5 -outline-offset-3 data-target:bg-wait-soft/60 sm:px-6"
    >
      {children}
    </li>
  );
}
