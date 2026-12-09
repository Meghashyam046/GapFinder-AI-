# GapFinder AI

GapFinder AI is a diagnostic study assistant structured around a closed-loop, retrieval-grounded workflow over a student's own study materials.

## Core Workflow

1. **Upload Study Materials** — Ingest `.pdf` and `.txt` files (`syllabus`, `notes`, `textbook`, `past_paper`), chunk them with page metadata, and index vector embeddings.
2. **Extract & Map Topics** — Build a hierarchical Topic → Subtopic map weighted by past-paper frequency.
3. **Diagnostic RAG Quiz** — Generate grounded MCQ and short-answer questions with source citations.
4. **Evaluate Answers** — Grade responses against retrieved excerpts with numeric scores and diagnostic explanations.
5. **Gap Report** — Classify topics as **Weak** (`<50%`), **Medium** (`50–79%`), or **Strong** (`80%+`) and rank by `Priority = (1 - Accuracy) × Exam Weightage`.
6. **Personalized Revision Plan** — Allocate daily study hours across remaining exam days weighted toward weak, high-priority topics.
7. **Explain Topic (Grounded Tutor)** — Answer conceptual questions exclusively from retrieved study chunks with inline citations (`INSUFFICIENT_CONTEXT` when coverage is lacking).
8. **Track Progress** — Monitor quiz history, topic accuracy, longitudinal scores, and checklist completion.

---

## Architecture

| Layer | Preview / Unified Runtime (Node) | Standalone Backend (Python) |
| --- | --- | --- |
| Entry | `server.ts` (Express + Vite SSR/SPA middleware on port `3000`) | `backend/main.py` (FastAPI + Uvicorn) |
| Persistence | JSON store (`./data/gapfinder_store.json`) | SQLite (`SQLAlchemy 2.0`) + ChromaDB |
| PDF Parsing | `pdf-parse` (`PDFParse`) | PyMuPDF (`fitz`) |
| AI / Embeddings | `@google/genai` (`gemini-4-hydrogen`, `gemini-embedding-2`) | `google-genai` (`gemini-4-hydrogen`, `gemini-embedding-2`) |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, React Router, TanStack Query, Axios, Recharts | — |

### Project Structure

```text
├── server.ts                  # Express + Vite server entry, health & zip export
├── server/
│   ├── auth.ts                # JWT & scrypt authentication helpers
│   ├── domain.ts              # Chunking, vector similarity, scoring, plan builder
│   ├── gemini.ts              # Gemini client with retry & JSON parsing
│   ├── seed.ts                # Pre-seeded Operating Systems demo workspace
│   ├── store.ts               # Atomic JSON persistence
│   ├── routes/                # Modular Express routers (auth, documents, topics, quiz, study)
│   └── utils/http.ts          # Error types, async wrapper, param parsers
├── src/
│   ├── components/            # Shared UI primitives & feature components
│   ├── context/               # Auth, Theme, Toast providers
│   ├── hooks/                 # React Query hooks & auth consumer
│   ├── layouts/               # Sidebar & header shell
│   ├── pages/                 # Route views
│   ├── services/              # Typed Axios API clients
│   ├── types/                 # Shared API DTOs
│   └── utils/                 # Storage, constants, formatters
└── backend/                   # Optional standalone FastAPI + ChromaDB service
```

---

## Quick Start

### Option A: Unified Node + Vite Server (Recommended for Local Dev)

```bash
npm install
cp .env.example .env   # Set GEMINI_API_KEY
npm run dev            # Serves API + React app on http://localhost:3000
```

To build for production and start the compiled bundle:

```bash
npm run build
npm start
```

### Option B: Standalone FastAPI Backend + Vite Frontend

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env   # Set GEMINI_API_KEY
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Set `VITE_API_BASE_URL=http://localhost:8000/api` when pointing the frontend to the standalone FastAPI service.

---

## Key Environment Variables

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Google Gemini API key used by server-side generation and embeddings |
| `JWT_SECRET_KEY` | Signing secret for access and refresh tokens |
| `VITE_API_BASE_URL` | Frontend API base URL (defaults to `/api`) |

---

## Demo Account

Use **Demo Login** on `/login` or `POST /api/auth/demo-login`:

- **Email**: `alex.mercer@gapfinder.ai`
- **Password**: `DemoStudy2026!`

Includes a pre-seeded Operating Systems workspace with syllabus, lecture notes, past paper, mapped topics, completed diagnostic quiz, gap report, active revision plan, and progress history.

---

## Project Archive

Download a clean source archive (excluding `node_modules`, `.env`, build artifacts, and local data) via:

```text
GET /download/gapfinder-ai.zip
```
