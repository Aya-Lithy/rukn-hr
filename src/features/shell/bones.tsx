import { Card } from '@/ui/card';
import { Bone, BoneRows } from '@/ui/skeleton';

/** The shape of a page with a title and a list, while its data is on the way. */
export function ListBones({ rows = 8 }: { rows?: number }) {
  return (
    <div className="margin:me-(--margin-width)">
      <Bone className="mb-3 h-9 w-80 max-w-full" />
      <Bone className="mb-7 h-4 w-96 max-w-full" />
      <Card>
        <BoneRows rows={rows} />
      </Card>
    </div>
  );
}
