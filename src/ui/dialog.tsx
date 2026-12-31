'use client';

import { Dialog as Base } from '@base-ui/react/dialog';
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { cx } from './cx';
import { Icon } from './icon';
import { backdropStyle } from './overlay-style';

/**
 * Stops everything for one question. Used where a mistake is hard to take back, and for short forms.
 *
 * The children leave the page together with the dialog. A form in here keeps its state in a component of its
 * own, so it starts fresh every time it opens.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const t = useTranslations('common');
  return (
    <Base.Root open={open} onOpenChange={(next) => next || onClose()}>
      <Base.Portal>
        <Base.Backdrop className={cx(backdropStyle, 'z-40')} />
        <Base.Viewport className="fixed inset-0 z-50 grid place-items-end overflow-y-auto overscroll-contain sm:place-items-center sm:p-6">
          <Base.Popup
            className={cx(
              'w-full rounded-t-card border border-line bg-raised p-5 text-ink shadow-float outline-none sm:rounded-card sm:p-7',
              'transition-[opacity,translate] duration-200 ease-settle data-ending-style:translate-y-4 data-ending-style:opacity-0 data-starting-style:translate-y-4 data-starting-style:opacity-0',
              wide ? 'sm:max-w-2xl' : 'sm:max-w-md',
            )}
          >
            <div className="mb-3 flex items-start justify-between gap-4">
              <Base.Title className="voice text-[1.375rem] leading-(--lh-title)">{title}</Base.Title>
              <Base.Close
                aria-label={t('close')}
                className="-me-2 -mt-1 grid size-10 shrink-0 place-items-center rounded-control text-muted transition-colors hover:bg-ink/7 hover:text-ink"
              >
                <Icon name="cross" />
              </Base.Close>
            </div>
            {children}
          </Base.Popup>
        </Base.Viewport>
      </Base.Portal>
    </Base.Root>
  );
}

/** For one dialog about many things, such as the rows of a list. The subject stays until the dialog has faded out. */
export function useSubject<Subject>() {
  const [state, setState] = useState<{ subject: Subject | null; isOpen: boolean }>({
    subject: null,
    isOpen: false,
  });
  return {
    ...state,
    open: (subject: Subject) => setState({ subject, isOpen: true }),
    close: () => setState((now) => ({ ...now, isOpen: false })),
  };
}

export const DialogText = Base.Description;

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}
