'use client';

import { useTranslations } from 'next-intl';
import { useOptimistic, useTransition } from 'react';
import type { IsoDate } from '@/domain/date';
import type { FileItem } from '@/domain/deadlines/find';
import { useFormat } from '@/i18n/client';
import { Card, CardHead } from '@/ui/card';
import { Checkbox } from '@/ui/field';
import { Icon } from '@/ui/icon';
import { toast } from '@/ui/toast';
import { reach, useRefusal } from '../use-act';
import { LawLinks } from '../why/working-note';
import { receive } from './actions';

type Paper = { item: FileItem; receivedOn: IsoDate | null };

/** The papers that the law wants in the file of every employee. HR ticks them off, and the person can look. */
export function PapersCard({
  employeeId,
  name,
  file,
  today,
  canEdit,
}: {
  employeeId: string;
  name: string;
  file: readonly Paper[];
  today: IsoDate;
  canEdit: boolean;
}) {
  const t = useTranslations('people');
  const format = useFormat();
  const say = useRefusal();
  const [, startTransition] = useTransition();
  const [papers, tick] = useOptimistic(file, (now, change: Paper) =>
    now.map((paper) => (paper.item === change.item ? change : paper)),
  );

  const set = (item: FileItem, received: boolean) =>
    startTransition(async () => {
      tick({ item, receivedOn: received ? today : null });
      const answer = await reach(() => receive(employeeId, item, received));
      if (!answer.ok) toast.failed(say(answer.code));
      else
        toast.done(
          t(received ? 'papers.got' : 'papers.taken', { item: format.text(t(`file.${item}`)), name }),
        );
    });

  return (
    <Card>
      <CardHead title={t('papers.title')} />
      <div className="px-5 pb-5 sm:px-6">
        <p className="mb-2 text-small text-muted">{t('papers.about')}</p>
        {papers.map(({ item, receivedOn }) => {
          const label = format.text(t(`file.${item}`));
          const state = receivedOn
            ? t('papers.received', { date: format.date(receivedOn) })
            : t('papers.missing');
          return canEdit ? (
            <Checkbox
              key={item}
              label={label}
              hint={state}
              checked={receivedOn !== null}
              onChange={(checked) => set(item, checked)}
            />
          ) : (
            <p key={item} className="flex items-start gap-3 py-1.5">
              <Icon name={receivedOn ? 'check' : 'minus'} className="mt-0.5 text-muted" />
              <span>
                <span className="font-medium">{label}</span>
                <span className="block text-small text-muted">{state}</span>
              </span>
            </p>
          );
        })}
        <LawLinks ids={['labour.92']} className="mt-2" />
      </div>
    </Card>
  );
}
