import type { ReactNode } from 'react';
import { cx } from './cx';
import { Icon } from './icon';

/** The first two lines of every note. The square is the end of the line that led here. */
export function NoteHead({ ask, title }: { ask: string; title: ReactNode }) {
  return (
    <div className="mb-2 pe-9">
      <p className="flex items-center gap-2 text-note font-semibold text-why">
        <span aria-hidden="true" className="size-1.5 bg-spark" />
        {ask}
      </p>
      <h3 className="voice text-heading">{title}</h3>
    </div>
  );
}

/** One line of an accountant's column: what it is, how much, and a remark under it. */
export function NoteLine({
  label,
  value,
  remark,
}: {
  label: ReactNode;
  value?: ReactNode;
  remark?: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-t border-line py-2 text-small">
      <dt className={cx(!value && 'col-span-2 text-muted')}>{label}</dt>
      {value && (
        <dd className="text-end font-medium figures">
          <bdi>{value}</bdi>
        </dd>
      )}
      {remark && <dd className="col-span-2 mt-0.5 text-note text-muted">{remark}</dd>}
    </div>
  );
}

export function NoteTotal({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-2 text-small font-semibold closing-line">
      <dt>{label}</dt>
      <dd className="text-end figures">
        <bdi>{value}</bdi>
      </dd>
    </div>
  );
}

/** Where the rule is written. The scales are the only sign of the law, and they always look like this. */
export function LawLink({ href, newTab, children }: { href: string; newTab: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="group inline-flex items-start gap-1.5 text-note font-medium text-why hover:underline hover:underline-offset-4"
    >
      <Icon name="law" className="mt-px size-4" />
      <span>
        {children}
        <span className="sr-only"> ({newTab})</span>
      </span>
    </a>
  );
}
