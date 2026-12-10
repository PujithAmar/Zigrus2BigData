/**
 * Tests for the local in-process HQL engine.
 * These validate the lexer, parser and evaluator against known-good HQL,
 * using the same statements the production Hive deployment runs.
 */

import { describe, expect, it } from 'vitest';
import { HiveEngine } from '../server/hql/engine.ts';
import { runMigrations } from '../server/migrations/runner.ts';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'server', 'migrations');

/** Boot an engine with the real schema migrations applied. */
function freshEngine(): HiveEngine {
  const engine = new HiveEngine();
  runMigrations(engine, migrationsDir);
  return engine;
}

describe('HQL engine: schema', () => {
  it('applies migrations and creates all tables', async () => {
    const engine = freshEngine();
    expect(engine.table('restaurants')).toBeDefined();
    expect(engine.table('restaurant_cuisines')).toBeDefined();
    expect(engine.table('cuisine_stats')).toBeDefined();
    expect(engine.table('schema_migrations')).toBeDefined();
  });

  it('records applied migrations in the ledger', async () => {
    const engine = freshEngine();
    const result = await engine.execute('SELECT version, name FROM schema_migrations');
    expect(result?.rows).toEqual([['0001', 'create_zomato_tables']]);
  });

  it('does not re-apply an already applied migration', async () => {
    const engine = freshEngine();
    const again = runMigrations(engine, migrationsDir);
    expect(again).toEqual([]);
  });

  it('SHOW TABLES lists the created tables', async () => {
    const engine = freshEngine();
    const result = await engine.execute('SHOW TABLES');
    const names = result?.rows.map((r) => r[0]).sort();
    expect(names).toEqual([
      'cuisine_stats', 'restaurant_cuisines', 'restaurants', 'schema_migrations',
    ]);
  });
});

describe('HQL engine: DDL', () => {
  it('CREATE TABLE IF NOT EXISTS is idempotent', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE IF NOT EXISTS tmp_test (id INT, name STRING)');
    await engine.execute('CREATE TABLE IF NOT EXISTS tmp_test (id INT, name STRING)');
    const result = await engine.execute('DESCRIBE tmp_test');
    expect(result?.rows).toEqual([['id', 'INT'], ['name', 'STRING']]);
  });

  it('CREATE TABLE without IF NOT EXISTS fails on duplicate', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE dup_test (id INT)');
    await expect(engine.execute('CREATE TABLE dup_test (id INT)')).rejects.toThrow(/already exists/);
  });
});

describe('HQL engine: select and projection', () => {
  it('runs a simple count', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id');
    const result = await engine.execute('SELECT COUNT(*) AS n FROM restaurants');
    expect(result?.columns).toEqual(['n']);
    expect(result?.rows).toEqual([[1]]);
  });

  it('projects columns with aliases', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, \'Tasty\' AS restaurant_name');
    const result = await engine.execute('SELECT restaurant_name AS name, id FROM restaurants LIMIT 5');
    expect(result?.columns).toEqual(['name', 'id']);
    expect(result?.rows).toEqual([['Tasty', 1]]);
  });

  it('supports SELECT * expansion', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE star_test (a STRING, b INT)');
    await engine.execute('INSERT OVERWRITE TABLE star_test SELECT \'x\', 2');
    const result = await engine.execute('SELECT * FROM star_test');
    expect(result?.columns).toEqual(['a', 'b']);
    expect(result?.rows).toEqual([['x', 2]]);
  });

  it('applies WHERE with comparisons', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, 4.5 AS rating, \'Yes\' AS online_order');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id, 2.0 AS rating, \'No\' AS online_order');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 3 AS id, 3.0 AS rating, \'Yes\' AS online_order');

    const high = await engine.execute('SELECT id FROM restaurants WHERE rating >= 3.0 ORDER BY id');
    expect(high?.rows).toEqual([[1], [3]]);

    const yes = await engine.execute('SELECT id FROM restaurants WHERE online_order = \'Yes\' ORDER BY id');
    expect(yes?.rows).toEqual([[1], [3]]);
  });

  it('supports AND / OR / NOT', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, 4.0 AS rating, \'Yes\' AS online_order');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id, 2.0 AS rating, \'Yes\' AS online_order');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 3 AS id, 4.0 AS rating, \'No\' AS online_order');

    const r = await engine.execute('SELECT id FROM restaurants WHERE (rating >= 3 AND online_order = \'Yes\') OR rating < 1 ORDER BY id');
    expect(r?.rows).toEqual([[1]]);

    const not = await engine.execute('SELECT id FROM restaurants WHERE NOT online_order = \'Yes\' ORDER BY id');
    expect(not?.rows).toEqual([[3]]);
  });

  it('supports IN, LIKE and BETWEEN', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE filter_test (id INT, cuisines STRING, cost INT)');
    await engine.execute('INSERT INTO TABLE filter_test SELECT 1, \'North Indian, Chinese\', 500');
    await engine.execute('INSERT INTO TABLE filter_test SELECT 2, \'South Indian\', 1500');
    await engine.execute('INSERT INTO TABLE filter_test SELECT 3, \'Fast Food\', 300');

    const inResult = await engine.execute('SELECT id FROM filter_test WHERE cuisines IN (\'South Indian\', \'Fast Food\') ORDER BY id');
    expect(inResult?.rows).toEqual([[2], [3]]);

    const likeResult = await engine.execute('SELECT id FROM filter_test WHERE cuisines LIKE \'%Indian%\' ORDER BY id');
    expect(likeResult?.rows).toEqual([[1], [2]]);

    const between = await engine.execute('SELECT id FROM filter_test WHERE cost BETWEEN 400 AND 1600 ORDER BY id');
    expect(between?.rows).toEqual([[1], [2]]);
  });

  it('supports CASE WHEN expressions', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, 4.2 AS rating');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id, 3.1 AS rating');
    const result = await engine.execute(`
      SELECT id, CASE WHEN rating >= 4 THEN 'high' ELSE 'low' END AS band
      FROM restaurants ORDER BY id
    `);
    expect(result?.columns).toEqual(['id', 'band']);
    expect(result?.rows).toEqual([[1, 'high'], [2, 'low']]);
  });

  it('supports scalar functions ROUND, UPPER, LOWER, TRIM', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE fn_test (id INT, rating DOUBLE, name STRING)');
    await engine.execute('INSERT INTO TABLE fn_test SELECT 1, 3.4567, \'  Mixed Case  \'');
    const result = await engine.execute(`
      SELECT ROUND(rating, 2) AS r, UPPER(name) AS u, LOWER(name) AS l, TRIM(name) AS t FROM fn_test
    `);
    expect(result?.rows).toEqual([[3.46, '  MIXED CASE  ', '  mixed case  ', 'Mixed Case']]);
  });
});

describe('HQL engine: aggregation', () => {
  it('computes COUNT, AVG, SUM, MIN, MAX with GROUP BY', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, \'A\' AS area, 4.0 AS rating');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id, \'A\' AS area, 3.0 AS rating');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 3 AS id, \'B\' AS area, 2.0 AS rating');

    const result = await engine.execute(`
      SELECT area, COUNT(*) AS n, ROUND(AVG(rating), 2) AS avg_r, MIN(rating) AS mn, MAX(rating) AS mx
      FROM restaurants GROUP BY area ORDER BY area
    `);
    expect(result?.columns).toEqual(['area', 'n', 'avg_r', 'mn', 'mx']);
    expect(result?.rows).toEqual([
      ['A', 2, 3.5, 3, 4],
      ['B', 1, 2, 2, 2],
    ]);
  });

  it('supports COUNT(DISTINCT col)', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE distinct_test (id INT, cuisine STRING)');
    await engine.execute('INSERT INTO TABLE distinct_test SELECT 1, \'North Indian\'');
    await engine.execute('INSERT INTO TABLE distinct_test SELECT 2, \'North Indian\'');
    await engine.execute('INSERT INTO TABLE distinct_test SELECT 3, \'Chinese\'');

    const result = await engine.execute('SELECT COUNT(DISTINCT cuisine) AS distinct_cuisines FROM distinct_test');
    expect(result?.rows).toEqual([[2]]);
  });

  it('supports HAVING on aggregate results', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, \'A\' AS area, 5 AS cost');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id, \'A\' AS area, 5 AS cost');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 3 AS id, \'B\' AS area, 5 AS cost');

    const result = await engine.execute(`
      SELECT area, COUNT(*) AS n FROM restaurants GROUP BY area HAVING COUNT(*) > 1 ORDER BY area
    `);
    expect(result?.rows).toEqual([['A', 2]]);
  });

  it('applies ORDER BY and LIMIT to aggregate output', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE order_test (id INT, cost INT)');
    for (let i = 1; i <= 5; i++) {
      await engine.execute(`INSERT INTO TABLE order_test SELECT ${i}, ${i * 10}`);
    }
    const result = await engine.execute('SELECT id, cost FROM order_test ORDER BY cost DESC LIMIT 2');
    expect(result?.rows).toEqual([[5, 50], [4, 40]]);
  });

  it('supports DISTINCT', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id, \'A\' AS area');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id, \'A\' AS area');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 3 AS id, \'B\' AS area');

    const result = await engine.execute('SELECT DISTINCT area FROM restaurants ORDER BY area');
    expect(result?.rows).toEqual([['A'], ['B']]);
  });
});

describe('HQL engine: DML', () => {
  it('INSERT OVERWRITE replaces table contents', async () => {
    const engine = freshEngine();
    await engine.execute('CREATE TABLE ow_test (a INT, b INT)');
    await engine.execute('INSERT OVERWRITE TABLE ow_test SELECT 1, 2');
    await engine.execute('INSERT OVERWRITE TABLE ow_test SELECT 3, 4');
    const result = await engine.execute('SELECT * FROM ow_test');
    expect(result?.rows).toEqual([[3, 4]]);
  });

  it('INSERT (append) keeps existing rows', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT OVERWRITE TABLE restaurants SELECT 1 AS id');
    await engine.execute('INSERT INTO TABLE restaurants SELECT 2 AS id');
    const result = await engine.execute('SELECT id FROM restaurants ORDER BY id');
    expect(result?.rows).toEqual([[1], [2]]);
  });

  it('a constant-only SELECT returns one row', async () => {
    const engine = freshEngine();
    const result = await engine.execute('SELECT \'zigrus\' AS name, 42 AS n');
    expect(result?.rows).toEqual([['zigrus', 42]]);
  });
});

describe('HQL engine: error handling', () => {
  it('reports unknown tables', async () => {
    const engine = freshEngine();
    await expect(engine.execute('SELECT * FROM nope_table')).rejects.toThrow(/not found/);
  });

  it('reports unknown columns', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT OVERWRITE TABLE restaurants SELECT 1 AS id');
    await expect(engine.execute('SELECT missing_col FROM restaurants')).rejects.toThrow(/not found/);
  });

  it('reports syntax errors with position info', async () => {
    const engine = freshEngine();
    await expect(engine.execute('SELECT FROM restaurants')).rejects.toThrow(/parse error|expected/i);
  });

  it('reports unknown functions', async () => {
    const engine = freshEngine();
    await engine.execute('INSERT INTO TABLE restaurants SELECT 1 AS id');
    await expect(engine.execute('SELECT mystery_fn(1) FROM restaurants')).rejects.toThrow(/unknown function/);
  });
});
