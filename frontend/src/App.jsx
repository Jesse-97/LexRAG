import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { health } from "./api";
import QueryView from "./components/QueryView";
import UploadView from "./components/UploadView";

const TABS = [
  { id: "ask", label: "Ask" },
  { id: "library", label: "Add documents" },
];

function StatusPill({ status }) {
  const map = {
    checking: { dot: "bg-ink-faint animate-pulse", text: "Connecting" },
    online: { dot: "bg-emerald-500", text: "Online" },
    offline: { dot: "bg-rose-500", text: "Offline" },
  };
  const s = map[status];
  return (
    <span className="hidden items-center gap-1.5 text-xs text-ink-muted sm:inline-flex">
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.text}
    </span>
  );
}

export default function App() {
  const [tab, setTab] = useState("ask");
  const [server, setServer] = useState({ status: "checking", info: null });

  useEffect(() => {
    let alive = true;
    health()
      .then((info) => alive && setServer({ status: "online", info }))
      .catch(() => alive && setServer({ status: "offline", info: null }));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-line/80 bg-paper/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <button onClick={() => setTab("ask")} className="flex items-center gap-2.5" aria-label="LexRAG home">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink">
              <span className="font-serif text-[15px] font-semibold leading-none text-paper">L</span>
            </span>
            <span className="text-[15px] font-semibold tracking-tight">LexRAG</span>
          </button>

          <div className="flex items-center gap-4">
            <StatusPill status={server.status} />
            <nav className="flex items-center rounded-full border border-line bg-white p-0.5 shadow-card">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`relative rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                    tab === t.id ? "text-paper" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  {tab === t.id && (
                    <motion.span
                      layoutId="tab-pill"
                      className="absolute inset-0 rounded-full bg-ink"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  )}
                  <span className="relative">{t.label}</span>
                </button>
              ))}
            </nav>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
        {tab === "ask" ? <QueryView server={server} /> : <UploadView server={server} />}
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            BGE embeddings · FAISS · MiniLM cross-encoder rerank · clause-aware chunking
          </span>
          <a
            href="https://github.com/Jesse-97/LexRAG"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-ink-soft underline decoration-line underline-offset-4 hover:text-ink"
          >
            Source and evaluation on GitHub
          </a>
        </div>
      </footer>
    </div>
  );
}
