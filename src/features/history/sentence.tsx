import 'server-only';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { roles, type Role } from '@/domain/access/can';
import { isIsoDate, isYearMonth } from '@/domain/date';
import { fileItems, type FileItem } from '@/domain/deadlines/find';
import { isLeaveKind } from '@/domain/leave/kinds';
import { getFormat, getNameOf } from '@/i18n/server';
import type { HistoryEntry } from '@/server/history/queries';

type Details = HistoryEntry['details'];
const items = ['bonus', 'overtimeDay', 'overtimeNight', 'advance'] as const;
type Item = (typeof items)[number];

const among = <Value extends string>(list: readonly Value[], value: unknown): Value | null =>
  list.find((one) => one === value) ?? null;

/** Turns an entry of the history into a sentence. The database keeps facts only, so both languages can tell it. */
export async function getSentence(): Promise<(entry: HistoryEntry) => ReactNode> {
  const [t, tPeople, tLeave, tCommon, tPhrases] = await Promise.all([
    getTranslations('history'),
    getTranslations('people'),
    getTranslations('leave'),
    getTranslations('common'),
    getTranslations('phrases'),
  ]);
  const [format, nameOf, locale] = [await getFormat(), await getNameOf(), await getLocale()];

  const date = (value: unknown) => (isIsoDate(value) ? format.date(value) : '');
  const money = (value: unknown) => format.pounds(Number(value ?? 0));
  const count = (value: unknown) => format.count(Number(value ?? 0));
  const signed = (days: number) => `\u200e${days > 0 ? '+' : ''}${format.number(days)}`;

  const leaveOf = ({ kind, start, end, days }: Details): string =>
    isLeaveKind(kind) && isIsoDate(start) && isIsoDate(end)
      ? t('leave', {
          kind: tLeave(`kinds.${kind}`),
          days: tCommon('days', count(days)),
          range: format.range(start, end),
        })
      : '';
  const itemValue = (item: Item | null, value: unknown): string =>
    item === 'bonus' || item === 'advance' ? money(value) : tPhrases('hours', count(value));

  const valuesOf = ({ subject, details: d }: HistoryEntry): Record<string, string> => {
    const item = among<Item>(items, d.kind);
    const paper = among<FileItem>(fileItems, d.item);
    const role = among<Role>(roles, d.role);
    return {
      name: subject ? nameOf(subject) : t('someone'),
      holiday: format.text(String((locale === 'ar' ? d.nameAr : d.nameEn) ?? '')),
      day: date(d.day),
      to: date(d.to),
      until: date(d.until),
      date: date(d.date),
      from: date(d.from),
      month: isYearMonth(d.month) ? format.month(d.month) : '',
      pay: money(d.pay),
      before: money(d.before),
      net: money(d.net),
      people: tCommon('people', count(d.people)),
      role: role ? t(`roles.${role}`) : '',
      paper: paper ? format.text(tPeople(`file.${paper}`)) : '',
      item: item ? t(`items.${item}`) : '',
      value: itemValue(item, d.value),
      leave: leaveOf(d),
      year: format.text(String(d.year ?? '')),
      adjusted: signed(Number(d.days ?? 0)),
    };
  };

  return function sentence(entry) {
    // The first pay of someone has nothing to be compared with.
    const event = entry.event === 'pay.changed' && !entry.details.before ? 'pay.set' : entry.event;
    return t.rich(`events.${event}`, {
      ...valuesOf(entry),
      b: (name) => <strong className="font-semibold">{name}</strong>,
    });
  };
}
