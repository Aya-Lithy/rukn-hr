'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { IsoDate } from '@/domain/date';
import { useFormat } from '@/i18n/client';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuItem } from '@/ui/menu';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { endWork } from './actions';
import { LeavingDialog } from './leaving-dialog';

/** What is done to someone only once: they leave, or they change their mind. */
export function PersonMenu({
  employeeId,
  name,
  hireDate,
  endDate,
  today,
}: {
  employeeId: string;
  name: string;
  hireDate: IsoDate;
  endDate: IsoDate | null;
  today: IsoDate;
}) {
  const t = useTranslations('people');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const [leaving, setLeaving] = useState(false);
  const { run } = useAct();
  const stay = () => run(() => endWork(employeeId, null), () => toast.done(t('leaving.stays', { name }))); // prettier-ignore

  return (
    <>
      <Menu trigger={<IconButton icon="dots" label={t('profile.more', { name })} className="size-11" />}>
        {endDate ? (
          <MenuItem icon="undo" onClick={stay}>
            {t('leaving.back')}
          </MenuItem>
        ) : (
          <MenuItem icon="signOut" onClick={() => setLeaving(true)}>
            {t('leaving.action')}
          </MenuItem>
        )}
      </Menu>
      <LeavingDialog
        open={leaving}
        onClose={() => setLeaving(false)}
        {...{ employeeId, name, hireDate }}
        suggested={today}
        onSaved={(date) =>
          toast.done(t('leaving.saved', { name, date: format.date(date) }), {
            label: tCommon('undo'),
            run: stay,
          })
        }
      />
    </>
  );
}
