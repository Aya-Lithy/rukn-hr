import type { ComponentProps, ReactNode } from 'react';
import { cx } from './cx';
import { Mark } from './logo';

/** A sheet of paper. */
export function Card({ className, ...rest }: ComponentProps<'section'>) {
  return (
    <section
      {...rest}
      className={cx('rounded-card border border-line bg-surface shadow-sheet print:shadow-none', className)}
    />
  );
}

export function CardHead({ title, id, children }: { title: ReactNode; id?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-2 sm:px-6">
      <h2 id={id} className="heading">
        {title}
      </h2>
      {children}
    </div>
  );
}

/** The heading of a part that is not on a card of its own. */
export function PartTitle({ id, children, aside }: { id?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
      <h2 id={id} className="heading">
        {children}
      </h2>
      {aside}
    </div>
  );
}

/** What stands in a list before there is anything to list. */
export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-1 px-5 py-8 sm:px-6">
      <Mark className="mb-3" />
      <p className="heading">{title}</p>
      {children && <p className="max-w-prose text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
