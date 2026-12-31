import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { Icon } from './icon';
import { MarginFrame } from './margin';

/** A page of the app: the text, and the margin beside it. */
export function Page({ children, margin }: { children: ReactNode; margin?: ReactNode }) {
  return <MarginFrame margin={margin}>{children}</MarginFrame>;
}

/**
 * The top of a page. The title is not a label but an answer: it says how things stand, and the page below
 * only has to give the details.
 */
export function PageHead({
  title,
  above,
  back,
  children,
  actions,
}: {
  title: ReactNode;
  /** A short line over the title, such as "December 2026 payslip". */
  above?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 print:mb-4">
      <div className="max-w-3xl min-w-0 flex-1 basis-80">
        {back && (
          <Link
            href={back.href}
            className="-ms-1 mb-1.5 inline-flex min-h-8 items-center gap-1 rounded-tag pe-2 text-small font-medium text-muted hover:text-ink print:hidden"
          >
            <Icon name="back" className="size-4.5" />
            {back.label}
          </Link>
        )}
        {above && <p className="text-small text-muted">{above}</p>}
        <h1 className="voice text-[1.625rem] leading-(--lh-title) sm:text-title">{title}</h1>
        {children && <div className="mt-1 text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
    </header>
  );
}
