/**
 * Typed API client for the Zigrus backend.
 *
 * All endpoints return { columns, rows } result sets. The client reads the
 * API key from the VITE_API_KEY build-time env var and sends it as the
 * X-API-Key header when set.
 */

export type Cell = string | number | boolean | null;

export interface ResultSetResponse {
  columns: string[];
  rows: Cell[][];
  truncated?: boolean;
  rowCount?: number;
}

export interface ApiErrorBody {
  error: string;
  details?: string;
}

export class ApiError extends Error {
  status: number;
  details?: string;

  constructor(status: number, message: string, details?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

const API_KEY = import.meta.env.VITE_API_KEY as string | undefined;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set('accept', 'application/json');
  if (API_KEY) headers.set('x-api-key', API_KEY);

  const response = await fetch(path, { ...init, headers });
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(response.status, 'The server returned a malformed response');
  }

  if (!response.ok) {
    const err = (body ?? {}) as Partial<ApiErrorBody>;
    throw new ApiError(response.status, err.error ?? 'Request failed', err.details);
  }
  return body as T;
}

/** Convert a result set into an array of row objects keyed by column. */
export function rowsToObjects(result: ResultSetResponse): Record<string, Cell>[] {
  return result.rows.map((row) => {
    const obj: Record<string, Cell> = {};
    result.columns.forEach((col, i) => {
      obj[col] = row[i];
    });
    return obj;
  });
}

/** Fetch a named analytics endpoint. */
export function fetchAnalytics(path: string): Promise<ResultSetResponse> {
  return request<ResultSetResponse>(path);
}

/** Fetch the query console templates. */
export function fetchQueryTemplates(): Promise<{ templates: Array<{ label: string; hql: string }> }> {
  return request<{ templates: Array<{ label: string; hql: string }> }>('/api/queries/templates');
}

/** Run an arbitrary HQL query. */
export function runQuery(hql: string): Promise<ResultSetResponse> {
  return request<ResultSetResponse>('/api/query', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: hql }),
  });
}

/** Health check used by the app footer. */
export function fetchHealth(): Promise<{ status: string; engine: string; database: string }> {
  return request<{ status: string; engine: string; database: string }>('/api/health');
}
