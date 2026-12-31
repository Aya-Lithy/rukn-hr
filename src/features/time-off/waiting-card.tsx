'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type SubmitEvent } from 'react';
import { flushSync } from 'react-dom';
import { useFormat, useNameOf } from '@/i18n/client';
import { firstName } from '@/domain/people/name';
import type { WaitingRequest } from '@/server/leave/queries';
import { Button } from '@/ui/button';
import { Card, CardHead } from '@/ui/card';
import { TextArea } from '@/ui/field';
import { Icon } from '@/ui/icon';
import { SettledLine } from '@/ui/settled-line';
import { useSettled } from '@/ui/use-settled';
import { useAct } from '../use-act';
import { answerRequest, reopenRequest } from './actions';
import { KindMark } from './kind-mark';

type Given = 'approved' | 'declined';
/**
 * The requests that wait for this person. An answered request does not vanish: its line stays where it was,
 * says what happened and offers a way back, so a slip of the finger costs nothing.
 *
 * Pages show it even when nothing waits. Then it draws nothing, but the line of the last answer survives.
 */
export function WaitingCard({
  requests,
  title,
  hideTitle = false,
  className,
}: {
  requests: readonly WaitingRequest[];
  title: string;
  hideTitle?: boolean;
  className?: string;
}) {
  const { rows, settle, reopen } = useSettled<WaitingRequest, Given>(
    requests,
    // The same order as `listWaiting`.
    (a, b) =>
      a.askedAt.localeCompare(b.askedAt) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id),
  );
  if (rows.length === 0) return null;
  return (
    <Card aria-label={title} className={className}>
      {!hideTitle && <CardHead title={title} />}
      <ul className="divide-y divide-line">
        {rows.map(({ item, outcome }) => (
          <li key={item.id} tabIndex={-1} className="px-5 py-4 -outline-offset-3 sm:px-6">
            {outcome ? (
              <Answered request={item} given={outcome} onReopen={() => reopen(item.id)} />
            ) : (
              <Request request={item} onAnswer={(given) => settle(item, given)} />
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function useWhat(): (request: WaitingRequest) => { name: string; days: string } {
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  return (request) => ({ name: nameOf(request.person), days: tCommon('days', format.count(request.days)) });
}

function Request({ request, onAnswer }: { request: WaitingRequest; onAnswer: (given: Given) => void }) {
  const t = useTranslations('timeOff.waiting');
  const tCommon = useTranslations('common');
  const tLeave = useTranslations('leave');
  const format = useFormat();
  const nameOf = useNameOf();
  const { name, days } = useWhat()(request);
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState('');
  const { busy, run } = useAct();
  const [given, setGiven] = useState<Given | null>(null);
  const declineButton = useRef<HTMLButtonElement>(null);

  const closeForm = () => {
    // The button is drawn again first, and then it takes the focus back.
    flushSync(() => setDeclining(false));
    declineButton.current?.focus();
  };
  const answer = (next: Given, words?: string) => {
    setGiven(next);
    run(
      () => answerRequest({ id: request.id, answer: next, note: words || undefined }),
      () => onAnswer(next),
    );
  };
  const decline = (event: SubmitEvent) => {
    event.preventDefault();
    answer('declined', note);
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="font-semibold">{name}</h3>
          <p className="flex flex-wrap items-center gap-x-2">
            <KindMark kind={request.kind} approved={false} />
            <span>{format.join([tLeave(`kinds.${request.kind}`), days])}</span>
            <span className="text-muted">{format.range(request.start, request.end)}</span>
          </p>
          {request.note && (
            <p className="mt-1.5 max-w-prose border-s-2 border-line ps-3 text-muted">{request.note}</p>
          )}
          <div className="mt-1 text-small text-muted">
            {request.leftAfter !== null && (
              <p>{t('leftAfter', { days: tCommon('days', format.count(request.leftAfter)) })}</p>
            )}
            {request.alsoAway.length > 0 && (
              <p className="flex items-start gap-1.5 text-wait-ink">
                <Icon name="people" className="mt-0.5 size-4" />
                {t('also', { names: format.list(request.alsoAway.map(nameOf)) })}
              </p>
            )}
          </div>
        </div>
        {!declining && (
          <div className="flex gap-2">
            <Button
              ref={declineButton}
              size="small"
              look="plain"
              aria-label={t('declineFor', { name })}
              onClick={() => setDeclining(true)}
            >
              {t('decline')}
            </Button>
            <Button
              size="small"
              look="quiet"
              icon="check"
              busy={busy && given === 'approved'}
              aria-label={t('approveFor', { name })}
              onClick={() => answer('approved')}
            >
              {t('approve')}
            </Button>
          </div>
        )}
      </div>
      {declining && (
        <form
          onSubmit={decline}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeForm();
          }}
          className="mt-3 animate-arrive border-t border-line pt-3"
        >
          <TextArea
            label={t('why', { name: firstName(name) })}
            hint={t('whyHint')}
            optional
            autoFocus
            maxLength={500}
            value={note}
            onChange={setNote}
          />
          <div className="mt-3 flex justify-end gap-2">
            <Button size="small" look="plain" onClick={closeForm}>
              {tCommon('cancel')}
            </Button>
            <Button size="small" type="submit" busy={busy}>
              {t('send')}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

function Answered({
  request,
  given,
  onReopen,
}: {
  request: WaitingRequest;
  given: Given;
  onReopen: () => void;
}) {
  const t = useTranslations('timeOff.waiting');
  const what = useWhat()(request);
  const { busy, run } = useAct();
  return (
    <SettledLine
      good={given === 'approved'}
      busy={busy}
      onUndo={() => run(() => reopenRequest(request.id), onReopen)}
    >
      {t(given, what)}
    </SettledLine>
  );
}
