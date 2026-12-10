/**
 * CLI: load the Zomato dataset into a fresh engine and print a summary.
 *
 *   pnpm load:data
 *
 * Optional env:
 *   DATA_CSV - path to the Zomato CSV export (default data/zomato_restaurants.csv)
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HiveEngine } from '../hql/engine.ts';
import { runMigrations } from '../migrations/runner.ts';
import { loadDataIntoEngine, readRestaurantsCsv } from '../etl/load-data.ts';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'migrations');
const dataCsv = process.env.DATA_CSV
  ?? join(here, '..', '..', 'data', 'zomato_restaurants.csv');

const engine = new HiveEngine();
runMigrations(engine, migrationsDir);

const rows = readRestaurantsCsv(dataCsv);
await loadDataIntoEngine(engine, rows);

const count = async (table: string) =>
  Number((await engine.execute(`SELECT COUNT(*) AS n FROM ${table}`))?.rows[0]?.[0] ?? 0);

console.log('Load complete.');
console.log(`  source:   ${dataCsv}`);
console.log(`  rows:     ${rows.length}`);
console.log(`  restaurants:      ${await count('restaurants')}`);
console.log(`  cuisine rows:     ${await count('restaurant_cuisines')}`);
console.log(`  distinct cuisines: ${await count('cuisine_stats')}`);
