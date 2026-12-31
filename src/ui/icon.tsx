import type { ReactNode } from 'react';
import { cx } from './cx';

/*
 * Drawn for Rukn on a 20 by 20 grid. Lines end square and dots are square, like the square Kufic of the logo.
 */
const icons = {
  home: <path d="M2.5 9.5 10 3l7.5 6.5M4.75 8v8.75h10.5V8M8.25 16.5v-4.75h3.5v4.75" />,
  people: (
    <path d="M10.25 6.25a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0ZM2.25 16.75V14.5l2-2h6.5l2 2v2.25M13 3.75a2.75 2.75 0 0 1 0 5M14.75 12.5h1.25l2 2v2.25" />
  ),
  timeOff: <path d="M2.75 10a7.25 7.25 0 0 1 14.5 0ZM10 10v5.25a1.6 1.6 0 0 0 3.25 0M10 2.75V2" />,
  payroll: (
    <path d="M2.25 5h15.5v10H2.25zM12.25 10a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0ZM5 8v-.01M15 12v-.01" />
  ),
  payslip: <path d="M4.75 2.5h10.5v15L12.6 16 10 17.5 7.4 16l-2.65 1.5zM8 6.75h4M8 10.25h4" />,
  deadlines: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM10 5.75v4.5l3 1.75" />,
  history: <path d="M3.75 3h12.5v14H3.75zM7 3v14M10 7h3.25M10 10.25h3.25" />,
  settings: <path d="M2.75 6h7.5M14.25 6h3M12.25 3.75v4.5M2.75 14h3M9.75 14h7.5M7.75 11.75v4.5" />,
  search: <path d="M14 8.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0ZM12.6 12.6l4.4 4.4" />,
  plus: <path d="M10 4v12M4 10h12" />,
  minus: <path d="M4 10h12" />,
  check: <path d="m3.75 10.5 4 4 8.5-9" />,
  cross: <path d="m5 5 10 10M15 5 5 15" />,
  down: <path d="m5 7.5 5 5 5-5" />,
  next: <path d="m7.5 5 5 5-5 5" />,
  back: <path d="m12.5 5-5 5 5 5" />,
  arrow: <path d="M3.5 10h12M11 5.25 15.75 10 11 14.75" />,
  dots: <path d="M4.5 10v-.01M10 10v-.01M15.5 10v-.01" strokeWidth="2.6" />,
  print: <path d="M6 7V2.75h8V7M6 14H3V7.25h14V14h-3M6 11.5h8v5.75H6z" />,
  download: <path d="M10 2.75v9.5M5.75 8.25 10 12.5l4.25-4.25M3.5 16.75h13" />,
  copy: <path d="M7 7h9.75v9.75H7zM13 7V3.25H3.25V13H7" />,
  undo: <path d="M4 7.5h8.5a4 4 0 0 1 0 8H8M7.5 4 4 7.5 7.5 11" />,
  warning: <path d="M10 3.25 17.5 16.5h-15zM10 8v4M10 14.25v-.01" />,
  info: <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM10 9.5v4M10 6.75v-.01" />,
  globe: (
    <path d="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM3.25 10h13.5M10 3c4.5 4 4.5 10 0 14-4.5-4-4.5-10 0-14Z" />
  ),
  sun: (
    <path d="M13 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM10 2.75v1.5M10 15.75v1.5M2.75 10h1.5M15.75 10h1.5M4.9 4.9l1 1M14.1 14.1l1 1M15.1 4.9l-1 1M5.9 14.1l-1 1" />
  ),
  moon: <path d="M16.5 11.75A7 7 0 1 1 8.25 3.5a5.5 5.5 0 0 0 8.25 8.25Z" />,
  monitor: <path d="M2.75 4h14.5v9.25H2.75zM7 16.75h6M10 13.25v3.5" />,
  signOut: <path d="M11.75 6V3h-8.5v14h8.5v-3M8.25 10h9M14 6.75 17.25 10 14 13.25" />,
  calendar: <path d="M3.25 4.75h13.5v12H3.25zM3.25 8.5h13.5M7 2.75V6M13 2.75V6" />,
  link: (
    <path d="m8.25 11.75 3.5-3.5M9 5.75l1.5-1.5a3.7 3.7 0 0 1 5.25 5.25l-1.5 1.5M11 14.25l-1.5 1.5a3.7 3.7 0 0 1-5.25-5.25L5.75 9" />
  ),
  company: <path d="M3.75 17V3h8.5v14M12.25 8h4v9M2.25 17h15.5M6.75 6.5h2.5M6.75 9.75h2.5M6.75 13h2.5" />,
  person: <path d="M13 6.25a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM3.75 17v-2.5l2-2h8.5l2 2V17" />,
  chat: <path d="M3 3.75h14v10H9L5.25 17v-3.25H3z" />,
  law: <path d="M10 3v14M6.5 17h7M4 5.75h12M4 5.75l-2 5.5h4zM16 5.75l-2 5.5h4z" />,
  file: <path d="M4.75 2.75h6.5l4 4v10.5H4.75zM11 2.75V7h4.25" />,
  external: <path d="M8 4.5H3.75v11.75H15.5V12M11.5 3.5h5V8.5M16 4l-6.75 6.75" />,
  eye: (
    <path d="M2 10c2-3.5 4.7-5.25 8-5.25S16 6.5 18 10c-2 3.5-4.7 5.25-8 5.25S4 13.5 2 10ZM12.25 10a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof icons;

/** These point somewhere, so they turn around when the page reads from right to left. */
const directional: ReadonlySet<IconName> = new Set([
  'next',
  'back',
  'arrow',
  'undo',
  'signOut',
  'external',
  'chat',
]);

/** A picture beside a word. It says nothing on its own, so screen readers skip it. */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      className={cx('size-5 shrink-0', directional.has(name) && 'turns', className)}
    >
      {icons[name]}
    </svg>
  );
}
