# Deploying the LexRAG demo

Target: **https://lexrag.greeman.in** (frontend) talking to a hosted backend.
Everything below is free and needs no credit card.

| Piece | Service | Cost |
|---|---|---|
| Frontend | Vercel (Hobby) | free |
| Backend | Azure Container Apps on **Azure for Students** | free grant + $100 student credit, no card |
| Database | MongoDB Atlas M0 | free |
| LLM | Groq API (OpenAI-compatible), or no LLM | free tier / free |
| Fallback backend | Render free web service | free, no card, 512 MB |

## The backend image

GitHub Actions (`.github/workflows/docker.yml`) builds `backend/Dockerfile` on
every push to `main` / `eval-and-deploy` that touches `backend/` and pushes three
variants to `ghcr.io/jesse-97/lexrag-backend`. Models are baked in, so the
container never downloads anything at runtime.

| Tag | Runtime | Embeddings | Peak RAM (query) | Use it on |
|---|---|---|---|---|
| `latest`, `<sha>` | PyTorch (CPU) | bge-base (768-d) | ~1.0 GB, ~1.4 GB when embedding uploads | local / big VMs |
| `onnx`, `<sha>-onnx` | ONNX Runtime | bge-base (768-d) | ~0.7 GB | **Azure (recommended)** |
| `onnx-small`, `<sha>-onnx-small` | ONNX Runtime | bge-small (384-d) | ~0.45 GB | Render free (512 MB) |

Memory numbers come from the smoke test in the workflow (see the run summary).
`onnx` scores the same as `latest` on the retrieval eval (to three decimals),
uses about 30% less memory per query and half as much when embedding, and is a
bit faster on CPU, which is why the hosted demo uses it.

The container listens on `$PORT` (default `8080`) and starts with
`uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 1`.

**Rule:** the chunks in MongoDB must be embedded by the same image the backend
runs. `onnx` and `latest` both use bge-base and are interchangeable;
`onnx-small` is not (different vector size). If you switch to or from
`onnx-small`, empty the `chunks` and `documents` collections and seed again.

---

## Step 0: Make the image public (once)

The first CI run creates the package as **private**. Hosts can only pull it
without credentials once it's public:

1. https://github.com/Jesse-97?tab=packages → **lexrag-backend**.
2. **Package settings** (right sidebar) → **Danger Zone → Change visibility** →
   **Public** → type the package name to confirm.

(If you'd rather keep it private, create a classic personal access token with
only `read:packages` and give it to the host as a registry credential.)

## Step 1: MongoDB Atlas M0 (database)

1. Sign up at https://www.mongodb.com/cloud/atlas/register (Google or GitHub
   sign-in is fine). No card needed for M0.
2. **Create a deployment** → **M0 / Free** → provider AWS → pick the region
   closest to your backend region (e.g. Mumbai for Azure Central India,
   Singapore for Render Singapore) → name it `lexrag` → **Create**.
3. In the "Connect" dialog it opens: create a database user, e.g. `lexrag`,
   click **Autogenerate Secure Password**, copy the password somewhere safe,
   **Create Database User**.
4. Left menu **Security → Network Access → Add IP Address → Allow access from
   anywhere** (`0.0.0.0/0`) → **Confirm**. Container hosts don't have fixed
   outbound IPs; the strong password is the protection.
5. **Database → Connect → Drivers** → copy the string:
   `mongodb+srv://lexrag:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority`
   Replace `<password>`. This is `MONGO_URI`.

## Step 2: Groq API key (LLM)

1. Sign up at https://console.groq.com (no card).
2. **API Keys → Create API Key** → name it `lexrag` → copy it once (it isn't
   shown again). This is `LLM_API_KEY`.

Skip this for a retrieval-only demo (`LLM_PROVIDER=none`).

## Step 3: Seed the demo contracts

Uploads are switched off on the public demo, so load the contracts from your
machine. Use contracts that are safe to publish (e.g. public SEC-filed
agreements) in one folder, e.g. `~/demo-contracts/`.

**With Docker (recommended, guarantees the same model as the server):**

```bash
docker run --rm \
  -v ~/demo-contracts:/data:ro \
  -e MONGO_URI='mongodb+srv://lexrag:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority' \
  ghcr.io/jesse-97/lexrag-backend:onnx \
  python scripts/seed.py /data
```

Use `:onnx-small` instead if the backend runs the `onnx-small` image (Render).

**Without Docker:**

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-onnx.txt
MODEL_BACKEND=onnx MONGO_URI='<atlas string>' python scripts/seed.py ~/demo-contracts/
# for onnx-small add: EMBED_MODEL=BAAI/bge-small-en-v1.5
```

It prints one line per file with the number of chunks created.

## Step 4: Backend on Azure Container Apps (recommended)

**Why:** no card, enough memory for full-quality bge-base, scales to zero.
Azure for Students gives $100 credit for 12 months without a card; when the
credit runs out the subscription is disabled, not charged. Container Apps also
has a monthly free grant (180,000 vCPU-seconds and 360,000 GiB-seconds); at
1 vCPU / 2 GiB that's about 50 hours of running time a month before it touches
the credit. The app only runs while it's getting traffic (plus a few idle
minutes), so a portfolio demo stays well inside it.

**Limits to know:** you must be 18+ and verify with your college email; the
first request after it has scaled to zero takes roughly 20-60 s (image pull +
model load); the subscription only allows a handful of regions.

1. Go to https://azure.microsoft.com/free/students → **Start free** → sign in
   with a Microsoft account → verify with your **VIT student email** → fill in
   the profile. No card is asked for.
2. Find your allowed regions: open
   https://portal.azure.com/#view/Microsoft_Azure_Policy/PolicyMenuBlade/~/Assignments
   → click **Allowed resource deployment regions** → note the **Allowed
   locations** (pick one in Asia if listed, e.g. `centralindia`,
   `southindia` or `southeastasia`).
3. In the portal, click the **Cloud Shell** icon (`>_`, top bar) → **Bash** →
   "No storage account required" → your Azure for Students subscription →
   **Apply**.
4. Run:

   ```bash
   git clone -b eval-and-deploy https://github.com/Jesse-97/LexRAG && cd LexRAG
   REGION=centralindia bash deploy/azure-containerapp.sh
   ```

   Use your allowed region from step 2. It asks for the Atlas string and the
   Groq key (input is hidden), creates resource group `lexrag-rg`, environment
   `lexrag-env` (no Log Analytics, so nothing billed for logs) and app
   `lexrag-api` (1 vCPU / 2 GiB, 0-1 replicas, image `:onnx`).
   If the package is still private, prefix the command with
   `GHCR_TOKEN=<read:packages token>`.
5. It prints `https://lexrag-api.<random>.<region>.azurecontainerapps.io`. Open
   `<url>/api/health`; you should get
   `{"status":"ok","llm_provider":"openai","uploads_enabled":false,"model_backend":"onnx",...}`.
6. Optional: **Cost Management → Budgets** → add a budget (e.g. $20) with an
   email alert.

Later updates (a new image, or env changes):

```bash
az containerapp update -n lexrag-api -g lexrag-rg --image ghcr.io/jesse-97/lexrag-backend:<sha>-onnx
az containerapp update -n lexrag-api -g lexrag-rg --set-env-vars CORS_ORIGINS=https://lexrag.greeman.in,https://<project>.vercel.app
az containerapp logs show -n lexrag-api -g lexrag-rg --follow
```

## Step 4 (fallback): Backend on Render free

Use this if Azure for Students verification doesn't work out. Limits: 512 MB
RAM and 0.1 CPU, so it runs the `onnx-small` image (bge-small, slightly lower
retrieval scores, see `eval/RESULTS.md`); it sleeps after 15 minutes without
traffic and takes about a minute to wake; 750 free instance hours a month.
No card needed.

1. Sign up at https://render.com with GitHub.
2. **New → Blueprint** → connect `Jesse-97/LexRAG` → branch `eval-and-deploy`
   → Render reads `render.yaml` → enter `MONGO_URI` and `LLM_API_KEY` when asked
   → **Deploy Blueprint**.
3. Seed with the `:onnx-small` image (step 3).
4. The URL is `https://lexrag-api.onrender.com` (or similar); check
   `<url>/api/health`.

Image-backed Render services don't redeploy when `onnx-small` is re-pushed:
click **Manual Deploy → Deploy latest reference** after CI finishes.

## Step 5: Frontend on Vercel

1. Sign in at https://vercel.com with GitHub (Hobby, no card) → **Add New →
   Project** → import `Jesse-97/LexRAG`.
2. Settings:
   - **Root Directory:** `frontend`
   - **Framework Preset:** Vite (auto-detected)
   - **Build Command:** `npm run build` · **Output Directory:** `dist`
   - **Environment Variable:** `VITE_API_URL` = the backend URL from step 4
     (no trailing slash)
3. **Deploy**. In the project settings, set the **Production Branch** to the
   one you deploy from (`eval-and-deploy` until it's merged into `main`).
4. Open the `*.vercel.app` URL and ask a question. If the browser console shows
   a CORS error, add that URL to `CORS_ORIGINS` on the backend (step 4 "Later
   updates").

## Step 6: lexrag.greeman.in (Cloudflare DNS)

1. In Vercel: project → **Settings → Domains** → add `lexrag.greeman.in`.
   Vercel shows the CNAME target to use (either `cname.vercel-dns.com` or a
   project-specific `*.vercel-dns-0xx.com` value; use exactly what it shows).
2. In Cloudflare: **greeman.in → DNS → Records → Add record**:

   | Type | Name | Target | Proxy status | TTL |
   |---|---|---|---|---|
   | CNAME | `lexrag` | the target Vercel showed | DNS only (grey cloud) | Auto |

   Keep the proxy off (click the orange cloud so it turns grey), or Vercel
   can't issue the HTTPS certificate.

   This only adds a subdomain. It doesn't touch the MX records, so email on
   greeman.in keeps working.
3. Wait for Vercel to show the domain as valid (usually minutes, can take up to
   a few hours). Vercel issues the HTTPS certificate automatically.
4. The backend's `CORS_ORIGINS` already allows `https://lexrag.greeman.in`.

## Environment variables (backend)

See `backend/.env.example`.

| Var | Local default | Demo value |
|---|---|---|
| `MONGO_URI` | `mongodb://localhost:27017` | Atlas string (secret) |
| `LLM_PROVIDER` | `ollama` | `openai` (or `none`) |
| `LLM_BASE_URL`, `LLM_MODEL` | Groq defaults | `https://api.groq.com/openai/v1`, `llama-3.1-8b-instant` |
| `LLM_API_KEY` | empty | Groq key (secret) |
| `OLLAMA_URL`, `OLLAMA_MODEL` | `localhost:11434`, `qwen2.5:1.5b` | unused |
| `CORS_ORIGINS` | localhost:5173 + lexrag.greeman.in | `https://lexrag.greeman.in` |
| `ALLOW_UPLOADS` | `true` | `false` |
| `MAX_UPLOAD_MB` | `15` | `15` |
| `MODEL_BACKEND` | `torch` | set by the image (`onnx`) |
| `EMBED_MODEL` | `BAAI/bge-base-en-v1.5` | set by the image |
| `MODEL_THREADS` | library default | `1` on Render's 0.1 CPU |
| `PORT` | `8080` | set by the host if it wants another |

## Other hosts considered

- **Oracle Cloud Always Free** (2 OCPU / 12 GB Arm VM): plenty of RAM, but
  sign-up needs a credit/debit card for verification. If you ever have one:
  install Docker, copy `backend/.env.example` to `backend/.env`, run
  `docker compose up -d --build` (builds for Arm locally), put Caddy in front
  for HTTPS and add a Cloudflare **A** record (DNS only) to the VM's IP.
- **Hugging Face Spaces:** Docker Spaces now need a paid plan (PRO) to create.
- **Koyeb, Northflank, Fly.io:** all ask for a card at sign-up.
- **Railway free:** no card, but 0.5 GB per service and $5/month of usage;
  Render's free tier is the better 512 MB option.
- **Heroku (GitHub Student Pack, $13/month credit):** needs a card on file.

## Running locally (unchanged)

```bash
docker run -d -p 27017:27017 mongo:8
cd backend && cp .env.example .env && uvicorn app.main:app --reload
cd frontend && npm install && npm run dev
```

Or the whole backend with Docker: `docker compose up -d --build` (add
`--profile ollama` to also run Ollama).
