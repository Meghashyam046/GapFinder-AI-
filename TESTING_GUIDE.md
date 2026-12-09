# GapFinder AI — Verification Guide

## 1. Health & Build Checks

Start the unified server (`npm run dev`) or standalone FastAPI backend and verify health:

```bash
curl http://localhost:3000/health
# {"status":"ok","service":"GapFinder AI"}
```

Typecheck, lint, and production build:

```bash
npm run lint
npm run build
```

## 2. End-to-End Functional Checks

1. **Authentication & Demo Workspace**
   - Open `/login` and click **Demo Login (Pre-Loaded OS Exam)**.
   - Confirm redirect to `/dashboard` with populated KPIs, Topic Accuracy chart, Improvement Curve, and Quiz History.
   - Sign out, register a new user on `/register`, and verify session persistence across page reload.

2. **Material Upload & Chunk Inspection**
   - Go to `/upload`, select a document category, and upload a `.pdf` or `.txt` file.
   - Verify status reaches **Indexed** and click **Chunks** to inspect page-numbered text chunks.

3. **Topic Map & Past-Paper Weightage**
   - Upload a Syllabus and Past Paper, navigate to `/topics`, and click **Generate Topic Map**.
   - Verify parent topics, subtopics, normalized **Exam Weightage %**, and **Past Paper Hits** update.

4. **Diagnostic Quiz & Evaluation**
   - Go to `/quiz`, generate a mixed MCQ + Short Answer quiz, verify each question includes expandable source citations, and submit answers.
   - Confirm redirect to `/quiz/result/:attemptId` with per-question scores, diagnostic reasons, and citations.

5. **Gap Report & Revision Plan**
   - Visit `/gap-report` and confirm topics sort by `Priority = (1 - Accuracy) × Exam Weightage` under **Weak (<50%)**, **Medium (50–79%)**, and **Strong (80%+)**.
   - Click **Build Revision Plan**, generate a schedule, toggle checklist items on `/revision-plan`, and verify completion percentage updates live.

6. **Strict Grounded Tutor (`/explain`)**
   - Ask an on-topic question and confirm the answer contains **Key Takeaways** and source citations.
   - Ask an out-of-scope question (e.g., `"What is the current stock price of Apple?"`) and confirm the retrieval gate returns an insufficient-context warning instead of ungrounded text.
