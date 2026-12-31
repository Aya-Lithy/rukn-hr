import type { ReactNode } from 'react';
import { Mark } from './logo';

/** A page that has nothing to show except one thing to say, and a way on. */
export function Message({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <div className="flex min-h-[55dvh] max-w-xl flex-col items-start justify-center">
      <Mark className="mb-6 size-12" />
      <h1 className="voice text-title">{title}</h1>
      <p className="mt-2 mb-6 text-lead text-muted">{children}</p>
      {action}
    </div>
  );
}
