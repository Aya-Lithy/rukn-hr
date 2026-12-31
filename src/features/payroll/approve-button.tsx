'use client';

import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import type { YearMonth } from '@/domain/date';
import { useFormat } from '@/i18n/client';
import { Button } from '@/ui/button';
import { Dialog, DialogActions, DialogText } from '@/ui/dialog';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { approveMonth } from './actions';

/** This cannot be undone, so it asks first. */
export function ApproveButton({ month, children }: { month: YearMonth; children: ReactNode }) {
  const t = useTranslations('payroll.run');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const [open, setOpen] = useState(false);
  const { busy, run } = useAct();
  const name = format.monthName(month);

  const approve = () =>
    run(
      () => approveMonth(month),
      ({ people }) => {
        setOpen(false);
        toast.done(
          people > 0
            ? t('done', { month: name, people: tCommon('people', format.count(people)) })
            : t('doneEmpty', { month: name }),
        );
      },
    );

  return (
    <>
      <Button icon="check" onClick={() => setOpen(true)}>
        {t('approve', { month: name })}
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('dialog.title', { month: name })}>
        <DialogText>{t('dialog.about')}</DialogText>
        <div className="mt-4">{children}</div>
        <DialogActions>
          <Button look="quiet" onClick={() => setOpen(false)}>
            {tCommon('cancel')}
          </Button>
          <Button busy={busy} onClick={approve}>
            {t('dialog.confirm', { month: name })}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
