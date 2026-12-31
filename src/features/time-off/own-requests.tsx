'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';
import { useFormat, useNameOf } from '@/i18n/client';
import { leaveRules } from '@/domain/leave/kinds';
import type { LeaveRequestView } from '@/server/leave/queries';
import { SureButton } from '@/ui/sure-button';
import { Tag } from '@/ui/tag';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { cancelRequest } from './actions';
import { KindMark } from './kind-mark';

const tones = { waiting: 'wait', approved: 'done', declined: 'late', cancelled: 'plain' } as const;

/** Requests with their answers. With names for HR and managers, and without for the person who asked. */
export function RequestRows({
  requests,
  named = false,
}: {
  requests: readonly LeaveRequestView[];
  named?: boolean;
}) {
  const t = useTranslations('timeOff.mine');
  const tLeave = useTranslations('leave');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  return (
    <ul className="divide-y divide-line">
      {requests.map((request) => {
        const kind = tLeave(`kinds.${request.kind}`);
        const days = tCommon('days', format.count(request.days));
        const { answer } = request;
        return (
          <li
            key={request.id}
            tabIndex={-1}
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3 -outline-offset-3 sm:px-6"
          >
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium">
                {named ? nameOf(request.person) : format.range(request.start, request.end)}
              </p>
              <p className="flex items-baseline gap-2 text-small text-muted">
                <KindMark kind={request.kind} approved={request.status === 'approved'} />
                <span>
                  {format.join(named ? [kind, days, format.range(request.start, request.end)] : [kind, days])}
                </span>
              </p>
              {answer?.note && (
                <p className="mt-0.5 text-small">
                  {t('answered', {
                    name: answer.by ? nameOf(answer.by) : tCommon('rukn'),
                    note: answer.note,
                  })}
                </p>
              )}
            </div>
            <Tag tone={tones[request.status]}>{tLeave(`status.${request.status}`)}</Tag>
            {request.canCancel && (
              <Cancel
                id={request.id}
                label={`${t('cancel')}: ${format.range(request.start, request.end)}`}
                usesBalance={leaveRules[request.kind].usesBalance}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Cancel({ id, label, usesBalance }: { id: string; label: string; usesBalance: boolean }) {
  const t = useTranslations('timeOff.mine');
  const { busy, run } = useAct();
  const place = useRef<HTMLDivElement>(null);
  return (
    <div ref={place}>
      <SureButton
        busy={busy}
        sure={t('cancelSure')}
        label={label}
        onSure={() =>
          run(
            () => cancelRequest(id),
            () => {
              // This button is about to go. Its line stays, so the keyboard goes on from there.
              place.current?.closest('li')?.focus();
              toast.done(t(usesBalance ? 'cancelled' : 'cancelledFree'));
            },
          )
        }
      >
        {t('cancel')}
      </SureButton>
    </div>
  );
}
