// Citation as a row of labelled chips. Only non-null fields render.
// citation: { document, section, clause, page } | null
export default function CitationBlock({ citation }) {
  if (!citation) return null;
  const { document, section, clause, page } = citation;

  const chips = [
    document && { label: "Document", value: document },
    section && { label: "Section", value: section },
    clause && { label: "Clause", value: clause },
    page !== null && page !== undefined && { label: "Page", value: page },
  ].filter(Boolean);

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <span
          key={c.label}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-accent/15 bg-accent-soft px-2 py-1 text-xs"
        >
          <span className="font-medium text-accent/70">{c.label}</span>
          <span className="truncate font-semibold text-accent-deep">{c.value}</span>
        </span>
      ))}
    </div>
  );
}
