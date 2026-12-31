import 'server-only';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import type { IsoDate } from '@/domain/date';
import type { RuleChange } from '@/domain/law/rules';
import { sources, type SourceId } from '@/domain/law/sources';
import { getFormat } from '@/i18n/server';
import { Icon } from '@/ui/icon';
import { LawLink, NoteHead } from '@/ui/note';

const lawOf: Record<RuleChange['id'], SourceId> = {
  insuranceRate: 'insurance',
  insuranceCeiling: 'insurance',
  minimumWage: 'minimum-wage',
};

/** The old number and the new number of every rule that changes on one day. */
export async function ChangedRules({
  changes,
  className,
}: {
  changes: readonly RuleChange[];
  className?: string;
}) {
  const [t, format] = [await getTranslations('law'), await getFormat()];
  const show = (change: RuleChange, value: number) =>
    change.kind === 'rate' ? format.rate(value) : format.pounds(value);
  return (
    <dl className={className}>
      {changes.map((change) => (
        <div key={change.id} className="border-t border-line py-2 text-small">
          <dt>{t(`rules.${change.id}`)}</dt>
          <dd className="mt-0.5 flex items-baseline gap-2 tabular-nums">
            <s className="text-muted decoration-1">
              <span className="sr-only">{t('was')} </span>
              {show(change, change.before)}
            </s>
            <Icon name="arrow" className="size-4 self-center text-muted" />
            <span className="voice text-subtitle">
              <span className="sr-only">{t('becomes')} </span>
              {show(change, change.after)}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export async function RuleLaws({
  changes,
  inline = false,
}: {
  changes: readonly RuleChange[];
  inline?: boolean;
}) {
  const [t, format] = [await getTranslations(), await getFormat()];
  const laws = [...new Set(changes.map((change) => lawOf[change.id]))];
  return (
    <ul className={inline ? 'flex flex-wrap gap-x-6 gap-y-1.5' : 'grid justify-items-start gap-1.5'}>
      {laws.map((id) => {
        const source: { law: string; url: string } = sources[id];
        return (
          <li key={id}>
            <LawLink href={source.url} newTab={t('common.newTab')}>
              {format.text(t(`phrases.law.${source.law}` as 'phrases.law.insurance'))}
            </LawLink>
          </li>
        );
      })}
    </ul>
  );
}

/** The same, as a note for the margin. */
export async function RuleChanges({
  from,
  changes,
  children,
}: {
  from: IsoDate;
  changes: readonly RuleChange[];
  children?: ReactNode;
}) {
  const [t, format] = [await getTranslations('law'), await getFormat()];
  return (
    <div className="max-w-md margin:sticky margin:top-[calc(var(--strip-height)+2rem)]">
      <NoteHead ask={t('newRules')} title={t('from', { date: format.date(from) })} />
      <ChangedRules changes={changes} className="mb-3" />
      {children}
      <RuleLaws changes={changes} />
    </div>
  );
}
