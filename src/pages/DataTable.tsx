/**
 * Restaurant data view: the full listing served by the API, with search
 * filtering applied client side over the loaded rows.
 */

import { useMemo, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { useRowObjects } from '../hooks/useAnalytics.ts';
import { LoadingState, ErrorState, EmptyState } from '../components/StatePanel.tsx';
import type { Cell } from '../api/client.ts';

export default function DataTable() {
  const restaurants = useRowObjects('/api/restaurants');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!restaurants.data) return [];
    const needle = search.trim().toLowerCase();
    if (!needle) return restaurants.data;
    return restaurants.data.filter((row) =>
      [row.restaurant_name, row.area, row.restaurant_type, row.cuisines, String(row.id)]
        .some((value) => String(value ?? '').toLowerCase().includes(needle)),
    );
  }, [restaurants.data, search]);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="heading-3">Restaurant data</h1>
        <p className="body-3 text-ink-muted max-w-2xl">
          The loaded restaurants table with rating, ratings count, cost and ordering options.
          Search filters the rows shown below.
        </p>
      </header>

      <div className="surface p-4">
        <div className="relative">
          <MagnifyingGlass
            size={18}
            weight="bold"
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-subtle"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, area, type or cuisine"
            className="w-full rounded-lg bg-bg border border-line pl-10 pr-3 py-2.5 body-3 focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
            aria-label="Search restaurants"
          />
        </div>
      </div>

      <div className="surface p-4">
        {restaurants.loading ? (
          <LoadingState label="Loading restaurants" />
        ) : restaurants.error ? (
          <ErrorState message={restaurants.error} onRetry={restaurants.retry} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No restaurants match your search"
            hint="Try a different name, area or cuisine."
          />
        ) : (
          <>
            <p className="caption-5 text-ink-subtle mb-4">
              {filtered.length} of {restaurants.data?.length ?? 0} restaurants
            </p>
            <div className="overflow-x-auto surface-inner">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="text-left px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Restaurant</th>
                    <th className="text-left px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Area</th>
                    <th className="text-left px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Type</th>
                    <th className="text-left px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Cuisines</th>
                    <th className="text-right px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Rating</th>
                    <th className="text-right px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Ratings</th>
                    <th className="text-right px-3 py-2 caption-3 text-ink-subtle whitespace-nowrap">Cost (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={String(row.id)} className="border-b border-line/60 last:border-0">
                      <td className="px-3 py-2 body-5 whitespace-nowrap">{String(row.restaurant_name)}</td>
                      <td className="px-3 py-2 body-6 whitespace-nowrap">{String(row.area)}</td>
                      <td className="px-3 py-2 body-6 whitespace-nowrap">{String(row.restaurant_type)}</td>
                      <td className="px-3 py-2 body-6 whitespace-nowrap max-w-64 truncate">{String(row.cuisines)}</td>
                      <td className="px-3 py-2 body-6 text-right text-brand whitespace-nowrap">{fmtRating(row.rating)}</td>
                      <td className="px-3 py-2 body-6 text-right whitespace-nowrap">{fmtCount(row.num_ratings)}</td>
                      <td className="px-3 py-2 body-6 text-right whitespace-nowrap">{fmtCost(row.avg_cost_for_two)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function fmtRating(v: Cell): string {
  const n = Number(v);
  return Number.isFinite(n) ? n.toFixed(1) : '—';
}

function fmtCount(v: Cell): string {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : '—';
}

function fmtCost(v: Cell): string {
  const n = Number(v);
  return Number.isFinite(n) ? n.toLocaleString('en-IN') : '—';
}
