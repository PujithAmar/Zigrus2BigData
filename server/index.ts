/**
 * Server entry point.
 *
 * Boots the HQL executor (local in-process engine by default, or a real
 * HiveServer2 via beekeeper when HIVE_MODE=hive), applies migrations and
 * loads the Zomato dataset in local mode, then starts the HTTP API.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HiveEngine, createExecutor, type HqlExecutor } from './hql/engine.ts';
import { runMigrations } from './migrations/runner.ts';
import { loadDataIntoEngine, readRestaurantsCsv } from './etl/load-data.ts';
import { createApiServer } from './api/server.ts';
import type { HiveMode } from '../shared/types.ts';

async function main(): Promise<void> {
  const here = dirname(fileURLToPath(import.meta.url));
  const migrationsDir = join(here, 'migrations');

  const DATA_CSV = process.env.DATA_CSV
    ?? join(here, '..', 'data', 'zomato_restaurants.csv');

  const mode: HiveMode = process.env.HIVE_MODE === 'hive' ? 'hive' : 'local';

  let executor: HqlExecutor;
  let engine: HiveEngine | undefined;

  if (mode === 'hive') {
    executor = createExecutor(mode, {
      host: process.env.HIVE_HOST ?? 'hive-server2',
      port: Number(process.env.HIVE_PORT ?? 10000),
      username: process.env.HIVE_USERNAME,
    });
    console.log('[zigrus] Hive execution mode: connecting to HiveServer2');
  } else {
    engine = new HiveEngine();
    executor = engine;

    // 1. Schema migrations
    const applied = runMigrations(engine, migrationsDir);
    console.log(`[zigrus] migrations applied: ${applied.map((m) => m.version).join(', ') || 'none (already up to date)'}`);

    // 2. Data load (idempotent)
    const restaurantsTable = engine.table('restaurants');
    if (!restaurantsTable || restaurantsTable.rows.length === 0) {
      const rows = readRestaurantsCsv(DATA_CSV);
      await loadDataIntoEngine(engine, rows);
      console.log(`[zigrus] loaded ${rows.length} restaurants from ${DATA_CSV}`);
    } else {
      console.log(`[zigrus] data already loaded (${restaurantsTable.rows.length} restaurants), skipping load`);
    }
  }

  // 3. HTTP API
  const port = Number(process.env.PORT ?? 8787);
  const apiKey = process.env.API_KEY;
  const server = createApiServer({
    engine: executor,
    auth: { apiKey: apiKey || undefined },
  });

  server.listen(port, '0.0.0.0', () => {
    console.log(`[zigrus] API listening on http://0.0.0.0:${port} (mode: ${mode})`);
    if (!apiKey) {
      console.warn('[zigrus] API_KEY is not set - API endpoints are open (dev mode only)');
    }
  });
}

main().catch((err) => {
  console.error('[zigrus] fatal startup error:', err);
  process.exit(1);
});
