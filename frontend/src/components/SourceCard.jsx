import { useState } from "react";
import { motion } from "framer-motion";

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

function Movement({ from, to }) {
  if (from === to) return <span className="text-ink-faint">no change</span>;
  const up = to < from;
  return (
    <span className={up ? "text-emerald-700" : "text-rose-700"}>
      {up ? "▲" : "▼"} {Math.abs(from - to)} from #{from}
    </span>
  );
}

// One retrieved chunk. `mode` decides which score leads:
//   "reranked" -> cross-encoder score, with movement from the FAISS rank
//   "dense"    -> cosine similarity, with the rank it got after reranking
export default function SourceCard({ chunk, rank, mode, rerankRank, used, index }) {
  const [open, setOpen] = useState(false);
  const long = chunk.text.length > 320;

  const location = [
    chunk.section && `§ ${chunk.section}`,
    chunk.clause && `Clause ${chunk.clause}`,
    chunk.subclause && `Sub ${chunk.subclause}`,
    chunk.page != null && `p. ${chunk.page}`,
  ].filter(Boolean);

  const primary =
    mode === "reranked"
      ? { label: "Rerank", value: chunk.relevance_score.toFixed(2), bar: sigmoid(chunk.relevance_score) }
      : { label: "Cosine", value: chunk.dense_score.toFixed(3), bar: Math.max(0, chunk.dense_score) };

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: index * 0.03 }}
      className={`card p-4 sm:p-5 ${used ? "ring-1 ring-accent/25" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md font-mono text-xs font-semibold ${
              used ? "bg-accent text-white" : "bg-paper text-ink-soft ring-1 ring-line"
            }`}
          >
            {rank}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-ink" title={chunk.filename}>
              {chunk.filename}
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
              {location.length ? location.join(" · ") : "No section detected"}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <p className="font-mono text-sm font-semibold tabular-nums text-ink">{primary.value}</p>
          <p className="text-[10px] uppercase tracking-wider text-ink-muted">{primary.label}</p>
        </div>
      </div>

      <div className="mt-3 h-1 overflow-hidden rounded-full bg-paper">
        <motion.div
          className={`h-full rounded-full ${used ? "bg-accent" : "bg-ink-faint"}`}
          initial={{ width: 0 }}
          animate={{ width: `${Math.round(primary.bar * 100)}%` }}
          transition={{ duration: 0.5, ease: "easeOut" }}
        />
      </div>

      <p
        className={`mt-3 whitespace-pre-line font-serif text-[15px] leading-relaxed text-ink-soft ${
          !open && long ? "line-clamp-4" : ""
        }`}
      >
        {chunk.text}
      </p>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-mono text-ink-muted">
          {mode === "reranked" ? (
            <Movement from={chunk.dense_rank} to={rank} />
          ) : (
            <>after rerank: #{rerankRank}</>
          )}
          {used && <span className="ml-2 rounded bg-accent-soft px-1.5 py-0.5 font-sans font-medium text-accent-deep">sent to model</span>}
        </span>
        {long && (
          <button onClick={() => setOpen((o) => !o)} className="font-medium text-ink-soft hover:text-ink">
            {open ? "Show less" : "Show full clause"}
          </button>
        )}
      </div>
    </motion.article>
  );
}
