'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { firstDay, monthOf, type IsoDate, type YearMonth } from '@/domain/date';
import type { FileItem } from '@/domain/deadlines/find';
import { firstName } from '@/domain/people/name';
import { useFormat, useNameOf } from '@/i18n/client';
import type { Answer } from '@/server/act';
import type { DeadlineView } from '@/server/deadlines/queries';
import { Button } from '@/ui/button';
import { ButtonLink } from '@/ui/button-link';
import { toast } from '@/ui/toast';
import { confirm, endWork, receive, setPay, undoConfirm, undoRaise, undoRenewal } from '../people/actions';
import { LeavingDialog } from '../people/leaving-dialog';
import { PayDialog } from '../people/pay-dialog';
import { RenewDialog } from '../people/renew-dialog';
import { useAct } from '../use-act';

/** What was done, in one sentence, and how to take it back. */
export interface Done {
  text: string;
  undo?: () => Promise<Answer>;
}

interface Props {
  deadline: DeadlineView;
  today: IsoDate;
  openMonth: YearMonth;
  onDone: (done: Done) => void;
}

const later = (a: YearMonth, b: YearMonth): YearMonth => (a > b ? a : b);

export function DeadlineAction(props: Props) {
  switch (props.deadline.kind) {
    case 'minimumWage':
      return <LiftPay {...props} />;
    case 'raise':
      return <GiveRaise {...props} />;
    case 'probation':
      return <EndProbation {...props} />;
    case 'contract':
      return <Renew {...props} />;
    case 'rest':
      return <Rest {...props} />;
    case 'file':
      return <Papers {...props} />;
  }
}

function LiftPay({ deadline: { person, raise, due }, openMonth, onDone }: Props) {
  const t = useTranslations('deadlines.actions');
  const format = useFormat();
  const name = useNameOf()(person);
  const { busy, run } = useAct();
  if (!raise) return null;
  const { allowances, atLeast } = raise;
  const month = later(openMonth, monthOf(due));
  const amount = format.pounds(atLeast);

  const lift = () =>
    run(
      () =>
        setPay(person.id, {
          from: firstDay(month),
          basic: atLeast - allowances,
          allowances,
          reason: 'minimumWage',
        }),
      ({ undo }) =>
        onDone({
          text: t('raised', { name, amount, month: format.month(month) }),
          undo: undo.length > 0 ? () => undoRaise(undo) : undefined,
        }),
    );
  return (
    <Button size="small" look="quiet" busy={busy} onClick={lift}>
      {t('raiseTo', { amount })}
    </Button>
  );
}

function GiveRaise({ deadline: { person, raise }, openMonth, onDone }: Props) {
  const t = useTranslations('deadlines.actions');
  const format = useFormat();
  const name = useNameOf()(person);
  const [open, setOpen] = useState(false);
  if (!raise) return null;
  return (
    <>
      <Button size="small" look="quiet" onClick={() => setOpen(true)}>
        {t('giveRaise')}
      </Button>
      <PayDialog
        open={open}
        onClose={() => setOpen(false)}
        employeeId={person.id}
        name={name}
        payIn={() => raise}
        atLeast={raise.atLeast}
        openMonth={openMonth}
        onSaved={({ amount, month, undo }) =>
          onDone({
            text: t('raised', { name, amount: format.pounds(amount), month: format.month(month) }),
            undo: undo.length > 0 ? () => undoRaise(undo) : undefined,
          })
        }
      />
    </>
  );
}

function EndProbation({ deadline: { person, due }, today, onDone }: Props) {
  const t = useTranslations('deadlines.actions');
  const tLeaving = useTranslations('people.leaving');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const name = useNameOf()(person);
  const [leaving, setLeaving] = useState(false);
  const { busy, run } = useAct();
  return (
    <div className="flex flex-wrap gap-2">
      {due >= today && (
        <Button size="small" look="plain" onClick={() => setLeaving(true)}>
          {t('letGo')}
        </Button>
      )}
      <Button
        size="small"
        look="quiet"
        icon="check"
        busy={busy}
        onClick={() =>
          run(
            () => confirm(person.id),
            () => onDone({ text: t('kept', { name }), undo: () => undoConfirm(person.id, due) }),
          )
        }
      >
        {t('keep', { name: firstName(name) })}
      </Button>
      <LeavingDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        employeeId={person.id}
        name={name}
        suggested={due}
        onSaved={(date) =>
          toast.done(tLeaving('saved', { name, date: format.date(date) }), {
            label: tCommon('undo'),
            run: () => run(() => endWork(person.id, null), () => toast.done(tLeaving('stays', { name }))), // prettier-ignore
          })
        }
      />
    </div>
  );
}

function Renew({ deadline: { person, due }, today, onDone }: Props) {
  const t = useTranslations('deadlines.actions');
  const format = useFormat();
  const name = useNameOf()(person);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="small" look="quiet" onClick={() => setOpen(true)}>
        {t('renew')}
      </Button>
      <RenewDialog
        open={open}
        onClose={() => setOpen(false)}
        employeeId={person.id}
        name={name}
        contractEnd={due}
        today={today}
        onSaved={(until) =>
          onDone({
            text: until ? t('renewedUntil', { name, date: format.date(until) }) : t('renewedOpen', { name }),
            undo: () => undoRenewal(person.id, due),
          })
        }
      />
    </>
  );
}

function Rest({ deadline: { person } }: Props) {
  const t = useTranslations('deadlines.actions');
  return (
    <ButtonLink size="small" look="quiet" href={`/time-off/new?for=${person.id}`}>
      {t('leave')}
    </ButtonLink>
  );
}

/** The papers that are missing, as buttons. Pressing one puts it in the file. */
function Papers({ deadline: { person, missing = [] }, onDone }: Props) {
  const t = useTranslations('deadlines.actions');
  const tPeople = useTranslations('people');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const name = useNameOf()(person);
  const { busy, run } = useAct();
  const [pressed, setPressed] = useState<FileItem | null>(null);

  const arrive = (item: FileItem) => {
    setPressed(item);
    const paper = format.text(tPeople(`file.${item}`));
    run(
      () => receive(person.id, item, true),
      () => {
        if (missing.length === 1) {
          onDone({ text: t('complete', { name }), undo: () => receive(person.id, item, false) });
        } else {
          toast.done(tPeople('papers.got', { item: paper, name }), {
            label: tCommon('undo'),
            run: () => run(() => receive(person.id, item, false), () => toast.done(tCommon('undone'))), // prettier-ignore
          });
        }
      },
    );
  };

  return (
    <div role="group" aria-label={t('papers')} className="flex flex-wrap items-center gap-2">
      {missing.map((item) => (
        <Button
          key={item}
          size="small"
          look="quiet"
          icon="plus"
          busy={busy && pressed === item}
          onClick={() => arrive(item)}
        >
          {format.text(tPeople(`file.${item}`))}
        </Button>
      ))}
    </div>
  );
}
