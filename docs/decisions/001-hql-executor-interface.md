# ADR-001: HqlExecutor interface with two implementations

**Status:** Accepted

## Context

Zigrus needs to run the same HQL queries against two execution targets:

1. A **real Hive cluster** (HiveServer2) in the Docker production stack.
2. An **in-process HQL-compatible engine** for local development and tests (Docker is
   unavailable in the build sandbox, and tests must run without a cluster).

The API layer, query templates, and migrations should be identical in both modes so that
behavior is consistent and tests validate the real query strings.

## Decision

Define a single `HqlExecutor` interface with one async method:

```ts
interface HqlExecutor {
  execute(hql: string): Promise<ResultSet | undefined>;
  database: string;
}
```

Two implementations:

- **`HiveEngine`** — parses and evaluates HQL in-process against an in-memory table store.
  Supports the full HQL subset the project needs (SELECT with WHERE/GROUP BY/HAVING/ORDER BY/
  LIMIT/DISTINCT, INSERT OVERWRITE/INTO, CREATE TABLE, SHOW TABLES, DESCRIBE, scalar and
  aggregate functions). Used in `local` mode and by all tests.
- **`BeekeeperExecutor`** — shells out to the `beekeeper` CLI to connect to a real HiveServer2,
  parses the TSV output. Used in `hive` mode.

`createExecutor(mode, config)` selects the implementation based on `HIVE_MODE`.

## Consequences

- **Positive:** The API and migrations are mode-agnostic. Tests run the same HQL strings that
  production runs. No code duplication in the API layer.
- **Positive:** The local engine acts as a living specification of the HQL subset — if a query
  works locally, the same string works on Hive.
- **Negative:** The local engine is a mock; it does not implement every Hive feature. Queries
  that use unsupported syntax will fail locally but may work on real Hive. This is acceptable
  because all project queries are validated against the local engine first.
- **Negative:** `BeekeeperExecutor` depends on the beekeeper CLI being installed in the Docker
  image, which adds to the container size.
