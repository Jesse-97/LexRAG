import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { query } from "../api";
import AnswerCard from "./AnswerCard";
import SourceCard from "./SourceCard";

const EXAMPLES = [
  "What is the termination notice period?",
  "Which law governs this agreement?",
  "Can either party assign the contract?",
  "Is there a cap on liability?",
];

const STEPS = ["Embedding question", "Searching clauses", "Reranking evidence", "Drafting a cited answer"];

function LoadingState() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 900);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]" aria-live="polite">
      <div className="card p-6">
        <div className="flex items-center gap-2.5 text-sm text-ink-soft">
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line border-t-accent" />
          {STEPS[step]}…
        </div>
        <div className="mt-6 space-y-3">
          {[100, 94, 70].map((w) => (
            <div key={w} className="skeleton h-4" style={{ width: `${w}%` }} />
          ))}
        </div>
        <div className="mt-6 flex gap-2">
          {[80, 64, 56].map((w) => (
            <div key={w} className="skeleton h-6 rounded-md" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card p-5">
            <div className="skeleton h-3 w-1/3" />
            <div className="skeleton mt-4 h-3 w-full" />
            <div className="skeleton mt-2 h-3 w-5/6" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EvidencePanel({ sources, candidates }) {
  const [mode, setMode] = useState("reranked");
  const [showAll, setShowAll] = useState(false);

  const usedKeys = useMemo(() => new Set(sources.map((s) => s.dense_rank)), [sources]);
  const reranked = useMemo(
    () => [...candidates].sort((a, b) => b.relevance_score - a.relevance_score),
    [candidates]
  );
  const rerankPos = useMemo(() => {
    const m = new Map();
    reranked.forEach((c, i) => m.set(c.dense_rank, i + 1));
    return m;
  }, [reranked]);

  const list = mode === "reranked" ? reranked : candidates;
  const visible = showAll ? list : list.slice(0, 5);

  if (!candidates.length) {
    return (
      <div className="card p-6 text-sm text-ink-soft">
        No passages were retrieved. Add a document first.
      </div>
    );
  }

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Evidence</h2>
          <p className="text-xs text-ink-muted">
            Top {candidates.length} from FAISS, top {sources.length} sent to the model
          </p>
        </div>
        <div className="flex rounded-lg border border-line bg-white p-0.5 text-xs shadow-card" role="tablist">
          {[
            ["reranked", "Reranked"],
            ["dense", "Vector order"],
          ].map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                mode === id ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        {visible.map((c, i) => (
          <SourceCard
            key={`${mode}-${c.dense_rank}`}
            chunk={c}
            rank={mode === "reranked" ? i + 1 : c.dense_rank}
            rerankRank={rerankPos.get(c.dense_rank)}
            used={usedKeys.has(c.dense_rank)}
            mode={mode}
            index={i}
          />
        ))}
      </div>

      {list.length > 5 && (
        <button
          onClick={() => setShowAll((s) => !s)}
          className="mt-3 w-full rounded-xl border border-dashed border-line py-2.5 text-xs font-medium text-ink-soft hover:border-ink-faint hover:text-ink"
        >
          {showAll ? "Show fewer" : `Show all ${list.length} passages`}
        </button>
      )}
    </section>
  );
}

export default function QueryView({ server }) {
  const [question, setQuestion] = useState("");
  const [status, setStatus] = useState("idle"); // idle | loading | result | error
  const [result, setResult] = useState(null);
  const [asked, setAsked] = useState("");
  const [error, setError] = useState("");

  async function submit(text) {
    const q = (text ?? question).trim();
    if (!q || status === "loading") return;
    setQuestion(q);
    setAsked(q);
    setStatus("loading");
    setError("");
    try {
      setResult(await query(q));
      setStatus("result");
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  function onKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  const compact = status !== "idle";

  return (
    <div>
      <motion.div layout className={compact ? "mb-8" : "mx-auto mb-10 max-w-2xl pt-6 text-center sm:pt-12"}>
        {!compact && (
          <>
            <p className="eyebrow">Legal document Q&amp;A</p>
            <h1 className="mt-3 font-serif text-4xl leading-tight text-ink sm:text-5xl">
              Ask the contract.
              <br />
              <span className="text-ink-muted">Get the clause.</span>
            </h1>
            <p className="mx-auto mt-4 max-w-lg text-[15px] leading-relaxed text-ink-soft">
              Answers grounded in the exact section, clause and page, with the reranked
              evidence shown alongside.
            </p>
          </>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className={`card flex items-end gap-2 p-2 text-left shadow-lift focus-within:border-accent/40 ${
            compact ? "" : "mt-8"
          }`}
        >
          <label htmlFor="q" className="sr-only">
            Your question
          </label>
          <textarea
            id="q"
            value={question}
            onChange={(e) => {
              setQuestion(e.target.value);
              e.target.style.height = "auto";
              e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
            }}
            onKeyDown={onKeyDown}
            rows={2}
            maxLength={1000}
            placeholder="e.g. What is the termination notice period?"
            className="min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] text-ink placeholder:text-ink-faint focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
          />
          <button
            type="submit"
            disabled={status === "loading" || !question.trim()}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-medium text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:opacity-30"
          >
            {status === "loading" ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-paper/30 border-t-paper" />
            ) : (
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            )}
            <span className="hidden sm:inline">Ask</span>
          </button>
        </form>

        {!compact && (
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => submit(ex)}
                className="rounded-full border border-line bg-white px-3 py-1.5 text-xs text-ink-soft transition-colors hover:border-ink-faint hover:text-ink"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {!compact && server.status === "offline" && (
          <p className="mt-6 text-xs text-rose-700">
            The server isn't responding right now. If this is the hosted demo, it may be
            waking up; give it a few seconds.
          </p>
        )}
      </motion.div>

      <AnimatePresence mode="wait">
        {status === "loading" && (
          <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <LoadingState />
          </motion.div>
        )}

        {status === "error" && (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="card flex items-start gap-3 border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
            role="alert"
          >
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-rose-600 text-[11px] font-bold text-white">
              !
            </span>
            <div>
              <p className="font-medium">Couldn't get an answer</p>
              <p className="mt-0.5 text-rose-700">{error}</p>
              <button onClick={() => submit(asked)} className="mt-2 font-medium underline underline-offset-4">
                Try again
              </button>
            </div>
          </motion.div>
        )}

        {status === "result" && result && (
          <motion.div
            key={`result-${asked}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <p className="mb-4 text-sm text-ink-muted">
              Results for <span className="font-medium text-ink">“{asked}”</span>
            </p>
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="lg:sticky lg:top-20">
                {result.response && <AnswerCard response={result.response} timings={result.timings} />}
              </div>
              <EvidencePanel sources={result.sources} candidates={result.denseCandidates} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
