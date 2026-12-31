import { Link } from '@/i18n/navigation';

/** Views of one page. They are links, so each view has an address, and "back" works. */
export function ViewLinks({
  label,
  current,
  views,
}: {
  label: string;
  current: string;
  views: readonly { name: string; label: string; href: string }[];
}) {
  return (
    <nav aria-label={label} className="mb-5 overflow-x-auto border-b border-line print:hidden">
      <ul className="flex gap-6">
        {views.map((view) => (
          <li key={view.name}>
            <Link
              href={view.href}
              scroll={false}
              aria-current={view.name === current ? 'page' : undefined}
              className="-mb-px flex min-h-11 items-center border-b-2 border-transparent font-medium whitespace-nowrap text-muted transition-colors hover:text-ink aria-[current]:border-ink aria-[current]:text-ink"
            >
              {view.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
