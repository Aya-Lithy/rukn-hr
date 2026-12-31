import type { Role } from '@/domain/access/can';
import type { IconName } from '@/ui/icon';

export type NavName =
  'home' | 'people' | 'timeOff' | 'payroll' | 'payslips' | 'deadlines' | 'history' | 'settings';

export interface NavItem {
  name: NavName;
  href: string;
  icon: IconName;
}

const items: Record<NavName, NavItem> = {
  home: { name: 'home', href: '/home', icon: 'home' },
  people: { name: 'people', href: '/people', icon: 'people' },
  timeOff: { name: 'timeOff', href: '/time-off', icon: 'timeOff' },
  payroll: { name: 'payroll', href: '/payroll', icon: 'payroll' },
  payslips: { name: 'payslips', href: '/payslips', icon: 'payslip' },
  deadlines: { name: 'deadlines', href: '/deadlines', icon: 'deadlines' },
  history: { name: 'history', href: '/history', icon: 'history' },
  settings: { name: 'settings', href: '/settings', icon: 'settings' },
};

const order: Record<Role, NavName[]> = {
  admin: ['home', 'people', 'timeOff', 'payroll', 'deadlines', 'history', 'settings'],
  manager: ['home', 'people', 'timeOff', 'payslips'],
  employee: ['home', 'timeOff', 'payslips', 'people'],
};

/** What each role can open. The pages check access again: a hidden link is not a lock. */
export const navOf = (role: Role): NavItem[] => order[role].map((name) => items[name]);

/** A phone has room for five tabs. When there are more pages, the last tab opens the rest. */
export function tabsOf(role: Role): { tabs: NavItem[]; rest: NavItem[] } {
  const all = navOf(role);
  return all.length <= 5 ? { tabs: all, rest: [] } : { tabs: all.slice(0, 4), rest: all.slice(4) };
}

export const isCurrent = (pathname: string, href: string): boolean =>
  pathname === href || pathname.startsWith(`${href}/`);
