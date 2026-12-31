'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { daysBetween, type IsoDate } from '@/domain/date';
import { useFormat, useNameOf } from '@/i18n/client';
import type { HolidayChange } from '@/server/company/commands';
import { Button } from '@/ui/button';
import { Card, CardHead } from '@/ui/card';
import { useSubject } from '@/ui/dialog';
import { Icon } from '@/ui/icon';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuItem } from '@/ui/menu';
import { Tag } from '@/ui/tag';
import { toast } from '@/ui/toast';
import { useAct } from '../use-act';
import { removeDayOff, undoHoliday } from './actions';
import { NewHolidayDialog, SettleDialog, useDays, type Holiday } from './holiday-dialogs';

/** From here on it is worth asking whether the Cabinet has announced the day. */
const SOON = 45;

/** The holidays ahead. The ones that come soon ask to be confirmed. */
export function HolidaysCard({ holidays, today }: { holidays: readonly Holiday[]; today: IsoDate }) {
  const t = useTranslations('settings.holidays');
  const tSettings = useTranslations('settings');
  const tCommon = useTranslations('common');
  const format = useFormat();
  const nameOf = useNameOf();
  const sayDays = useDays();
  const { run } = useAct();
  const settling = useSubject<Holiday>();
  const [adding, setAdding] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  const say = (sentence: string, { recounted, undo }: HolidayChange) =>
    toast.done(
      [sentence, recounted > 0 && tSettings('recounted', format.count(recounted))].filter(Boolean).join(' '),
      {
        label: tCommon('undo'),
        run: () => run(() => undoHoliday(undo), () => toast.done(tCommon('undone'))), // prettier-ignore
      },
    );

  const remove = (holiday: Holiday, name: string) =>
    run(
      () => removeDayOff(holiday.days.map((day) => day.id)),
      (change) => {
        say(t('saved.removed', { holiday: name }), change);
        // The row is gone, and its button with it.
        list.current?.focus();
      },
    );

  return (
    <Card>
      <CardHead title={t('title')}>
        <Button size="small" look="quiet" icon="plus" onClick={() => setAdding(true)}>
          {t('add')}
        </Button>
      </CardHead>
      <ul ref={list} tabIndex={-1} aria-label={t('title')} className="divide-y divide-line pb-1 outline-none">
        {holidays.map((holiday) => {
          const { from, to, days } = holiday;
          const name = format.text(nameOf(days[0]!));
          const isKnown = days.every((day) => day.confirmed);
          const asks = !isKnown && daysBetween(today, from) <= SOON;
          return (
            <li key={days[0]!.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 sm:px-6">
              <div className="grid min-w-0 flex-1 gap-x-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-baseline">
                <h3 className="font-medium">{name}</h3>
                <p className="text-small text-muted">
                  {sayDays(from, to)}
                  {from.slice(0, 4) !== today.slice(0, 4) && ` ${format.text(from.slice(0, 4))}`}
                </p>
              </div>
              <div className="flex items-center gap-1 sm:min-w-52 sm:justify-end">
                {isKnown ? (
                  <span className="me-2 flex items-center gap-1.5 text-small">
                    <Icon name="check" className="size-4.5 text-good" />
                    {t('confirmed')}
                  </span>
                ) : (
                  <Tag tone={asks ? 'wait' : 'plain'} className="me-2">
                    {t('expected')}
                  </Tag>
                )}
                {asks && (
                  <Button
                    size="small"
                    look="quiet"
                    aria-label={t('confirmFor', { holiday: name })}
                    onClick={() => settling.open(holiday)}
                  >
                    {t('confirm')}
                  </Button>
                )}
                <Menu
                  trigger={<IconButton icon="dots" label={t('more', { holiday: name })} className="-me-2" />}
                >
                  <MenuItem icon="calendar" onClick={() => settling.open(holiday)}>
                    {t(isKnown ? 'move' : 'confirm')}
                  </MenuItem>
                  <MenuItem icon="cross" onClick={() => remove(holiday, name)}>
                    {t('remove')}
                  </MenuItem>
                </Menu>
              </div>
            </li>
          );
        })}
      </ul>
      <SettleDialog
        holiday={settling.subject}
        open={settling.isOpen}
        onClose={settling.close}
        today={today}
        onSaved={({ days }, from, to, change) =>
          say(t('saved.settled', { holiday: format.text(nameOf(days[0]!)), day: sayDays(from, to) }), change)
        }
      />
      <NewHolidayDialog
        open={adding}
        onClose={() => setAdding(false)}
        today={today}
        onSaved={(name, day, change) =>
          say(t('saved.added', { holiday: name, day: format.date(day, 'weekday') }), change)
        }
      />
    </Card>
  );
}
