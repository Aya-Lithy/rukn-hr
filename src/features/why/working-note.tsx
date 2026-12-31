'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { sources, type SourceId } from '@/domain/law/sources';
import type { Working } from '@/domain/working';
import { useFormat, useSay } from '@/i18n/client';
import { cx } from '@/ui/cx';
import { LawLink, NoteHead, NoteLine, NoteTotal } from '@/ui/note';

/** The article behind a rule, with a link to the text itself. */
export function LawLinks({ ids, className = 'mt-3' }: { ids: readonly SourceId[]; className?: string }) {
  const t = useTranslations();
  const format = useFormat();
  if (ids.length === 0) return null;
  return (
    <ul className={cx('grid justify-items-start gap-1.5', className)}>
      {ids.map((id) => {
        const source: { law: string; article?: number; url: string } = sources[id];
        const name = t(`phrases.law.${source.law}` as 'phrases.law.labour', {
          article: String(source.article ?? ''),
        });
        return (
          <li key={id}>
            <LawLink href={source.url} newTab={t('common.newTab')}>
              {format.text(name)}
            </LawLink>
          </li>
        );
      })}
    </ul>
  );
}

/** What the rule engine worked out, written down like an accountant would. */
export function WorkingNote({
  title,
  total = title,
  working,
  children,
}: {
  title: string;
  /** The name of the result, where the title says whose it is. */
  total?: string;
  working: Working;
  children?: ReactNode;
}) {
  const t = useTranslations('common.why');
  const say = useSay();
  return (
    <>
      <NoteHead ask={t('ask')} title={title} />
      <dl>
        {working.lines.map((line, index) => (
          <NoteLine
            key={index}
            label={say.phrase(line.label)}
            value={line.quantity && say.quantity(line.quantity)}
            remark={line.note && say.phrase(line.note)}
          />
        ))}
        <NoteTotal label={total} value={say.quantity(working.total, 'total')} />
      </dl>
      {children && <div className="mt-3 text-note text-muted">{children}</div>}
      <LawLinks ids={working.sources} />
    </>
  );
}
