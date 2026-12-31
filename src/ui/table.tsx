import type { ComponentProps, ReactNode } from 'react';
import { cx } from './cx';

/** One look for every table in Rukn. The first and the last column line up with the edges of the card. */
export function Table({ className, ...rest }: ComponentProps<'table'>) {
  return (
    <table
      {...rest}
      className={cx(
        'w-full border-collapse [&_td]:px-2 [&_th]:px-2',
        '[&_tr>:first-child]:ps-5 sm:[&_tr>:first-child]:ps-6 [&_tr>:last-child]:pe-5 sm:[&_tr>:last-child]:pe-6',
        className,
      )}
    />
  );
}

export function Heads({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr className="border-b border-line">{children}</tr>
    </thead>
  );
}

/** The name of a column. Numbers stand at the end, so their digits line up. */
export function Head({ end = false, className, ...rest }: ComponentProps<'th'> & { end?: boolean }) {
  return (
    <th
      scope="col"
      {...rest}
      className={cx(
        'py-2.5 text-note font-medium text-muted',
        end ? 'text-end whitespace-nowrap' : 'text-start',
        className,
      )}
    />
  );
}

export function NumberCell({ className, ...rest }: ComponentProps<'td'>) {
  return <td {...rest} className={cx('py-2.5 text-end figures', className)} />;
}

/** A total closes its own column, the way it is done on paper. */
export function TotalCell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <td className={cx('py-3 text-end font-semibold figures', className)}>
      <span className="inline-block py-1.5 closing-line">{children}</span>
    </td>
  );
}

/** The first lines of all cells stand on one line, whatever their size. */
export const rowStyle = 'group align-baseline transition-colors hover:bg-canvas/60';
