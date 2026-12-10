import { ITEM_STATUS } from "@/lib/run-labels";
import { RUN_ITEM_STATUSES, type RunItemStatus } from "@/server/db/schema";

/** One badge per status that occurs, e.g. "3 gelukt" "1 mislukt". */
export function StatusCounts({ counts }: { counts: Record<RunItemStatus, number> }) {
  const shown = RUN_ITEM_STATUSES.filter((status) => counts[status] > 0);
  if (shown.length === 0) return <span className="text-zinc-400">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((status) => (
        <span
          key={status}
          className={`rounded px-1.5 py-0.5 text-xs whitespace-nowrap ${ITEM_STATUS[status].className}`}
        >
          {counts[status]} {ITEM_STATUS[status].label}
        </span>
      ))}
    </span>
  );
}
