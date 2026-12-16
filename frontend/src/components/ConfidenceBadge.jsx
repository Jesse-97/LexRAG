const STYLES = {
  high: { label: "High confidence", dot: "bg-emerald-500", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  medium: { label: "Medium confidence", dot: "bg-amber-500", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  low: { label: "Low confidence", dot: "bg-rose-500", cls: "bg-rose-50 text-rose-800 ring-rose-200" },
};

export default function ConfidenceBadge({ confidence }) {
  const s = STYLES[confidence] ?? STYLES.low;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
