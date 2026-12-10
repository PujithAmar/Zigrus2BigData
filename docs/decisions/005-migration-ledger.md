# ADR-005: Migration files with a ledger (never edit DB by hand)

**Status:** Accepted

## Context

The project requires that every database change go through a migration file — never by hand.
Hive schema changes (CREATE TABLE, etc.) must be reproducible and tracked so that both the local
engine and the real Hive cluster apply the same schema in the same order.

## Decision

- Schema changes live in **numbered `.hql` migration files** under `server/migrations/`
  (e.g. `0001_create_zomato_tables.hql`).
- A migration **runner** (`server/migrations/runner.ts`) reads the files in order, checks a
  `schema_migrations` ledger table, and applies only unapplied migrations.
- Each applied migration is recorded in the `schema_migrations` table with its version, name,
  and timestamp. Re-running the runner is idempotent — already-applied migrations are skipped.
- The runner runs on server startup in `local` mode and in the Docker Hive bootstrap script
  (`hive/init/01_bootstrap.sh`) for the cluster.

## Consequences

- **Positive:** Schema changes are version-controlled, reviewable, and reproducible. The same
  migrations apply to both the local engine and the real cluster.
- **Positive:** Idempotency means restarts and re-runs are safe.
- **Negative:** Migrations are write-only in this project (no down/rollback scripts). Rolling
  back a schema change would require a manual migration. Acceptable for this project's scope,
  where the schema is stable and only additive.
