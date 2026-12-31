'use client';

import { Toast as Base } from '@base-ui/react/toast';
import { useTranslations } from 'next-intl';
import { cx } from './cx';
import { Icon } from './icon';

const manager = Base.createToastManager();

interface Undoable {
  label: string;
  run: () => void;
}

/** Tells people what just happened. It stays for ten seconds, and waits while someone points at it. */
export const toast = {
  done: (message: string, undo?: Undoable) => {
    const id = manager.add({
      title: message,
      timeout: 10_000,
      type: 'done',
      actionProps: undo && {
        children: undo.label,
        // The message goes with the first press, so the same change is never taken back twice.
        onClick: () => {
          manager.close(id);
          undo.run();
        },
      },
    });
  },
  failed: (message: string) =>
    manager.add({ title: message, timeout: 12_000, type: 'failed', priority: 'high' }),
};

/** The place where messages appear. Once in the app. F6 moves the focus into it. */
export function Toasts() {
  const t = useTranslations('common');
  return (
    <Base.Provider toastManager={manager} limit={3}>
      <Base.Portal>
        <Base.Viewport
          aria-label={t('notifications')}
          className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto w-auto max-w-md outline-none rail:bottom-6 print:hidden"
        >
          <List />
        </Base.Viewport>
      </Base.Portal>
    </Base.Provider>
  );
}

function List() {
  const t = useTranslations('common');
  const { toasts } = Base.useToastManager();
  return toasts.map((item) => (
    <Base.Root
      key={item.id}
      toast={item}
      swipeDirection={['down', 'left', 'right']}
      className={cx(
        '[--gap:0.625rem] [--scale:calc(max(0,1-(var(--toast-index)*0.06)))]',
        'absolute inset-x-0 bottom-0 z-[calc(100-var(--toast-index))] origin-bottom rounded-card bg-ink text-canvas shadow-float select-none forced-colors:border',
        'transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-swipe-movement-y)-(var(--toast-index)*0.625rem)))_scale(var(--scale))]',
        'transition-[transform,opacity] duration-250 ease-settle data-ending-style:opacity-0 data-limited:opacity-0 data-swiping:duration-0',
        'data-expanded:transform-[translateX(var(--toast-swipe-movement-x))_translateY(calc(var(--toast-offset-y)*-1-(var(--toast-index)*var(--gap))+var(--toast-swipe-movement-y)))] data-starting-style:transform-[translateY(120%)]',
        "after:absolute after:inset-x-0 after:top-full after:h-[calc(var(--gap)+1px)] after:content-['']",
      )}
    >
      <Base.Content className="flex items-center gap-3 py-2 ps-4 pe-2 transition-opacity data-behind:opacity-0 data-expanded:opacity-100">
        <Icon
          name={item.type === 'failed' ? 'warning' : 'check'}
          className={item.type === 'failed' ? 'text-wait' : 'text-spark'}
        />
        <Base.Title className="min-w-0 flex-1 py-1.5 leading-snug font-medium" />
        <Base.Action className="min-h-9 shrink-0 rounded-control px-3 font-semibold underline underline-offset-4 hover:bg-canvas/15 focus-visible:outline-canvas" />
        <Base.Close
          aria-label={t('close')}
          className="grid size-9 shrink-0 place-items-center rounded-control opacity-75 hover:bg-canvas/15 hover:opacity-100 focus-visible:outline-canvas"
        >
          <Icon name="cross" className="size-4.5" />
        </Base.Close>
      </Base.Content>
    </Base.Root>
  ));
}
