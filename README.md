# RAG-Bench

**Measure every change to a retrieval-augmented generation (RAG) system.**

RAG-Bench evaluates three retrieval setups against the same 105 questions about a 27-page employee handbook. It records what changed, what improved, what regressed, and how uncertain each result is—rather than treating a working demo as proof of a better system.

> **Headline:** From v1 to v3, context relevancy increased from **0.107 to 0.267** and estimated generation cost per query decreased **34%**. Answer correctness remained similar (0.893 to 0.907), and no unanswerable question was answered. V3's trade-off is a modest regression on multi-hop questions compared with v2.

## Contents

- [At a glance](#at-a-glance)
- [Results](#results)
- [What changed](#what-changed)
- [Offline retrieval check](#offline-retrieval-check)
- [Why RAG-Bench](#why-rag-bench)
- [Architecture](#architecture)
- [Quick start](#quick-start)
- [Reproduce the experiments](#reproduce-the-experiments)
- [Metrics](#metrics)
- [Limitations](#limitations)
- [Project layout](#project-layout)
- [Technology](#technology)

## At a glance

- **Dataset:** 105 questions: 40 single-fact, 25 multi-part, 20 multi-hop, and 20 unanswerable.
- **Ground truth:** Answerable questions include an expected answer and verbatim evidence tied to a handbook page.
- **Comparable judge set:** The same 43 answerable questions are judged for each version.
- **Evaluation:** Six LLM-judge metrics, judge-free retrieval and refusal metrics, bootstrap confidence intervals, plus latency and estimated token cost.
- **Interactive demo:** Next.js frontend and FastAPI backend. The live ask endpoint currently serves **v3**; v1 and v2 are retained for offline experiments and comparison.

## Results

Judge metrics use the same 43 answerable questions for every version. Retrieval and reliability metrics use all 105 questions where relevant: hit rate and false refusal are measured on the 85 answerable questions; hallucination and abstention are measured on the 20 unanswerable questions.

| Metric | v1 baseline | v2 smaller chunks | v3 section chunks + dynamic top-k |
|---|---:|---:|---:|
| Answer correctness | 0.893 | **0.914** | 0.907 |
| Faithfulness | 1.000 | 0.996 | 1.000 |
| Answer relevancy | 0.989 | **0.993** | 0.977 |
| Context precision | 0.915 | 0.906 | **0.947** |
| Context recall | 0.977 | **1.000** | 0.977 |
| **Context relevancy** | 0.107 | 0.146 | **0.267** |
| Hit rate @3 | 0.953 | 0.953 | **0.976** |
| False refusal rate (answerable) | 5.9% | **2.4%** | 3.5% |
| Hallucination rate (unanswerable) | 0% | 0% | 0% |
| Cost per query (USD) | $0.000249 | $0.000220 | **$0.000165** |

Multi-hop questions (20 total) show the main trade-off:

| Metric | v1 | v2 | v3 |
|---|---:|---:|---:|
| False refusal rate | 20% | **10%** | 15% |
| Answer correctness | 0.75 | **0.84** | 0.80 |

Judge metrics are means with 95% bootstrap confidence intervals (2,000 resamples, fixed seed). The judged sample is small, so most score differences should be treated as directional, not conclusive. Latencies were collected on different days and are not directly comparable; token-based cost estimates use the same recorded model pricing for all versions.

## What changed

| Version | Chunking | Retrieval | Main finding |
|---|---|---|---|
| **v1 — baseline** | Static 2,000-character chunks, 200-character overlap (41 chunks) | Dense vector search, top 3 | Baseline; retrieves broad, page-sized context. |
| **v2 — smaller chunks** | Static 1,000-character chunks, 150-character overlap (70 chunks) | Dense vector search, top 4 | Multi-hop false refusals fell from 20% to 10%; context recall reached 1.00. Chunk size and top-k changed together. |
| **v3 — section chunks** | Numbered handbook sections, up to 800 characters, 100-character overlap; section path is included in embedded text (124 chunks) | Fetch 8 candidates; keep hits within 0.08 of the best score, with 2–4 chunks | Context relevancy more than doubled from v2 while estimated cost fell; multi-hop performance slipped slightly from v2. |

The embedding model (`gemini-embedding-001`, 768 dimensions), answer model (`openai/gpt-oss-120b` through Groq), judge model, and question set are held constant across the recorded experiments.

### Offline retrieval check

The repository includes an offline retrieval comparison that uses no answer-generation or judge calls. Recorded results show the selected v3 margin cut context size while keeping any-hit retrieval comparable to v2.

| Setup | Any-hit | All-hit | Avg. context characters | Avg. chunks |
|---|---:|---:|---:|---:|
| v1 (2,000 chars, top 3) | 0.953 | 0.800 | 4,001 | 3.0 |
| v2 (1,000 chars, top 4) | 0.988 | **0.875** | 3,034 | 4.0 |
| Section 800, margin 0.03 | 0.941 | 0.825 | 1,126 | 2.3 |
| Section 800, margin 0.05 | 0.976 | 0.825 | 1,212 | 2.5 |
| **Section 800, margin 0.08 (v3)** | **0.988** | 0.850 | 1,383 | 2.9 |
| Section 600, margin 0.05 | 0.988 | 0.775 | **1,010** | 2.4 |
| Section 800, fixed top 3 | 0.976 | 0.800 | 1,380 | 3.0 |

`Any-hit` means at least one gold evidence snippet was retrieved for an answerable question. `All-hit` measures whether every required evidence snippet was retrieved for multi-part and multi-hop questions. Hit rate @3 only checks the first three chunks, so it does not fully reflect setups that can return four.

## Why RAG-Bench

Each experiment is a recorded comparison, not a claim that one configuration is universally best:

- **Chunk size matters:** v2's smaller chunks and one additional result improved multi-hop outcomes in this dataset.
- **Context relevancy rewards less noise:** v3 sends less retrieved text, raising context relevancy without a visible faithfulness or hallucination regression in this sample.
- **There is a trade-off:** v3 sometimes omits the second piece of evidence needed for a multi-hop answer; v2 remains stronger on that category.
- **A reranker was not retained:** the tested FlashRank configuration reduced all-evidence retrieval for multi-evidence questions in the offline test.
- **The margin was selected offline:** `retrieval_check` compares retrieval setups without calling the generator or judge.

## Architecture

```text
PDF
  -> PyMuPDF text blocks (repeated headers, footers, and page numbers removed)
  -> static or section-aware chunks
  -> Gemini embeddings (768 dimensions, cached locally)
  -> Qdrant cosine search
  -> Groq answer generation with retrieved page context
  -> DeepEval judge and judge-free metrics
```

The frontend includes an **Ask** page for the handbook and an **Evaluation** dashboard with the recorded version metrics. The backend builds or reuses the v3 Qdrant index when the first question is asked.

## Quick start

### Requirements

- Python **3.11+**
- Node.js and npm
- A Groq API key and a Gemini API key
- Qdrant Cloud or a local Qdrant service; alternatively, use the in-memory local index for a throw-away run

The handbook PDF is included in `backend/pdfs/` and `frontend/public/document/`.

### 1. Configure and install the backend

Create `backend/.env`:

```dotenv
GROQ_API_KEY=your-groq-api-key
GEMINI_API_KEY=your-gemini-api-key
QDRANT_URL=:memory:
# For Qdrant Cloud or a local Qdrant server, use its URL instead:
# QDRANT_URL=https://your-cluster.example
# QDRANT_API_KEY=your-qdrant-api-key
```

Then install dependencies and start the API:

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate
python -m pip install -r requirements.txt
python -m pip install deepeval
uvicorn app.main:app --reload --port 8000
```

The API health check is at `http://localhost:8000/health`; interactive questions are sent to `POST http://localhost:8000/ask`.

### 2. Start the frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. To use a non-default backend URL, set `RAG_API_URL` for the Next.js server (defaults to `http://localhost:8000`). The optional `RAG_API_PATH` setting defaults to `/ask`.

## Reproduce the experiments

Run commands from `backend/`. The command-line evaluation runs v1, v2, and v3; it needs the same API keys and PDF as the interactive app. `QDRANT_URL=:memory:` avoids a separately hosted Qdrant service, and the Gemini embedding cache is stored under `backend/.cache/`.

```bash
python -m app.versions.cli validate
python -m app.evaluation.retrieval_check

# Run all questions (use v1 or v2 to reproduce those baselines)
python -m app.versions.cli run v3
python -m app.versions.cli judge v3 --every 2 --sleep 10
python -m app.versions.cli summary v3
python -m app.versions.cli save v3
python -m app.versions.cli compare
```

Use the same `--every 2` option for each version to judge the same subset. The run command resumes completed questions; judging can also be resumed. To reproduce all versions, repeat the `run`, `judge`, `summary`, and `save` commands with `v1`, `v2`, and `v3`.

Available CLI commands:

| Command | Purpose |
|---|---|
| `validate` | Check dataset evidence against the PDF. |
| `check` | Smoke-test the configured Gemini embedding model. |
| `index <version>` | Build or reuse that version's Qdrant index. |
| `run <version>` | Generate answers for the dataset; resumes completed rows. |
| `judge <version>` | Evaluate answerable questions with DeepEval. |
| `summary <version>` | Print metrics and confidence intervals. |
| `save <version>` | Save the experiment JSON. |
| `compare` | Print a side-by-side comparison of saved experiments. |

## Metrics

| Metric | Meaning |
|---|---|
| Answer correctness | Whether the generated answer matches the expected answer. |
| Faithfulness | Whether answer claims are supported by retrieved context. |
| Answer relevancy | Whether the answer addresses the question. |
| Context precision | Whether relevant retrieved chunks rank ahead of irrelevant chunks. |
| Context recall | Whether the retrieved context contains the evidence needed to answer. |
| Context relevancy | How much of the retrieved text is relevant to the question. |
| Hit rate @3 | Whether gold evidence appears in the first three retrieved chunks. |
| False refusal rate | Fraction of answerable questions wrongly refused. |
| Hallucination rate | Fraction of unanswerable questions answered rather than refused. |
| Abstention accuracy | Fraction of unanswerable questions correctly refused. |

## Limitations

- **One document:** the section-aware chunker is designed around numbered handbook headings. It falls back to static chunking if it detects too few headings; other PDF layouts have not been evaluated.
- **Small judged sample:** only 43 answerable questions receive judge metrics. Bootstrap intervals are wide, and most differences other than context relevancy are not decisive.
- **No held-out set:** the configurations were tuned and scored on the same question set, so results may be optimistic.
- **Multiple settings changed together:** v2 changes chunk size and top-k; v3 changes chunking and retrieval. The experiments do not isolate the causal effect of each setting.
- **One judge model family:** the judge and answer generator use the same model family, which may bias evaluation.
- **Latency is not a controlled comparison:** the versions ran under different provider load and on different days. Cost is estimated from recorded token counts and the configured model prices.
- **Multi-hop remains difficult:** facts needed together may reside in separate chunks; the v3 dynamic selection sometimes excludes one of them.
- **Single corpus and fixed pricing:** results may not generalize to other documents, question distributions, models, or provider prices.

## Project layout

```text
backend/
  app/
    main.py                         FastAPI app: health check and v3 question endpoint
    evaluation/
      retrieval_check.py            Offline retrieval comparison
    versions/
      cli.py                         Experiment CLI
      eval_dataset.jsonl             Shared 105-question dataset
      toolkit/                        Chunking, embeddings, retrieval, judge, metrics, reports
      v1/ v2/ v3/                     Version-specific agents and recorded results
  pdfs/
    Asterion_Employee_Handbook.pdf
frontend/
  app/
    page.js                           Handbook Q&A page
    evaluation/page.js                Results dashboard page
  components/                         Ask panel, charts, evaluation dashboard
  lib/experiments.js                  Recorded metrics shown in the dashboard
  public/document/                    Handbook PDF shown in the UI
```

## Technology

Python, FastAPI, PyMuPDF, Gemini embeddings, Qdrant, LangChain, Groq, DeepEval, Next.js, React, and Recharts.
#
