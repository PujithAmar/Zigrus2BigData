# Zigrus — Zomato Restaurant Data Analysis using Hive

A Big Data analytics project that analyzes Zomato restaurant data (restaurant info, ratings,
cuisines, pricing, locations, and ordering preferences) with **Apache Hive (HQL over HDFS)**
for trend, comparison, and preference analysis — driving data-backed decisions.

## Live Demo

- **Landing page:** https://zigrus.pujiths.workers.dev/
- **Analytics Dashboard & HiveQL Console:** https://zigrus.pujiths.workers.dev/app.html

## What it does

Zigrus loads a Zomato restaurant dataset into an Hive data warehouse and exposes:

1. **Analytics Dashboard** — KPIs plus eight chart panels covering top cuisines, best-rated
   cuisines, restaurant density by area, restaurant type share, rating bands, cost bands,
   ordering modes, and top-rated restaurants.
2. **HiveQL Query Console** — run ad-hoc HQL statements against the warehouse and inspect the
   result set in a table. A set of pre-built query templates covers the common analyses.
3. **Data Table** — browse the raw restaurant records with a live search filter.

All dashboard panels and the console are powered by the **same HQL templates** that run against
a real Hive cluster in production.

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│  Frontend (Vite + React + TypeScript + Tailwind)        │
│  Dashboard · Query Console · Data Table                 │
└──────────────────────┬──────────────────────────────────┘
                       │ /api/*  (fetch)
┌──────────────────────▼──────────────────────────────────┐
│  API Server (Node/TypeScript, HTTP)                     │
│  Auth (API_KEY) · Validation · Routing                  │
│  Executes HQL via HqlExecutor                            │
└─────────────┬───────────────────────┬───────────────────┘
              │                       │
     ┌────────▼────────┐   ┌────────▼────────────────────┐
     │ HiveEngine      │   │ BeekeeperExecutor           │
     │ (in-process     │   │ (real HiveServer2 via       │
     │  HQL mock)      │   │  beekeeper CLI)            │
     └────────┬────────┘   └────────┬────────────────────┘
              │                     │
     ┌────────▼─────────────────────▼────────────────────┐
     │  Hive on HDFS (Docker: Hadoop + Hive metastore)  │
     │  restaurants · restaurant_cuisines · cuisine_stats │
     └──────────────────────────────────────────────────┘
```

**Two execution modes**, selected by `HIVE_MODE`:

- **`local`** (default) — an in-process HQL-compatible engine (`HiveEngine`) parses and evaluates
  HQL against an in-memory table store. Used for tests and local development without Docker.
- **`hive`** — `BeekeeperExecutor` connects to a real HiveServer2 via the beekeeper CLI and runs
  the same HQL strings against the cluster.

The API, query templates, and migrations are identical in both modes.

## Stack

| Layer        | Technology                                            |
|-------------|------------------------------------------------------|
| Frontend    | Vite, React 19, TypeScript, Tailwind CSS, Recharts, @phosphor-icons/react |
| Backend     | Node.js + TypeScript HTTP API                       |
| Database    | Apache Hive data warehouse (HDFS storage)           |
| Query Lang  | HiveQL (HQL)                                         |
| Orchestration| Docker Compose (Hadoop 3.4.1 + Hive 4.0.0)         |
| Auth        | Environment-based API key (`API_KEY`)                |

## Quick start

### Prerequisites

- Node.js 20+
- pnpm (via `corepack enable`)
- Docker + Docker Compose (for the full Hive stack)

### Local development (no Docker)

```bash
corepack enable
corepack pnpm install
cp .env.example .env          # optional; endpoints are open when API_KEY is unset
corepack pnpm run dev          # starts Vite dev server + API on :8787
```

Open http://localhost:5173 (Vite proxies `/api` to the backend on :8787).

The local server automatically applies Hive schema migrations and loads the CSV dataset from
`data/zomato_restaurants.csv` on startup (idempotent — safe to restart).

### Full Hive stack (Docker)

```bash
docker compose up --build
```

This starts:
- **Hadoop NameNode + DataNode** (HDFS)
- **Hive Metastore + HiveServer2** (Hive 4.0.0)
- **Zigrus API server** (connects to HiveServer2 via beekeeper)

Set `HIVE_MODE=hive` and `HIVE_BEEKEPER_URI` in `.env` to point the API at the cluster.

### Loading data manually

```bash
corepack pnpm run load-data    # loads data/zomato_restaurants.csv into the engine
```

## Project structure

```
.
├── src/                    # Frontend (Vite + React + TS + Tailwind)
│   ├── pages/              # Dashboard, QueryConsole, DataTable
│   ├── components/         # KpiCard, StatePanel
│   ├── hooks/              # useAnalytics (data-fetching)
│   └── api/                # API client
├── server/                 # Backend (TypeScript)
│   ├── hql/                # Lexer, parser, evaluator (local HQL engine)
│   ├── hive/               # BeekeeperExecutor (real HiveServer2)
│   ├── etl/                # CSV loader, cuisine explode, stats rebuild
│   ├── api/                # HTTP API server
│   ├── migrations/         # Hive schema migrations + ledger
│   ├── queries.ts          # HQL analytics templates (single source)
│   └── index.ts            # Entry point: mode selection, startup
├── shared/                 # Shared types
├── data/                   # Dataset (zomato_restaurants.csv)
├── public/fonts/           # Manrope font files
├── docker-compose.yml      # Hadoop + Hive + API
├── Dockerfile
└── hive/init/              # Hive bootstrap scripts
```

## API endpoints

All `/api` routes require an `X-API-Key` header when `API_KEY` is set in the environment. When
unset, endpoints are open for local development.

| Method | Path                    | Description                          |
|--------|-------------------------|--------------------------------------|
| GET    | `/api/health`           | Engine status                        |
| GET    | `/api/overview`         | KPI summary (total, avg rating, etc.)|
| GET    | `/api/cuisines`         | Ranked cuisines by restaurant count  |
| GET    | `/api/cuisines/best`    | Best-rated cuisines                  |
| GET    | `/api/areas`            | Restaurants grouped by area         |
| GET    | `/api/types`            | Restaurant type distribution         |
| GET    | `/api/rating-bands`     | Rating band distribution             |
| GET    | `/api/cost-bands`       | Cost band distribution               |
| GET    | `/api/order-modes`      | Online order / table booking modes   |
| GET    | `/api/top-restaurants`  | Top-rated restaurants                |
| GET    | `/api/restaurants`      | Raw restaurant records               |
| GET    | `/api/queries/templates`| Pre-built HQL templates              |
| POST   | `/api/query`            | Execute an arbitrary HQL statement   |

## Testing

```bash
corepack pnpm run test        # vitest: engine, ETL, API, components
corepack pnpm run typecheck   # tsc across app, server, tests
corepack pnpm run lint        # eslint
```

Test suites:

- `tests/hql-engine.test.ts` — lexer, parser, evaluator (SELECT, WHERE, GROUP BY, HAVING, INSERT, etc.)
- `tests/etl-loader.test.ts` — CSV parsing, row validation, loader idempotency
- `tests/api-server.test.ts` — HTTP routes, validation, API_KEY auth
- `tests/components.test.tsx` — Dashboard, QueryConsole, DataTable (Testing Library)

## Environment variables

See `.env.example` for the full list. Key variables:

| Variable              | Purpose                                        |
|----------------------|------------------------------------------------|
| `PORT`               | API server port (default 8787)                 |
| `HIVE_MODE`          | `local` (in-process) or `hive` (real cluster)  |
| `API_KEY`            | When set, all `/api` routes require this key   |
| `HIVE_BEEKEPER_URI`  | HiveServer2 URI for `hive` mode                |
| `DATA_CSV_PATH`      | Path to the restaurant CSV                      |

## Dataset

The dataset is user-provided (`data/zomato_restaurants.csv`, 7,105 rows) with columns:
`restaurant name`, `restaurant type`, `rate (out of 5)`, `num of ratings`, `avg cost (two people)`,
`online_order`, `table booking`, `cuisines type`, `area`, `local address`.
