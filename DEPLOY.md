# Deploying the LexRAG demo

Target: **https://lexrag.greeman.in** (frontend) talking to a hosted backend.

## Recommended setup

| Piece | Service | Cost |
|---|---|---|
| Frontend | Vercel (Hobby) | free |
| Backend (FastAPI + BGE + FAISS + MiniLM) | Google Cloud Run, 2 vCPU / 4 GiB, scales to zero | free tier covers a low-traffic demo; needs a billing account |
| Database | MongoDB Atlas M0 | free |
| LLM | Groq API (OpenAI-compatible), or no LLM | free tier / free |

Why this and not the usual free hosts:

- The backend needs about 2 GB of RAM (torch + two models). Render's and Koyeb's
  free instances are 512 MB, which is too small.
- Hugging Face Spaces used to be the default answer (free 16 GB CPU). Since
  mid-2026, community reports say free accounts can no longer run Docker Spaces
  on CPU Basic without PRO. If your HF account still has a working free CPU
  Basic quota, the same Dockerfile works there (see "Alternatives").
- Cloud Run's free tier is 180,000 vCPU-seconds and 360,000 GiB-seconds a month.
  At 2 vCPU / 4 GiB, that's about 25 hours of active request time a month,
  which is plenty for a portfolio demo. It scales to zero when idle, so the
  first request after a while is slow (cold start loads the models, roughly
  20-40 s).
- Ollama can't run on any of these free tiers, so the demo uses
  `LLM_PROVIDER=openai` with Groq's free API. `LLM_PROVIDER=none` is the
  zero-dependency fallback: it returns the top reranked clause instead of
  a generated answer. Local dev keeps the default `LLM_PROVIDER=ollama`.

Set a **budget alert** (say ₹500) on the Google Cloud billing account so a
traffic spike can't run up a bill. `--max-instances 1` below also caps it.

---

## Step 1: MongoDB Atlas (database)

1. Create a free account at https://www.mongodb.com/cloud/atlas and create an
   **M0 (free)** cluster. Pick a region near the backend (e.g. AWS
   `us-east-1` or GCP `us-central1`).
2. **Database Access** → add a user (e.g. `lexrag`) with a generated password,
   role "Read and write to any database".
3. **Network Access** → add `0.0.0.0/0`. Cloud Run has no fixed outbound IP,
   so this is needed; the strong password is the protection.
4. **Connect → Drivers** → copy the connection string:
   `mongodb+srv://lexrag:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
   This is `MONGO_URI`.

## Step 2: Seed the demo documents

Uploads are switched off on the public demo, so load the contracts you want to
show from your own machine (where the models already work):

```bash
cd backend
# in backend/.env set MONGO_URI to the Atlas string from step 1
python scripts/seed.py path/to/demo-contracts/
```

Use contracts that are safe to publish (e.g. public SEC-filed agreements).

## Step 3: Groq API key (LLM)

1. Sign up at https://console.groq.com and create an API key.
2. You'll use: `LLM_PROVIDER=openai`, `LLM_BASE_URL=https://api.groq.com/openai/v1`,
   `LLM_MODEL=llama-3.1-8b-instant`, `LLM_API_KEY=<key>`.

Skip this step if you want a retrieval-only demo (`LLM_PROVIDER=none`).
Any other OpenAI-compatible provider works the same way: change the
base URL, model and key.

## Step 4: Backend on Google Cloud Run

1. Create a Google Cloud project at https://console.cloud.google.com, attach a
   billing account and set the budget alert.
2. Install the gcloud CLI (https://cloud.google.com/sdk/docs/install), then:

```bash
gcloud auth login
gcloud config set project <your-project-id>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

# from the repo root
gcloud run deploy lexrag-api \
  --source backend \
  --region us-central1 \
  --cpu 2 --memory 4Gi \
  --min-instances 0 --max-instances 1 \
  --concurrency 4 --timeout 300 \
  --cpu-boost \
  --allow-unauthenticated \
  --set-env-vars "LLM_PROVIDER=openai,LLM_BASE_URL=https://api.groq.com/openai/v1,LLM_MODEL=llama-3.1-8b-instant,ALLOW_UPLOADS=false,CORS_ORIGINS=https://lexrag.greeman.in" \
  --set-env-vars "MONGO_URI=<atlas connection string>,LLM_API_KEY=<groq key>"
```

The build uses `backend/Dockerfile`, which bakes the BGE and MiniLM weights into
the image so cold starts don't download them. The first build takes a while
(~10 min, mostly torch).

3. When it finishes it prints a URL like `https://lexrag-api-xxxxx-uc.a.run.app`.
   Check it: open `<url>/api/health`. You should see
   `{"status":"ok","llm_provider":"openai","uploads_enabled":false}`.

Optional: put the keys in Secret Manager and use `--set-secrets` instead of
plain env vars.

## Step 5: Frontend on Vercel

1. Sign in at https://vercel.com with GitHub, **Add New → Project**, import
   `Jesse-97/LexRAG`.
2. Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Vite (auto-detected)
   - **Build Command:** `npm run build` · **Output Directory:** `dist`
   - **Environment Variable:** `VITE_API_URL` = the Cloud Run URL from step 4
     (no trailing slash)
3. Deploy. Check the `*.vercel.app` URL works end to end.

## Step 6: lexrag.greeman.in (Cloudflare DNS)

1. In Vercel: project → **Settings → Domains** → add `lexrag.greeman.in`.
   Vercel shows the CNAME target to use (either `cname.vercel-dns.com` or a
   project-specific `*.vercel-dns-0xx.com` value; use exactly what it shows).
2. In Cloudflare: **greeman.in → DNS → Records → Add record**:

   | Type | Name | Target | Proxy status | TTL |
   |---|---|---|---|---|
   | CNAME | `lexrag` | the target Vercel showed | DNS only (grey cloud) | Auto |

   Keep the proxy off, or Vercel can't issue the HTTPS certificate.

   This only adds a subdomain. It doesn't touch the MX records, so email on
   greeman.in keeps working.
3. Wait for Vercel to show the domain as valid (usually minutes, can take up to
   a few hours). Vercel issues the HTTPS certificate automatically.
4. The backend's `CORS_ORIGINS` already allows `https://lexrag.greeman.in`. If you
   also want the `*.vercel.app` URL to work, add it there, comma-separated, and
   redeploy (`gcloud run services update lexrag-api --region us-central1
   --update-env-vars ...`).

## Environment variables (backend)

See `backend/.env.example`.

| Var | Local default | Demo value |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost:27017` | Atlas string |
| `LLM_PROVIDER` | `ollama` | `openai` (or `none`) |
| `OLLAMA_URL`, `OLLAMA_MODEL` | `localhost:11434`, `qwen2.5:1.5b` | unused |
| `LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY` | Groq defaults | Groq values |
| `CORS_ORIGINS` | localhost:5173 + lexrag.greeman.in | `https://lexrag.greeman.in` |
| `ALLOW_UPLOADS` | `true` | `false` |
| `MAX_UPLOAD_MB` | `15` | `15` |

## Alternatives

- **Oracle Cloud Always Free VM** (truly free, ARM; the Always Free A1 allowance
  was cut to 2 OCPU / 12 GB in June 2026, which is still enough). Install Docker,
  copy `backend/.env.example` to `backend/.env`, then from the repo root run
  `docker compose up -d --build` (add `--profile ollama` to also run Ollama and
  keep `LLM_PROVIDER=ollama`). Put Caddy in front for HTTPS and add a Cloudflare
  **A** record (DNS only) `api-lexrag` → the VM's public IP. More setup and upkeep than
  Cloud Run, but no per-request billing and Ollama works.
- **Hugging Face Spaces (Docker)**, only if your account still has free CPU Basic
  quota (or with PRO). Create a Docker Space, copy the contents of `backend/`
  into the Space repo, add `app_port: 8080` to the Space README front matter,
  and set the same env vars as Space secrets.
- **Railway** (about $5/month) also works with `backend/Dockerfile`.

## Running locally (unchanged)

```bash
docker run -d -p 27017:27017 mongo:8
cd backend && cp .env.example .env && uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```
