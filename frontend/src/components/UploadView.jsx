import { useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { uploadDocument } from "../api";

const ACCEPTED = ["pdf", "docx"];
const isAccepted = (file) => ACCEPTED.includes(file.name.split(".").pop()?.toLowerCase());

const PIPELINE = [
  ["Extract", "Text and font metadata from PDF or DOCX"],
  ["Parse", "Section → clause → sub-clause hierarchy"],
  ["Chunk", "300-token chunks that never cross a clause"],
  ["Embed", "BGE vectors stored for FAISS search"],
];

export default function UploadView({ server }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [status, setStatus] = useState("idle"); // idle | uploading | error
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [uploads, setUploads] = useState([]);

  const disabled = server.info && server.info.uploads_enabled === false;

  async function handleFile(file) {
    if (!file || disabled) return;
    if (!isAccepted(file)) {
      setStatus("error");
      setError("Only PDF and DOCX files are supported.");
      return;
    }
    setFileName(file.name);
    setStatus("uploading");
    setError("");
    try {
      const data = await uploadDocument(file);
      setUploads((u) => [data, ...u]);
      setStatus("idle");
    } catch (err) {
      setError(err.message);
      setStatus("error");
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div>
        <p className="eyebrow">Library</p>
        <h1 className="mt-2 font-serif text-3xl text-ink sm:text-4xl">Add a document</h1>
        <p className="mt-3 max-w-md text-[15px] leading-relaxed text-ink-soft">
          Upload a contract, policy or agreement. It's parsed into its clause structure and
          indexed, then you can ask about it right away.
        </p>

        {disabled ? (
          <div className="card mt-8 p-6 text-sm text-ink-soft">
            <p className="font-medium text-ink">Uploads are turned off on this demo.</p>
            <p className="mt-1">
              You can ask questions about the sample contracts that are already indexed. To use
              your own documents, run LexRAG locally.
            </p>
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFile(e.dataTransfer.files?.[0]);
            }}
            onClick={() => status !== "uploading" && inputRef.current?.click()}
            className={`mt-8 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors ${
              dragging ? "border-accent bg-accent-soft" : "border-line bg-white hover:border-ink-faint"
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.docx"
              className="hidden"
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {status === "uploading" ? (
              <>
                <span className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-accent" />
                <p className="mt-4 text-sm text-ink">
                  Indexing <span className="font-medium">{fileName}</span>
                </p>
                <p className="mt-1 text-xs text-ink-muted">Large documents can take a minute.</p>
              </>
            ) : (
              <>
                <span className="grid h-11 w-11 place-items-center rounded-xl bg-paper ring-1 ring-line">
                  <svg className="h-5 w-5 text-ink-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
                  </svg>
                </span>
                <p className="mt-4 text-sm text-ink">
                  <span className="font-medium text-accent">Choose a file</span> or drop it here
                </p>
                <p className="mt-1 text-xs text-ink-muted">PDF or DOCX</p>
              </>
            )}
          </div>
        )}

        <AnimatePresence>
          {status === "error" && (
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {error}
            </motion.p>
          )}
        </AnimatePresence>

        {uploads.length > 0 && (
          <ul className="mt-6 space-y-2">
            {uploads.map((u) => (
              <motion.li
                key={u.document_id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="card flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-100 text-xs text-emerald-700">✓</span>
                  <span className="truncate text-sm font-medium text-ink">{u.filename}</span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                  {u.pages_extracted} pages · {u.chunks_created} chunks
                </span>
              </motion.li>
            ))}
          </ul>
        )}
      </div>

      <aside className="lg:pt-16">
        <p className="eyebrow mb-4">What happens on upload</p>
        <ol className="space-y-4">
          {PIPELINE.map(([title, desc], i) => (
            <li key={title} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white font-mono text-xs text-ink-soft ring-1 ring-line">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-medium text-ink">{title}</p>
                <p className="text-sm text-ink-muted">{desc}</p>
              </div>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}
