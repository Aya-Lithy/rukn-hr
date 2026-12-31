'use client';

import { useTranslations } from 'next-intl';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cx } from './cx';
import { Icon } from './icon';
import { Sheet } from './sheet';
import { useMedia } from './use-media';

/*
 * The margin.
 *
 * Old books explained themselves in the margin: a line ran from a word in the text to a note beside it. Rukn
 * does the same with numbers. Press a number, and a line with one corner runs to its working.
 *
 * On a small screen there is no margin, so the note comes up in a sheet from the bottom.
 */

interface OpenNote {
  id: string;
  title: string;
  trigger: HTMLElement;
}

interface MarginValue {
  /** The number whose note is on the screen, also while a sheet is still sliding away. */
  shown: string | null;
  open: string | null;
  /** Where the note of the open number is drawn. */
  host: HTMLElement | null;
  noteId: string;
  toggle: (note: OpenNote) => void;
  /** Opens a note without taking the focus. Only where there is a margin: a sheet must never come up by itself. */
  showFirst: ((note: OpenNote) => void) | null;
  enterNote: () => void;
}

const MarginContext = createContext<MarginValue | null>(null);

/** How far the note starts above its number, so that the line always has its corner. */
const RISE = 46;
const WIRE = { gap: 4, gutter: 16, reach: 30 } as const;

interface Place {
  top: number;
  path: string;
}

function findPlace(
  frame: HTMLElement,
  text: HTMLElement,
  aside: HTMLElement,
  note: HTMLElement,
  trigger: HTMLElement,
): Place {
  const box = frame.getBoundingClientRect();
  const from = trigger.getBoundingClientRect();
  const side = aside.getBoundingClientRect();
  const rtl = getComputedStyle(frame).direction === 'rtl';

  const middle = from.top + from.height / 2 - box.top;
  // The note stays beside the text and inside the window, as far as its height allows.
  const lowest = Math.max(0, Math.min(text.offsetHeight, innerHeight - box.top - 16) - note.offsetHeight);
  const highest = Math.max(0, 16 - box.top);
  const top = Math.round(Math.max(Math.min(middle - RISE, lowest), highest));

  // All x positions are measured from the reading side, then turned around for Arabic.
  const x = (value: number): number => Math.round((rtl ? box.right - value : value - box.left) * 2) / 2;
  const draw = (value: number): number => (rtl ? box.width - value : value);
  const asideStart = x(rtl ? side.right : side.left);
  const gutter = draw(asideStart + WIRE.gutter);
  const end = draw(asideStart + WIRE.reach);
  const head = top + 11;

  // In a table the line follows the rule under the row, so it never crosses another number.
  const row = trigger.closest<HTMLElement>('[data-wire="under"]');
  if (row) {
    const start = draw(x(from.left + from.width / 2));
    const below = Math.round(row.getBoundingClientRect().bottom - box.top) - 0.5;
    return { top, path: `M${start} ${Math.round(from.bottom - box.top)}V${below}H${gutter}V${head}H${end}` };
  }
  const start = draw(x(rtl ? from.left : from.right) + WIRE.gap);
  return { top, path: `M${start} ${Math.round(middle)}H${gutter}V${head}H${end}` };
}

export function MarginFrame({ margin, children }: { margin?: ReactNode; children: ReactNode }) {
  const wide = useMedia('(width >= 75rem)');
  const noteId = useId();
  const [note, setNote] = useState<OpenNote | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const aside = useRef<HTMLElement>(null);

  const close = useCallback(() => {
    if (wide) setNote(null);
    else setLeaving(true);
  }, [wide]);

  const toggle = useCallback(
    (next: OpenNote) => {
      if (note?.id === next.id && !leaving) return close();
      next.trigger.focus({ preventScroll: true });
      setLeaving(false);
      setNote(next);
    },
    [note, leaving, close],
  );

  // Next.js keeps the pages someone has visited. A page that comes back should not have an old note open.
  useLayoutEffect(() => () => setNote(null), []);

  useLayoutEffect(() => {
    if (!wide || !note || !host) return;
    const measure = () => {
      if (!frame.current || !text.current || !aside.current || !note.trigger.isConnected)
        return setNote(null);
      setPlace(findPlace(frame.current, text.current, aside.current, host, note.trigger));
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [text.current, host, note.trigger]) if (element) observer.observe(element);
    return () => observer.disconnect();
  }, [wide, note, host]);

  const value = useMemo<MarginValue>(
    () => ({
      shown: note?.id ?? null,
      open: leaving ? null : (note?.id ?? null),
      host,
      noteId,
      toggle,
      showFirst: wide ? setNote : null,
      enterNote: () => host?.focus({ preventScroll: true }),
    }),
    [note, leaving, host, noteId, toggle, wide],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // React also sends events here from dialogs that belong to the page but stand outside of it.
    if (!note || !wide || !frame.current?.contains(event.target as Node)) return;
    const isAtStart =
      event.target === host ||
      event.target === host?.querySelector('a[href], button, input, select, [tabindex="0"]');
    const backwards = event.key === 'Tab' && event.shiftKey && isAtStart;
    if (event.key !== 'Escape' && !backwards) return;
    event.preventDefault();
    note.trigger.focus();
    if (event.key === 'Escape') close();
  };

  return (
    <MarginContext value={value}>
      <div
        ref={frame}
        data-margin-frame
        onKeyDown={onKeyDown}
        className="relative margin:grid margin:grid-cols-[minmax(0,1fr)_var(--margin-width)] print:block"
      >
        <div ref={text} className="min-w-0">
          {children}
        </div>
        <aside
          ref={aside}
          className={cx('margin:ps-10 print:hidden', margin ? 'mt-10 margin:mt-0' : 'max-margin:hidden')}
        >
          {margin && <div className={cx(wide && note && 'hidden')}>{margin}</div>}
          <div aria-live="polite">
            {wide && note && (
              <Note
                key={note.id}
                id={noteId}
                title={note.title}
                hostRef={setHost}
                top={place?.top ?? 0}
                onClose={close}
              />
            )}
          </div>
        </aside>
        {wide && note && place && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 size-full overflow-visible text-why print:hidden"
          >
            <path
              key={note.id}
              d={place.path}
              pathLength={1}
              strokeDasharray={1}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              className="animate-draw"
            />
          </svg>
        )}
      </div>
      <Sheet
        open={!wide && note !== null && !leaving}
        onOpenChange={(open) => open || close()}
        onClosed={() => leaving && setNote(null)}
        title={note?.title ?? ''}
        hideTitle
      >
        {!wide && <div id={noteId} ref={setHost} className="-mt-9 pb-2" />}
      </Sheet>
    </MarginContext>
  );
}

function Note({
  id,
  title,
  hostRef,
  top,
  onClose,
}: {
  id: string;
  title: string;
  hostRef: (element: HTMLElement | null) => void;
  top: number;
  onClose: () => void;
}) {
  const t = useTranslations('common');
  return (
    <div style={{ marginBlockStart: top }} className="relative animate-arrive">
      <div
        id={id}
        ref={hostRef}
        role="group"
        aria-label={t('why.region', { title })}
        tabIndex={-1}
        className="rounded-tag"
      />
      <button
        type="button"
        onClick={onClose}
        aria-label={t('close')}
        className="absolute end-0 -top-1.5 grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-ink/7 hover:text-ink"
      >
        <Icon name="cross" className="size-4.5" />
      </button>
    </div>
  );
}

/**
 * A number that can explain itself.
 *
 * With a note open, the up and down arrows walk to the next number, and Tab goes into the note.
 */
export function Why({
  title,
  note,
  children,
  className,
  opensItself = false,
}: {
  /** What the number is, for example "Social insurance". */
  title: string;
  /** Drawn only while it is open. */
  note: ReactNode;
  children: ReactNode;
  className?: string;
  /** Shows its note when the page opens, so a newcomer sees what a number can do. At most one on a page. */
  opensItself?: boolean;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const t = useTranslations('common.why');
  const margin = use(MarginContext);
  if (!margin) throw new Error('A <Why> needs a <MarginFrame> around it.');
  const isOpen = margin.open === id;

  const { showFirst } = margin;
  useEffect(() => {
    if (opensItself && trigger.current) showFirst?.({ id, title, trigger: trigger.current });
  }, [opensItself, showFirst, id, title]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!isOpen) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step) {
      const frame = event.currentTarget.closest('[data-margin-frame]');
      const all = [...(frame?.querySelectorAll<HTMLElement>('[data-why]') ?? [])].filter(
        (element) => element.offsetParent !== null,
      );
      const next = all[all.indexOf(event.currentTarget) + step];
      if (next) {
        event.preventDefault();
        next.click();
        next.scrollIntoView({ block: 'nearest' });
      }
    } else if (event.key === 'Tab' && !event.shiftKey && margin.host) {
      event.preventDefault();
      margin.enterNote();
    }
  };

  return (
    <>
      <button
        type="button"
        ref={trigger}
        data-why
        aria-expanded={isOpen}
        aria-controls={isOpen ? margin.noteId : undefined}
        onClick={(event) => margin.toggle({ id, title, trigger: event.currentTarget })}
        onKeyDown={onKeyDown}
        className={cx('why', className)}
      >
        {children}
        <span className="sr-only"> {t('ask')}</span>
      </button>
      {margin.shown === id && margin.host && createPortal(note, margin.host)}
    </>
  );
}
