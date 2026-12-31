import { leaveRules, type LeaveKind } from '@/domain/leave/kinds';
import { cx } from '@/ui/cx';

/**
 * How leave looks everywhere in Rukn. The colour says which pot the days come from, and the shape says where
 * the request stands: a full mark is agreed, and an outline still waits. `null` is a colleague whose reason
 * is not our business.
 */
export function leaveLook(kind: LeaveKind | null, approved: boolean): string {
  const [full, outline] =
    kind === null
      ? ['border-ink/45 bg-ink/45', 'border-ink/45 bg-transparent']
      : leaveRules[kind].usesBalance
        ? ['border-balance bg-balance', 'border-balance bg-balance/12']
        : ['border-other bg-other', 'border-other bg-other/12'];
  return cx('border-2', approved ? full : outline);
}

export function KindMark({
  kind,
  approved = true,
  className,
}: {
  kind: LeaveKind | null;
  approved?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-block size-2.5 shrink-0 rounded-[3px] forced-colors:bg-[CanvasText]',
        leaveLook(kind, approved),
        className,
      )}
    />
  );
}
