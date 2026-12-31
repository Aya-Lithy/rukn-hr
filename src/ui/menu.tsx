'use client';

import { Menu as Base } from '@base-ui/react/menu';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cx } from './cx';
import { Icon, type IconName } from './icon';
import { popupStyle } from './overlay-style';

const itemStyle =
  'flex min-h-10 cursor-default items-center gap-3 rounded-control px-3 py-1.5 outline-none select-none data-highlighted:bg-ink/7 data-disabled:opacity-45';

export function Menu({
  trigger,
  children,
  align = 'end',
  side = 'bottom',
}: {
  trigger: ReactElement;
  children: ReactNode;
  align?: 'start' | 'end';
  side?: 'bottom' | 'top';
}) {
  return (
    <Base.Root>
      <Base.Trigger render={trigger} />
      <Base.Portal>
        <Base.Positioner align={align} side={side} sideOffset={6} collisionPadding={12} className="z-50">
          <Base.Popup className={cx(popupStyle, 'max-h-(--available-height) min-w-56 overflow-y-auto p-1.5')}>
            {children}
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}

export function MenuItem({
  icon,
  children,
  ...item
}: ComponentProps<typeof Base.Item> & { icon?: IconName }) {
  return (
    <Base.Item {...item} className={itemStyle}>
      {icon && <Icon name={icon} className="text-muted" />}
      {children}
    </Base.Item>
  );
}

export function MenuLink({ icon, href, children }: { icon?: IconName; href: string; children: ReactNode }) {
  return (
    <Base.LinkItem render={<Link href={href} />} closeOnClick className={itemStyle}>
      {icon && <Icon name={icon} className="text-muted" />}
      {children}
    </Base.LinkItem>
  );
}

export function MenuChoices<Value extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: Value;
  onChange: (value: Value) => void;
  options: readonly { value: Value; label: ReactNode; about?: ReactNode; icon?: IconName }[];
}) {
  return (
    <Base.RadioGroup value={value} onValueChange={(next: Value) => onChange(next)}>
      <Base.GroupLabel className="px-3 pt-2.5 pb-1 text-note font-medium text-muted">{label}</Base.GroupLabel>
      {options.map((option) => (
        <Base.RadioItem key={option.value} value={option.value} closeOnClick className={itemStyle}>
          {option.icon && <Icon name={option.icon} className="text-muted" />}
          <span className="flex-1">
            <span className="block leading-snug">{option.label}</span>
            {option.about && <span className="block text-small leading-snug text-muted">{option.about}</span>}
          </span>
          <Base.RadioItemIndicator>
            <Icon name="check" className="size-4.5" />
          </Base.RadioItemIndicator>
        </Base.RadioItem>
      ))}
    </Base.RadioGroup>
  );
}

export const MenuLine = () => <Base.Separator className="mx-1.5 my-1.5 h-px bg-line" />;
