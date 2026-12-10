/**
 * Tests for the Zomato CSV ETL loader: parsing, validation and table loading.
 */

import { describe, expect, it } from 'vitest';
import { writeFileSync, unlinkSync } from 'node:fs';
import {
  parseCsvLine, parseRestaurantRow, readRestaurantsCsv, loadDataIntoEngine,
  DataValidationError,
} from '../server/etl/load-data.ts';
import { HiveEngine } from '../server/hql/engine.ts';
import { runMigrations } from '../server/migrations/runner.ts';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'server', 'migrations');
const DATA_CSV = join(here, '..', 'data', 'zomato_restaurants.csv');

function freshEngine(): HiveEngine {
  const engine = new HiveEngine();
  runMigrations(engine, migrationsDir);
  return engine;
}

describe('CSV line parsing', () => {
  it('parses plain comma separated lines', () => {
    expect(parseCsvLine('a,b,c')).toEqual(['a', 'b', 'c']);
  });

  it('handles quoted fields with commas and escaped quotes', () => {
    const fields = parseCsvLine('"x, y","say ""hi""","plain"');
    expect(fields).toEqual(['x, y', 'say "hi"', 'plain']);
  });

  it('handles empty trailing fields', () => {
    expect(parseCsvLine('a,b,')).toEqual(['a', 'b', '']);
  });
});

describe('row validation', () => {
  it('parses a valid row', () => {
    const row = parseRestaurantRow([
      '1', '#FeelTheROLL', 'Quick Bites', '3.4', '7', '200', 'No', 'No',
      'Fast Food', 'Bellandur', 'Bellandur',
    ]);
    expect(row).toMatchObject({
      id: '1',
      restaurant_name: '#FeelTheROLL',
      rating: 3.4,
      num_ratings: 7,
      avg_cost_for_two: 200,
      online_order: 'No',
      area: 'Bellandur',
    });
  });

  it('rejects invalid ratings', () => {
    expect(() => parseRestaurantRow([
      '1', 'Name', 'Cafe', '9.5', '1', '100', 'No', 'No', 'Cafe', 'A', 'A',
    ])).toThrow(DataValidationError);
    expect(() => parseRestaurantRow([
      '1', 'Name', 'Cafe', 'abc', '1', '100', 'No', 'No', 'Cafe', 'A', 'A',
    ])).toThrow(/invalid rating/);
  });

  it('rejects negative costs', () => {
    expect(() => parseRestaurantRow([
      '1', 'Name', 'Cafe', '3.0', '1', '-5', 'No', 'No', 'Cafe', 'A', 'A',
    ])).toThrow(/invalid avg_cost/);
  });

  it('rejects non-integer rating counts', () => {
    expect(() => parseRestaurantRow([
      '1', 'Name', 'Cafe', '3.0', '2.5', '100', 'No', 'No', 'Cafe', 'A', 'A',
    ])).toThrow(/invalid num_ratings/);
  });

  it('rejects rows with too few fields', () => {
    expect(() => parseRestaurantRow(['1', 'Name'])).toThrow(DataValidationError);
  });
});

describe('CSV file reading', () => {
  it('loads the real dataset and validates every row', () => {
    const rows = readRestaurantsCsv(DATA_CSV);
    expect(rows.length).toBe(7105);
    expect(rows.every((r) => r.id && r.restaurant_name.trim())).toBe(true);
    expect(rows.every((r) => r.rating >= 0 && r.rating <= 5)).toBe(true);
    expect(rows.every((r) => Number.isInteger(r.num_ratings) && r.num_ratings >= 0)).toBe(true);
  });

  it('reads a small fixture CSV correctly', () => {
    const fixture = [
      '"Unnamed: 0","restaurant name","restaurant type","rate (out of 5)","num of ratings","avg cost (two people)","online_order","table booking","cuisines type","","area","local address"',
      '"0","#FeelTheROLL","Quick Bites","3.4","7","200","No","No","Fast Food","0","Bellandur","Bellandur"',
      '"1","#L-81 Cafe","Quick Bites","3.9","48","400","Yes","No","Fast Food, Beverages","1","Byresandra,Tavarekere,Madiwala","HSR"',
    ].join('\n');
    const file = join(here, 'fixture-zomato.csv');
    writeFileSync(file, fixture);
    try {
      const rows = readRestaurantsCsv(file);
      expect(rows).toHaveLength(2);
      expect(rows[1].restaurant_name).toBe('#L-81 Cafe');
      expect(rows[1].area).toBe('Byresandra,Tavarekere,Madiwala');
    } finally {
      unlinkSync(file);
    }
  });
});

describe('loading into the engine', () => {
  it('populates restaurants, exploded cuisines and the stats mart', async () => {
    const engine = freshEngine();
    const rows = readRestaurantsCsv(DATA_CSV).slice(0, 50);
    await loadDataIntoEngine(engine, rows);

    const count = Number((await engine.execute('SELECT COUNT(*) AS n FROM restaurants'))?.rows[0]?.[0]);
    expect(count).toBe(50);

    const cuisineRows = Number((await engine.execute('SELECT COUNT(*) AS n FROM restaurant_cuisines'))?.rows[0]?.[0]);
    expect(cuisineRows).toBeGreaterThan(50);

    const stats = await engine.execute('SELECT cuisine, restaurant_count FROM cuisine_stats ORDER BY restaurant_count DESC LIMIT 3');
    expect(stats?.rows.length).toBe(3);
    // North Indian is the top cuisine in the real dataset.
    expect(stats?.rows[0]?.[0]).toBe('North Indian');
  });

  it('is idempotent across repeated loads', async () => {
    const engine = freshEngine();
    const rows = readRestaurantsCsv(DATA_CSV).slice(0, 10);
    await loadDataIntoEngine(engine, rows);
    await loadDataIntoEngine(engine, rows);
    const count = Number((await engine.execute('SELECT COUNT(*) AS n FROM restaurants'))?.rows[0]?.[0]);
    expect(count).toBe(10);
  });

  it('averages rating and cost per cuisine correctly', async () => {
    const engine = freshEngine();
    await loadDataIntoEngine(engine, [
      {
        id: '1', restaurant_name: 'A', restaurant_type: 'Cafe', rating: 4.0,
        num_ratings: 5, avg_cost_for_two: 100, online_order: 'Yes', table_booking: 'No',
        cuisines: 'Cafe, Beverages', area: 'X', local_address: 'X',
      },
      {
        id: '2', restaurant_name: 'B', restaurant_type: 'Cafe', rating: 2.0,
        num_ratings: 3, avg_cost_for_two: 300, online_order: 'No', table_booking: 'No',
        cuisines: 'Cafe', area: 'Y', local_address: 'Y',
      },
    ]);
    const stats = await engine.execute('SELECT avg_rating, avg_cost_for_two FROM cuisine_stats WHERE cuisine = \'Cafe\'');
    expect(stats?.rows).toEqual([[3.0, 200]]);
  });
});
