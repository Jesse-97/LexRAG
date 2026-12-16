import axios from "axios";

// Synthesis can be a local model with a server-side timeout up to ~120s,
// so the client timeout is generous.
const client = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:8000",
  timeout: 130000,
});

// Normalize FastAPI's {detail} errors (and network errors) into a clean message.
function toError(err) {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return new Error(detail);
  if (Array.isArray(detail) && detail[0]?.msg) return new Error(detail[0].msg);
  if (err?.code === "ECONNABORTED") return new Error("The request timed out. Try again.");
  if (err?.code === "ERR_NETWORK") return new Error("Can't reach the LexRAG server. It may be waking up, so try again in a few seconds.");
  if (err?.message) return new Error(err.message);
  return new Error("Something went wrong.");
}

// GET /api/health -> { status, llm_provider, uploads_enabled }
export async function health() {
  try {
    const { data } = await client.get("/api/health", { timeout: 60000 });
    return data;
  } catch (err) {
    throw toError(err);
  }
}

// POST /api/upload -> { document_id, filename, pages_extracted, chunks_created }
export async function uploadDocument(file) {
  const form = new FormData();
  form.append("file", file);
  try {
    const { data } = await client.post("/api/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  } catch (err) {
    throw toError(err);
  }
}

// POST /api/query -> { query, response, sources, dense_candidates, timings_ms }
export async function query(question) {
  try {
    const { data } = await client.post("/api/query", { question });
    return {
      response: data.response,
      sources: data.sources ?? [],
      denseCandidates: data.dense_candidates ?? [],
      timings: data.timings_ms ?? {},
    };
  } catch (err) {
    throw toError(err);
  }
}
