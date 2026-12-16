import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import CitationBlock from "./CitationBlock";
import ConfidenceBadge from "./ConfidenceBadge";

function Timing({ timings }) {
  const parts = [
    ["Retrieve", timings.retrieve],
    ["Rerank", timings.rerank],
    ["Answer", timings.synthesis],
  ].filter(([, v]) => v != null);
  if (!parts.length) return null;
  const fmt = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-ink-muted">
      {parts.map(([k, v]) => (
        <span key={k}>
          {k} <span className="text-ink-soft">{fmt(v)}</span>
        </span>
      ))}
    </div>
  );
}

export default function AnswerCard({ response, timings }) {
  const [showReasoning, setShowReasoning] = useState(false);
  const insufficient = !response.citation && response.confidence === "low";

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: "easeOut" }}
      className="card overflow-hidden"
    >
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3 sm:px-6">
        <span className="eyebrow">Answer</span>
        <ConfidenceBadge confidence={response.confidence} />
      </div>

      <div className="px-5 py-5 sm:px-6 sm:py-6">
        <p
          className={`font-serif leading-relaxed ${
            insufficient ? "text-lg text-ink-soft" : "text-xl text-ink sm:text-[22px]"
          }`}
        >
          {response.answer}
        </p>

        {response.citation && (
          <div className="mt-5">
            <p className="eyebrow mb-2">Cited from</p>
            <CitationBlock citation={response.citation} />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-line bg-paper/60 px-5 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        {response.reasoning ? (
          <button
            onClick={() => setShowReasoning((s) => !s)}
            className="flex items-center gap-1.5 text-xs font-medium text-ink-soft hover:text-ink"
            aria-expanded={showReasoning}
          >
            <svg
              className={`h-3 w-3 transition-transform ${showReasoning ? "rotate-90" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
            Why this answer
          </button>
        ) : (
          <span />
        )}
        <Timing timings={timings} />
      </div>

      <AnimatePresence initial={false}>
        {showReasoning && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden bg-paper/60"
          >
            <p className="px-5 pb-4 text-sm leading-relaxed text-ink-soft sm:px-6">{response.reasoning}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
