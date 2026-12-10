/**
 * Tests for the HTTP API: routing, validation, auth, and query execution.
 */

import { describe, expect, it, beforeEach } from 'vitest';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { handleRequest } from '../server/api/server.ts';
import { HiveEngine } from '../server/hql/engine.ts';
import { runMigrations } from '../server/migrations/runner.ts';
import { loadDataIntoEngine, readRestaurantsCsv } from '../server/etl/load-data.ts';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const migrationsDir = join(here, '..', 'server', 'migrations');
const DATA_CSV = join(here, '..', 'data', 'zomato_restaurants.csv');

interface TestServer {
  base: string;
  close: () => Promise<void>;
}

async function startServer(engine: HiveEngine, apiKey?: string): Promise<TestServer> {
  const server = createServer((req, res) => {
    handleRequest(req, res, { engine, auth: { apiKey } });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

async function api(
  base: string,
  path: string,
  init?: RequestInit,
  apiKey?: string,
): Promise<{ status: number; body: unknown }> {
  const headers = new Headers(init?.headers);
  if (apiKey) headers.set('x-api-key', apiKey);
  const response = await fetch(`${base}${path}`, { ...init, headers });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body };
}

/** Load a small slice of the real dataset for API tests. */
async function seededEngine(): Promise<HiveEngine> {
  const engine = new HiveEngine();
  runMigrations(engine, migrationsDir);
  await loadDataIntoEngine(engine, readRestaurantsCsv(DATA_CSV).slice(0, 200));
  return engine;
}

describe('API: health', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startServer(await seededEngine());
  });

  it('returns engine status', async () => {
    const { status, body } = await api(server.base, '/api/health');
    expect(status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', engine: 'local-hql' });
  });

  it('rejects unknown routes', async () => {
    const { status } = await api(server.base, '/api/does-not-exist');
    expect(status).toBe(404);
  });

  afterEach(async () => {
    await server.close();
  });
});

describe('API: analytics endpoints', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startServer(await seededEngine());
  });

  it('GET /api/overview returns KPIs', async () => {
    const { status, body } = await api(server.base, '/api/overview');
    expect(status).toBe(200);
    const result = body as { columns: string[]; rows: unknown[][] };
    expect(result.columns).toEqual([
      'total_restaurants', 'avg_rating', 'total_ratings', 'avg_cost_for_two',
    ]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0][0]).toBe(200);
  });

  it('GET /api/cuisines returns ranked cuisines', async () => {
    const { status, body } = await api(server.base, '/api/cuisines');
    expect(status).toBe(200);
    const result = body as { columns: string[]; rows: unknown[][] };
    expect(result.columns).toEqual(['cuisine', 'restaurant_count', 'avg_rating']);
    expect(result.rows.length).toBeGreaterThan(0);
  });

  it('GET /api/areas groups by area', async () => {
    const { status, body } = await api(server.base, '/api/areas');
    expect(status).toBe(200);
    const result = body as { rows: unknown[][] };
    expect(result.rows.length).toBeGreaterThan(0);
  });

  it('GET /api/rating-bands returns all five bands', async () => {
    const { status, body } = await api(server.base, '/api/rating-bands');
    expect(status).toBe(200);
    const result = body as { rows: unknown[][] };
    expect([...result.rows.map((r) => r[0])].sort()).toEqual([
      '2.0 - 2.9', '3.0 - 3.4', '3.5 - 3.9', '4.0 and above', 'Under 2.0',
    ]);
  });

  it('GET /api/queries/templates returns the templates', async () => {
    const { status, body } = await api(server.base, '/api/queries/templates');
    expect(status).toBe(200);
    const result = body as { templates: Array<{ label: string; hql: string }> };
    expect(result.templates.length).toBeGreaterThanOrEqual(8);
    expect(result.templates.every((t) => t.hql.length > 0)).toBe(true);
  });

  afterEach(async () => {
    await server.close();
  });
});

describe('API: query endpoint', () => {
  let server: TestServer;
  beforeEach(async () => {
    server = await startServer(await seededEngine());
  });

  it('POST /api/query runs a valid HQL statement', async () => {
    const { status, body } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'SELECT COUNT(*) AS n FROM restaurants' }),
    });
    expect(status).toBe(200);
    expect(body).toMatchObject({ columns: ['n'], rows: [[200]] });
  });

  it('rejects a non-string query', async () => {
    const { status, body } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 12345 }),
    });
    expect(status).toBe(400);
    expect(body).toMatchObject({ error: 'Invalid request' });
  });

  it('rejects an empty query', async () => {
    const { status } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: '   ' }),
    });
    expect(status).toBe(400);
  });

  it('rejects a query that exceeds the length limit', async () => {
    const { status } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'SELECT ' + 'a'.repeat(5000) }),
    });
    expect(status).toBe(400);
  });

  it('rejects malformed JSON', async () => {
    const { status } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    expect(status).toBe(400);
  });

  it('returns a 500 with details for a failing statement', async () => {
    const { status, body } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'SELECT * FROM missing_table' }),
    });
    expect(status).toBe(500);
    expect(body).toMatchObject({ error: 'Internal error' });
  });

  it('GET on /api/query is rejected', async () => {
    const { status } = await api(server.base, '/api/query');
    expect(status).toBe(404);
  });

  afterEach(async () => {
    await server.close();
  });
});

describe('API: auth', () => {
  let server: TestServer;
  const KEY = 'test-secret-key';

  beforeEach(async () => {
    server = await startServer(await seededEngine(), KEY);
  });

  it('blocks requests without an API key', async () => {
    const { status, body } = await api(server.base, '/api/overview');
    expect(status).toBe(401);
    expect(body).toMatchObject({ error: 'Unauthorized' });
  });

  it('blocks requests with a wrong API key', async () => {
    const { status } = await api(server.base, '/api/overview', undefined, 'wrong-key');
    expect(status).toBe(401);
  });

  it('accepts requests with the correct API key', async () => {
    const { status, body } = await api(server.base, '/api/overview', undefined, KEY);
    expect(status).toBe(200);
    expect(body).toMatchObject({ columns: expect.arrayContaining(['total_restaurants']) });
  });

  it('requires auth for the query endpoint too', async () => {
    const { status } = await api(server.base, '/api/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query: 'SELECT 1' }),
    });
    expect(status).toBe(401);
  });

  afterEach(async () => {
    await server.close();
  });
});
