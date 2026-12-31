import { cx } from './cx';

/** The place that something is about to fill. It has the size of the real thing, so nothing moves later. */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx('block animate-breathe rounded-tag bg-ink/8', className)} />;
}

export function BoneRows({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cx('divide-y divide-line', className)}>
      {Array.from({ length: rows }, (_, row) => (
        <div key={row} className="flex items-center justify-between gap-6 px-5 py-4 sm:px-6">
          <Bone className={cx('h-4', ['w-44', 'w-32', 'w-52', 'w-36'][row % 4])} />
          <Bone className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}
