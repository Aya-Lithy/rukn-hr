'use client';

import { Drawer } from '@base-ui/react/drawer';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { cx } from './cx';
import { Icon } from './icon';

/** Comes up from the bottom of a small screen, where the thumb is. A swipe puts it away. */
export function Sheet({
  open,
  onOpenChange,
  title,
  hideTitle = false,
  onClosed,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  hideTitle?: boolean;
  /** Runs when the sheet is really gone, after it has slid away. */
  onClosed?: () => void;
  children: ReactNode;
}) {
  const t = useTranslations('common');
  return (
    <Drawer.Root
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(isOpen) => isOpen || onClosed?.()}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="fixed inset-0 z-40 bg-[#04100e] opacity-[calc(0.45*(1-var(--drawer-swipe-progress)))] transition-opacity duration-300 ease-settle data-ending-style:opacity-0 data-starting-style:opacity-0 data-swiping:duration-0 print:hidden" />
        <Drawer.Viewport className="fixed inset-0 z-50 flex items-end justify-center print:hidden">
          <Drawer.Popup
            className={cx(
              'max-h-[85dvh] w-full max-w-xl overflow-y-auto overscroll-contain rounded-t-card border border-b-0 border-line bg-raised text-ink shadow-float outline-none',
              'transform-[translateY(var(--drawer-swipe-movement-y))] transition-transform duration-300 ease-settle data-swiping:duration-0 data-swiping:select-none',
              'data-ending-style:transform-[translateY(100%)] data-starting-style:transform-[translateY(100%)]',
              'pb-[max(1.5rem,env(safe-area-inset-bottom))]',
            )}
          >
            <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-control/50" />
            <Drawer.Content className="px-5 pt-2">
              <div className="flex items-start justify-between gap-4">
                <Drawer.Title
                  className={hideTitle ? 'sr-only' : 'mb-2 pt-1.5 voice text-[1.375rem] leading-(--lh-title)'}
                >
                  {title}
                </Drawer.Title>
                <Drawer.Close
                  aria-label={t('close')}
                  className="ms-auto -me-2 grid size-11 shrink-0 place-items-center rounded-control text-muted hover:text-ink"
                >
                  <Icon name="cross" />
                </Drawer.Close>
              </div>
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
