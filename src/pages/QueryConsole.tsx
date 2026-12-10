/**
 * HiveQL query console: pick a template or write your own HQL, run it
 * through the API, and view the result set as a table.
 */

import { useEffect, useState } from 'react';
import { Play, ArrowCounterClockwise, Warning, Database } from '@phosphor-icons/react';
import {
  fetchQueryTemplates, runQuery, type ResultSetResponse, ApiError,
} from '../api/client.ts';
import { LoadingState } from '../components/StatePanel.tsx';

export default function QueryConsole() {
  const [templates, setTemplates] = useState<Array<{ label: string; hql: string }>>([]);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<ResultSetResponse | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [ranAt, setRanAt] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchQueryTemplates()
      .then((data) => {
        setTemplates(data.templates);
        if (data.templates.length > 0) setQuery(data.templates[0].hql);
      })
      .catch(() => {
        // The console still works with manual queries if templates fail.
      });
  }, []);

  const execute = async (hql: string) => {
    setLoading(true);
    setError(undefined);
    try {
      const response = await runQuery(hql);
      setResult(response);
      setRanAt(new Date().toLocaleTimeString('en-IN'));
    } catch (err) {
      setResult(undefined);
      setError(
        err instanceof ApiError
          ? `${err.message}${err.details ? `: ${err.details}` : ''}`
          : 'The query failed. Check your HQL and try again.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="heading-3">Query console</h1>
        <p className="body-3 text-ink-muted max-w-2xl">
          Run any HiveQL statement from the query templates below or write your own.
          The exact statements run against the same Hive engine that powers the dashboard.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
        {/* Template sidebar */}
        <aside className="surface p-4 flex flex-col gap-2 self-start">
          <p className="caption-3 text-ink-subtle">Templates</p>
          <ul className="flex flex-col gap-1">
            {templates.map((t) => (
              <li key={t.label}>
                <button
                  type="button"
                  onClick={() => setQuery(t.hql)}
                  className="w-full text-left surface-inner px-3 py-2 hover:bg-surface-3 transition-colors duration-300"
                  style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
                >
                  <span className="body-5">{t.label}</span>
                </button>
              </li>
            ))}
            {templates.length === 0 && (
              <li><p className="caption-5 text-ink-subtle">Templates unavailable.</p></li>
            )}
          </ul>
        </aside>

        {/* Editor + run */}
        <div className="flex flex-col gap-4">
          <div className="surface p-4 flex flex-col gap-3">
            <label htmlFor="hql" className="caption-3 text-ink-subtle">
              HiveQL statement
            </label>
            <textarea
              id="hql"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              rows={10}
              spellCheck={false}
              className="w-full rounded-lg bg-bg border border-line p-3 font-mono text-sm text-ink resize-y focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
              placeholder="SELECT * FROM restaurants LIMIT 10"
            />
            <div className="flex items-center justify-between">
              <p className="caption-5 text-ink-subtle">{query.length} characters</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setQuery(''); setResult(undefined); setError(undefined); }}
                  className="btn btn-sm btn-ghost"
                >
                  <ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => execute(query)}
                  disabled={loading || query.trim() === ''}
                  className="btn btn-sm btn-primary"
                >
                  <Play size={16} weight="fill" aria-hidden="true" />
                  {loading ? 'Running' : 'Run query'}
                </button>
              </div>
            </div>
          </div>

          {/* Results */}
          <div className="surface p-4 flex flex-col gap-3 min-h-40">
            <header className="flex items-center justify-between flex-wrap gap-2">
              <p className="title-2 flex items-center gap-2">
                <Database size={18} weight="duotone" className="text-brand" aria-hidden="true" />
                Result
              </p>
              {ranAt && !error && <p className="caption-5 text-ink-subtle">Last run {ranAt}</p>}
            </header>

            {loading ? (
              <LoadingState label="Running your query" />
            ) : error ? (
              <div role="alert" className="surface-raised p-4 flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Warning size={18} weight="duotone" className="text-rose" aria-hidden="true" />
                  <p className="title-3">Query failed</p>
                </div>
                <p className="body-6 text-ink-muted">{error}</p>
              </div>
            ) : result ? (
              result.rows.length === 0 ? (
                <p className="body-6 text-ink-subtle">The query returned no rows.</p>
              ) : (
                <ResultTable result={result} />
              )
            ) : (
              <p className="body-6 text-ink-subtle">Run a query to see its result set here.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ResultTable({ result }: { result: ResultSetResponse }) {
  return (
    <div className="overflow-x-auto surface-inner">
      <table className="w-full text-sm">
        <thead>
          <tr>
            {result.columns.map((col) => (
              <th key={col} className="text-left px-3 py-2 caption-3 text-ink-subtle border-b border-line whitespace-nowrap">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, i) => (
            <tr key={i} className="border-b border-line/60 last:border-0">
              {row.map((cell, j) => (
                <td key={j} className="px-3 py-2 body-6 whitespace-nowrap">
                  {cell === null ? <span className="text-ink-subtle">null</span> : String(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="caption-5 text-ink-subtle px-3 py-2">
        {result.rowCount ?? result.rows.length} row{(result.rowCount ?? result.rows.length) === 1 ? '' : 's'}
        {result.truncated ? ' (truncated to the first 500 rows)' : ''}
      </p>
    </div>
  );
}
