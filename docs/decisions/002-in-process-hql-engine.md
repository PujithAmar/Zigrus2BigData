# ADR-002: In-process HQL engine for local development and tests

**Status:** Accepted

## Context

Docker is unavailable in the build sandbox, so a real Hadoop + Hive cluster cannot run during
development or CI. Tests must validate HQL parsing, evaluation, the ETL pipeline, and the API
without a cluster. The user explicitly chose a **full Docker + Hive production setup with an
in-process HQL-compatible mock so tests pass locally** — not a switch to a different database
engine.

## Decision

Build a complete in-process HQL engine (`HiveEngine`) that:

- Implements a lexer, recursive-descent parser, and evaluator covering the HQL subset the
  project needs.
- Stores tables in memory (rows as objects keyed by lowercase column name).
- Supports the same statement types the migrations and analytics queries use:
  `SELECT` (projection, aliases, star, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT, DISTINCT,
  CASE WHEN, scalar/aggregate functions), `INSERT OVERWRITE`/`INSERT INTO`, `CREATE TABLE`,
  `SHOW TABLES`, `DESCRIBE`.
- Exposes an `async execute(hql)` method matching the `HqlExecutor` interface.

The engine is **not** a general-purpose SQL engine — it implements exactly the HQL dialect the
project's queries and migrations use.

## Consequences

- **Positive:** Tests run in milliseconds with zero external dependencies. The full test suite
  (engine, ETL, API, components) runs without Docker.
- **Positive:** The engine validates query correctness before queries are sent to a real cluster.
- **Negative:** The engine is a subset of Hive. Features like joins, subqueries, window functions,
  and UDFs are not implemented. This is a known limitation; project queries avoid these features.
- **Negative:** The engine's behavior may diverge from real Hive in edge cases (type coercion,
  ordering of NULLs, etc.). The API's `/api/query` endpoint in `local` mode uses the engine, so
  results in local mode are "engine-accurate" rather than "Hive-accurate".
