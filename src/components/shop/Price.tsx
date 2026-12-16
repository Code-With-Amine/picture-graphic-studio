import { formatMAD } from "@/lib/money";

/** A price with an optional struck-through original ("was") price. */
export function Price({
  cents,
  compareAtCents,
  from = false,
  size = "md",
  className = "",
}: {
  cents: number;
  compareAtCents?: number | null;
  from?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const text = size === "lg" ? "text-2xl" : size === "sm" ? "text-sm" : "text-[15px]";
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${className}`}>
      {from && <span className="text-xs font-medium text-ink-muted">From</span>}
      <span className={`font-display font-bold tabular-nums ${text}`}>{formatMAD(cents)}</span>
      {compareAtCents != null && compareAtCents > cents && (
        <>
          <s className="text-xs tabular-nums text-ink-muted" aria-hidden="true">
            {formatMAD(compareAtCents)}
          </s>
          <span className="sr-only">, was {formatMAD(compareAtCents)}</span>
        </>
      )}
    </p>
  );
}
