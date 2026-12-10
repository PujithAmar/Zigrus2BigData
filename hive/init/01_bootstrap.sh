#!/usr/bin/env bash
# Runs on the HiveServer2 container at startup.
# Applies the same numbered HQL migrations the local engine applies, so the
# cluster schema is identical to the local one.
set -euo pipefail

MIGRATIONS_DIR=/opt/hive/migrations

echo "[hive-init] applying migrations from ${MIGRATIONS_DIR}"

for file in $(ls "${MIGRATIONS_DIR}"/*.hql | sort); do
  echo "[hive-init] applying $(basename "$file")"
  # beekeeper executes each statement; split on ';' at the shell level.
  # The migration files use ';' as statement separators, so pass them whole.
  beekeeper -f "$file" > /dev/null
done

echo "[hive-init] schema ready"
