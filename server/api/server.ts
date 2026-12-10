/**
 * HTTP API server.
 *
 * Every endpoint validates its input, checks auth (API key from the
 * API_KEY env var; endpoints are open only when the variable is unset),
 * and returns structured JSON errors. Routes:
 *   GET  /api/health            - liveness + engine info
 *   GET  /api/overview          - KPI summary
 *   GET  /api/cuisines          - top cuisines
 *   GET  /api/cuisines/best     - best rated cuisines
 *   GET  /api/areas             - area counts
 *   GET  /api/types             - restaurant type stats
 *   GET  /api/rating-bands      - rating distribution
 *   GET  /api/cost-bands        - cost distribution
 *   GET  /api/order-modes       - online order / table booking adoption
 *   GET  /api/top-restaurants   - top rated restaurants
 *   GET  /api/restaurants       - full listing
 *   GET  /api/queries/templates - query console templates
 *   POST /api/query             - run arbitrary HQL
 */

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { HqlExecutor } from '../hql/engine.ts';
import {
  OVERVIEW_HQL, TOP_CUISINES_HQL, BEST_CUISINES_HQL, AREA_COUNTS_HQL,
  TYPE_STATS_HQL, RATING_BANDS_HQL, COST_BANDS_HQL, ORDER_MODE_HQL,
  TOP_RESTAURANTS_HQL, RESTAURANT_LIST_HQL, QUERY_TEMPLATES,
} from '../queries.ts';
import type { ResultSet } from '../../shared/types.ts';

export interface ApiErrorBody {
  error: string;
  details?: string;
}

export class HttpError extends Error {
  status: number;
  details?: string;

  constructor(status: number, message: string, details?: string) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

// ---------- Auth ----------

export interface AuthConfig {
  /** When set, all /api routes require this exact key. */
  apiKey: string | undefined;
}

export function checkAuth(config: AuthConfig, req: IncomingMessage): void {
  if (!config.apiKey) return; // auth disabled locally
  const header = req.headers['x-api-key'];
  const provided = Array.isArray(header) ? header[0] : header;
  if (provided !== config.apiKey) {
    throw new HttpError(401, 'Unauthorized', 'A valid X-API-Key header is required');
  }
}

// ---------- Input validation ----------

const MAX_QUERY_LENGTH = 4000;
const MAX_RESULT_ROWS = 500;

export function validateQuery(raw: unknown): string {
  if (typeof raw !== 'string') {
    throw new HttpError(400, 'Invalid request', 'query must be a string');
  }
  const query = raw.trim();
  if (!query) {
    throw new HttpError(400, 'Invalid request', 'query must not be empty');
  }
  if (query.length > MAX_QUERY_LENGTH) {
    throw new HttpError(400, 'Invalid request', `query must be at most ${MAX_QUERY_LENGTH} characters`);
  }
  return query;
}

// ---------- Response helpers ----------

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk: Buffer) => {
      body += chunk.toString('utf8');
      if (body.length > 100_000) {
        reject(new HttpError(413, 'Payload too large', 'request body exceeds 100 KB'));
        req.destroy();
      }
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function resultSetToJson(result: ResultSet | undefined): unknown {
  if (!result) return { columns: [], rows: [] };
  return {
    columns: result.columns,
    rows: result.rows.slice(0, MAX_RESULT_ROWS),
    truncated: result.rows.length > MAX_RESULT_ROWS,
    rowCount: result.rows.length,
  };
}

// ---------- Router ----------

export interface ApiDeps {
  engine: HqlExecutor;
  auth: AuthConfig;
}

export async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
  deps: ApiDeps,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '') || '/';

  try {
    if (!path.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Not found', details: `unknown route ${path}` });
      return;
    }

    checkAuth(deps.auth, req);

    const method = (req.method ?? 'GET').toUpperCase();

    if (path === '/api/health' && method === 'GET') {
      sendJson(res, 200, {
        status: 'ok',
        engine: 'local-hql',
        database: deps.engine.database,
        tables: ['restaurants', 'restaurant_cuisines', 'cuisine_stats', 'schema_migrations'],
      });
      return;
    }

    // Read-only analytics endpoints
    const readOnlyRoutes: Record<string, string> = {
      '/api/overview': OVERVIEW_HQL,
      '/api/cuisines': TOP_CUISINES_HQL,
      '/api/cuisines/best': BEST_CUISINES_HQL,
      '/api/areas': AREA_COUNTS_HQL,
      '/api/types': TYPE_STATS_HQL,
      '/api/rating-bands': RATING_BANDS_HQL,
      '/api/cost-bands': COST_BANDS_HQL,
      '/api/order-modes': ORDER_MODE_HQL,
      '/api/top-restaurants': TOP_RESTAURANTS_HQL,
      '/api/restaurants': RESTAURANT_LIST_HQL,
    };

    if (method === 'GET' && path in readOnlyRoutes) {
      const result = await deps.engine.execute(readOnlyRoutes[path]);
      sendJson(res, 200, resultSetToJson(result));
      return;
    }

    if (path === '/api/queries/templates' && method === 'GET') {
      sendJson(res, 200, {
        templates: QUERY_TEMPLATES.map((t) => ({ label: t.label, hql: t.hql })),
      });
      return;
    }

    if (path === '/api/query' && method === 'POST') {
      const body = await readBody(req);
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        throw new HttpError(400, 'Invalid request', 'body must be valid JSON');
      }
      const query = validateQuery(parsed instanceof Object && 'query' in parsed
        ? (parsed as { query?: unknown }).query
        : undefined);
      const result = await deps.engine.execute(query);
      sendJson(res, 200, resultSetToJson(result));
      return;
    }

    sendJson(res, 404, { error: 'Not found', details: `unknown route ${path}` });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.status, { error: err.message, details: err.details } satisfies ApiErrorBody);
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    // Route 404s are handled above; any other error is an execution failure.
    sendJson(res, 500, { error: 'Internal error', details: message } satisfies ApiErrorBody);
  }
}

export function createApiServer(deps: ApiDeps) {
  return createServer((req, res) => {
    handleRequest(req, res, deps).catch(() => {
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal error' });
      } else {
        res.end();
      }
    });
  });
}
