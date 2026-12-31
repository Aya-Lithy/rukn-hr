'use client';

import { useTranslations } from 'next-intl';
import type { IsoDate } from '@/domain/date';
import type { Money } from '@/domain/money';
import { useFormat } from '@/i18n/client';
import { Button } from '@/ui/button';
import type { Look, Size } from '@/ui/button-style';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { raiseEveryoneToMinimum, undoRaise } from './actions';

/** Settles a new minimum wage for everyone at once. A raise can be taken back, so it does not ask twice. */
export function RaiseButton({
  from,
  minimum,
  people,
  look,
  size,
}: {
  from: IsoDate;
  minimum: Money;
  people: number;
  look?: Look;
  size?: Size;
}) {
  const t = useTranslations('payroll.run.minimum');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const { busy, run } = useAct();
  const values = { minimum: format.pounds(minimum), date: format.date(from) };

  const raise = () =>
    run(
      () => raiseEveryoneToMinimum(from),
      ({ people: raised, undo }) =>
        toast.done(
          t('raised', { ...values, ...format.count(raised) }),
          undo.length > 0
            ? { label: tCommon('undo'), run: () => run(() => undoRaise(undo), () => toast.done(tCommon('undone'))) } // prettier-ignore
            : undefined,
        ),
    );

  return (
    <Button look={look} size={size} busy={busy} onClick={raise}>
      {t('raise', { ...values, ...format.count(people) })}
    </Button>
  );
}
