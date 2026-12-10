/**
 * ETL loader: parses the Zomato CSV export and loads it into the engine.
 *
 * Steps:
 *   1. Parse and validate every CSV row.
 *   2. INSERT the rows into restaurants.
 *   3. Explode cuisines into restaurant_cuisines (one row per restaurant x cuisine).
 *   4. Rebuild the cuisine_stats mart from restaurant_cuisines joined back to
 *      restaurants (in the engine this is a straightforward in-memory
 *      computation; on Hive the equivalent is INSERT OVERWRITE ... SELECT).
 *
 * The same .hql statements are executed against real Hive in Docker, so the
 * production load path is INSERT OVERWRITE TABLE ... SELECT statements.
 */

import { readFileSync } from 'node:fs';
import type { HiveEngine } from '../hql/engine.ts';
import type { Cell } from '../../shared/types.ts';

/** Expected raw CSV columns (from the Zomato export). */
export const RAW_COLUMNS = [
  'index',
  'restaurant name',
  'restaurant type',
  'rate (out of 5)',
  'num of ratings',
  'avg cost (two people)',
  'online_order',
  'table booking',
  'cuisines type',
  'local address',
  'area',
] as const;

/** A parsed, validated restaurant row. */
export interface RestaurantRow {
  id: string;
  restaurant_name: string;
  restaurant_type: string;
  rating: number;
  num_ratings: number;
  avg_cost_for_two: number;
  online_order: string;
  table_booking: string;
  cuisines: string;
  area: string;
  local_address: string;
}

export class DataValidationError extends Error {
  constructor(message: string) {
    super(`data validation error: ${message}`);
    this.name = 'DataValidationError';
  }
}

/** Parse a CSV line honoring double-quote quoting (RFC 4180). */
export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

/** Parse and validate a raw CSV row. Throws DataValidationError on bad data. */
export function parseRestaurantRow(fields: string[]): RestaurantRow {
  if (fields.length < RAW_COLUMNS.length) {
    throw new DataValidationError(`expected ${RAW_COLUMNS.length} fields, got ${fields.length}`);
  }
  const [
    index, name, type, rateRaw, ratingsRaw, costRaw, onlineOrder, tableBooking, cuisines, localAddress, area,
  ] = fields;

  const id = index.trim();
  if (!id) throw new DataValidationError('missing restaurant id');

  const rating = Number(rateRaw);
  if (Number.isNaN(rating) || rating < 0 || rating > 5) {
    throw new DataValidationError(`invalid rating '${rateRaw}' for restaurant '${name}'`);
  }

  const numRatings = Number(ratingsRaw);
  if (!Number.isInteger(numRatings) || numRatings < 0) {
    throw new DataValidationError(`invalid num_ratings '${ratingsRaw}' for restaurant '${name}'`);
  }

  const avgCost = Number(costRaw);
  if (Number.isNaN(avgCost) || avgCost < 0) {
    throw new DataValidationError(`invalid avg_cost '${costRaw}' for restaurant '${name}'`);
  }

  if (!onlineOrder || !tableBooking) {
    throw new DataValidationError(`missing order flags for restaurant '${name}'`);
  }
  if (!name.trim()) throw new DataValidationError(`missing restaurant name for id ${id}`);

  return {
    id,
    restaurant_name: name,
    restaurant_type: type,
    rating,
    num_ratings: numRatings,
    avg_cost_for_two: avgCost,
    online_order: onlineOrder,
    table_booking: tableBooking,
    cuisines,
    area,
    local_address: localAddress,
  };
}

/** Read the whole CSV file into validated restaurant rows. */
export function readRestaurantsCsv(filePath: string): RestaurantRow[] {
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) throw new DataValidationError('CSV file is empty');

  // First line is the header.
  const header = parseCsvLine(lines[0]).map((h) => h.trim());
  // Map raw header names to canonical column order; tolerate extra columns.
  // The dataset's index column arrives as 'Unnamed: 0' (a pandas artifact).
  const HEADER_ALIASES: Record<string, string> = {
    'unnamed: 0': 'index',
  };
  const colIndex = new Map<string, number>();
  header.forEach((h, i) => {
    const canonical = HEADER_ALIASES[h.toLowerCase()] ?? h;
    if (!colIndex.has(canonical)) colIndex.set(canonical, i);
  });

  const required = [...RAW_COLUMNS.filter((c) => c !== 'index')];
  const missing = required.filter((c) => !colIndex.has(c));
  if (missing.length > 0) {
    throw new DataValidationError(`CSV is missing required column(s): ${missing.join(', ')}`);
  }

  const rows: RestaurantRow[] = [];
  const seenIds = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    const fields = parseCsvLine(lines[i]);
    const ordered = RAW_COLUMNS.map((c) => fields[colIndex.get(c) ?? -1] ?? '');
    const row = parseRestaurantRow(ordered);
    if (seenIds.has(row.id)) {
      throw new DataValidationError(`duplicate restaurant id '${row.id}' at line ${i + 1}`);
    }
    seenIds.add(row.id);
    rows.push(row);
  }
  return rows;
}

/** Load all rows into the engine and rebuild derived tables. */
export async function loadDataIntoEngine(engine: HiveEngine, rows: RestaurantRow[]): Promise<void> {
  // Clear existing data (idempotent re-runs).
  await engine.execute('INSERT OVERWRITE TABLE restaurants SELECT * FROM restaurants WHERE 1 = 0');
  await engine.execute('INSERT OVERWRITE TABLE restaurant_cuisines SELECT * FROM restaurant_cuisines WHERE 1 = 0');
  await engine.execute('INSERT OVERWRITE TABLE cuisine_stats SELECT * FROM cuisine_stats WHERE 1 = 0');

  // 1. Master rows.
  const restaurantRows: Record<string, Cell>[] = rows.map((r) => ({
    id: r.id,
    restaurant_name: r.restaurant_name,
    restaurant_type: r.restaurant_type,
    rating: r.rating,
    num_ratings: r.num_ratings,
    avg_cost_for_two: r.avg_cost_for_two,
    online_order: r.online_order,
    table_booking: r.table_booking,
    cuisines: r.cuisines,
    area: r.area,
    local_address: r.local_address,
  }));
  engine.insertRows('restaurants', restaurantRows);

  // 2. Exploded cuisines.
  const cuisineRows: Record<string, Cell>[] = [];
  for (const r of rows) {
    for (const cuisine of r.cuisines.split(',').map((c) => c.trim()).filter(Boolean)) {
      cuisineRows.push({ restaurant_id: r.id, cuisine });
    }
  }
  engine.insertRows('restaurant_cuisines', cuisineRows);

  // 3. Rebuild cuisine_stats mart.
  rebuildCuisineStats(engine);
}

/** Recompute the cuisine_stats mart from restaurant_cuisines x restaurants. */
export function rebuildCuisineStats(engine: HiveEngine): void {
  const cuisineTable = engine.table('restaurant_cuisines');
  const restaurantTable = engine.table('restaurants');
  if (!cuisineTable || !restaurantTable) throw new Error('required tables missing for cuisine_stats rebuild');

  const restaurantById = new Map(restaurantTable.rows.map((r) => [String(r.id), r]));
  const stats = new Map<string, { count: number; ratingSum: number; costSum: number }>();
  for (const row of cuisineTable.rows) {
    const cuisine = String(row.cuisine ?? '');
    const restaurant = restaurantById.get(String(row.restaurant_id));
    if (!restaurant) continue;
    const entry = stats.get(cuisine) ?? { count: 0, ratingSum: 0, costSum: 0 };
    entry.count += 1;
    entry.ratingSum += Number(restaurant.rating ?? 0);
    entry.costSum += Number(restaurant.avg_cost_for_two ?? 0);
    stats.set(cuisine, entry);
  }

  const statRows: Record<string, Cell>[] = [...stats.entries()].map(([cuisine, s]) => ({
    cuisine,
    restaurant_count: s.count,
    avg_rating: Number((s.ratingSum / s.count).toFixed(4)),
    avg_cost_for_two: Number((s.costSum / s.count).toFixed(2)),
  }));
  engine.insertRows('cuisine_stats', statRows);
}
