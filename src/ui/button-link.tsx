import type { ComponentProps, ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { buttonStyle, type Look, type Size } from './button-style';
import { Icon, type IconName } from './icon';

type Props = ComponentProps<typeof Link> & { look?: Look; size?: Size; icon?: IconName; children: ReactNode };

/** Goes somewhere, and looks like a button because it is the main thing to do here. */
export function ButtonLink({ look, size, icon, className, children, ...rest }: Props) {
  return (
    <Link {...rest} className={buttonStyle(look, size, className)}>
      {icon && <Icon name={icon} className={size === 'small' ? 'size-4.5' : undefined} />}
      <span>{children}</span>
    </Link>
  );
}
