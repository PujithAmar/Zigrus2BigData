/**
 * Overview dashboard: KPI cards plus the core Zomato analytics panels.
 * All numbers come from the API, which runs the same HQL templates on
 * either the local engine or Hive.
 */

import {
  Storefront, Star, Coin, ChartBar, MapPin, ForkKnife, ArrowDown,
} from '@phosphor-icons/react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  PieChart, Pie, Cell as RechartsCell,
} from 'recharts';
import { KpiCard } from '../components/KpiCard.tsx';
import { ChartCard, ErrorState } from '../components/StatePanel.tsx';
import { useRowObjects } from '../hooks/useAnalytics.ts';
import type { Cell } from '../api/client.ts';

const CHART_COLORS = ['#4cc38a', '#e8b14f', '#5aa9e6', '#b48ae8', '#e0696f', '#7fb8d4', '#c9a063'];

function num(v: Cell, digits = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? Number(n.toFixed(digits)) : 0;
}

export default function Dashboard() {
  const overview = useRowObjects('/api/overview');
  const cuisines = useRowObjects('/api/cuisines');
  const bestCuisine = useRowObjects('/api/cuisines/best');
  const areas = useRowObjects('/api/areas');
  const types = useRowObjects('/api/types');
  const ratingBands = useRowObjects('/api/rating-bands');
  const costBands = useRowObjects('/api/cost-bands');
  const orderModes = useRowObjects('/api/order-modes');
  const topRestaurants = useRowObjects('/api/top-restaurants');

  const kpi = overview.data?.[0];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-2">
        <h1 className="heading-3">Zomato restaurant analytics</h1>
        <p className="body-3 text-ink-muted max-w-2xl">
          Restaurant counts, ratings, cuisines, pricing and ordering patterns across the loaded
          Zomato dataset, queried with HiveQL and visualized here.
        </p>
      </header>

      {/* KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {overview.loading && !kpi ? (
          Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="surface p-6">
              <div className="skeleton h-5 w-24 mb-4" />
              <div className="skeleton h-10 w-32" />
            </div>
          ))
        ) : overview.error ? (
          <div className="col-span-full">
            <ErrorState message={overview.error} onRetry={overview.retry} />
          </div>
        ) : kpi ? (
          <>
            <KpiCard icon={Storefront} label="Restaurants" value={num(kpi.total_restaurants).toLocaleString("en-IN")} hint="In the dataset" />
            <KpiCard
              icon={Star}
              label="Average rating"
              value={num(kpi.avg_rating, 2).toFixed(2)}
              hint={`Across ${num(kpi.total_ratings)} customer ratings`}
            />
            <KpiCard
              icon={Coin}
              label="Average cost for two"
              value={`₹${num(kpi.avg_cost_for_two)}`}
              hint="INR, per restaurant"
            />
            <KpiCard
              icon={ChartBar}
              label="Ratings captured"
              value={num(kpi.total_ratings).toLocaleString('en-IN')}
              hint="Sum of rating counts across restaurants"
            />
          </>
        ) : null}
      </div>

      {/* Cuisine analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Top cuisines"
          subtitle="Ranked by number of restaurants offering each cuisine"
          loading={cuisines.loading}
          error={cuisines.error}
          onRetry={cuisines.retry}
        >
          <CuisineBar data={(cuisines.data ?? []).map((r) => ({ name: String(r.cuisine), count: num(r.restaurant_count) }))} />
        </ChartCard>

        <ChartCard
          title="Best rated cuisines"
          subtitle="Average rating for cuisines with at least five restaurants"
          loading={bestCuisine.loading}
          error={bestCuisine.error}
          onRetry={bestCuisine.retry}
        >
          <CuisineBar data={(bestCuisine.data ?? []).map((r) => ({ name: String(r.cuisine), count: num(r.avg_rating, 2) }))} />
        </ChartCard>
      </div>

      {/* Geography and type */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Restaurants by area"
          subtitle="Bengaluru areas with the most restaurants"
          loading={areas.loading}
          error={areas.error}
          onRetry={areas.retry}
        >
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(areas.data ?? []).map((r) => ({ name: String(r.area), count: num(r.restaurant_count) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#313131" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#9b9b9b', fontSize: 12 }} interval={0} angle={-20} textAnchor="end" height={70} />
                <YAxis tick={{ fill: '#9b9b9b', fontSize: 12 }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#272727' }} />
                <Bar dataKey="count" fill="#5aa9e6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Share by restaurant type"
          subtitle="How the dataset splits across Zomato categories"
          loading={types.loading}
          error={types.error}
          onRetry={types.retry}
        >
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={(types.data ?? []).slice(0, 8).map((r, i) => ({
                    name: String(r.restaurant_type),
                    value: num(r.restaurant_count),
                    color: CHART_COLORS[i % CHART_COLORS.length],
                  }))}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={2}
                >
                  {(types.data ?? []).slice(0, 8).map((_, i) => (
                    <RechartsCell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Rating distribution"
          subtitle="Restaurants grouped into rating bands"
          loading={ratingBands.loading}
          error={ratingBands.error}
          onRetry={ratingBands.retry}
        >
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(ratingBands.data ?? []).map((r) => ({ name: String(r.rating_band), count: num(r.restaurant_count) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#313131" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#9b9b9b', fontSize: 12 }} />
                <YAxis tick={{ fill: '#9b9b9b', fontSize: 12 }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#272727' }} />
                <Bar dataKey="count" fill="#4cc38a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <ChartCard
          title="Cost distribution"
          subtitle="Average cost per two people, in bands"
          loading={costBands.loading}
          error={costBands.error}
          onRetry={costBands.retry}
        >
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(costBands.data ?? []).map((r) => ({ name: String(r.cost_band), count: num(r.restaurant_count) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#313131" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#9b9b9b', fontSize: 12 }} />
                <YAxis tick={{ fill: '#9b9b9b', fontSize: 12 }} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: '#272727' }} />
                <Bar dataKey="count" fill="#e8b14f" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      {/* Ordering adoption + top restaurants */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ChartCard
          title="Online ordering and table booking"
          subtitle="Restaurants by their ordering options"
          loading={orderModes.loading}
          error={orderModes.error}
          onRetry={orderModes.retry}
        >
          <div className="flex flex-col gap-4">
            {(orderModes.data ?? []).map((r) => (
              <div key={`${r.online_order}-${r.table_booking}`} className="surface-inner p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <ForkKnife size={18} weight="duotone" className="text-brand" aria-hidden="true" />
                  <div className="flex flex-col">
                    <p className="body-5">
                      {String(r.online_order)} online order
                      {String(r.table_booking) !== String(r.online_order) && `, ${String(r.table_booking)} table booking`}
                    </p>
                    <p className="caption-5 text-ink-subtle">
                      {String(r.online_order)} online · {String(r.table_booking)} booking
                    </p>
                  </div>
                </div>
                <p className="title-3">{num(r.restaurant_count)}</p>
              </div>
            ))}
            {(orderModes.data ?? []).length === 0 && (
              <p className="body-6 text-ink-subtle">No ordering data available.</p>
            )}
          </div>
        </ChartCard>

        <ChartCard
          title="Top rated restaurants"
          subtitle="Highest rated restaurants with at least ten ratings"
          loading={topRestaurants.loading}
          error={topRestaurants.error}
          onRetry={topRestaurants.retry}
        >
          <ul className="flex flex-col gap-3">
            {(topRestaurants.data ?? []).map((r, i) => (
              <li key={String(r.id)} className="surface-inner p-4 flex items-center gap-4">
                <span className="title-2 text-ink-subtle w-6">{i + 1}</span>
                <div className="flex flex-col min-w-0 flex-1">
                  <p className="body-5 truncate">{String(r.restaurant_name)}</p>
                  <p className="caption-5 text-ink-subtle truncate">
                    <MapPin size={12} weight="bold" className="inline mr-1 align-middle" aria-hidden="true" />
                    {String(r.area)} · {String(r.restaurant_type)}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <p className="title-2 text-brand">{num(r.rating, 1)}</p>
                  <p className="caption-5 text-ink-subtle">{num(r.num_ratings)} ratings · ₹{num(r.avg_cost_for_two)}</p>
                </div>
              </li>
            ))}
            {(topRestaurants.data ?? []).length === 0 && (
              <p className="body-6 text-ink-subtle">No restaurants match this view.</p>
            )}
          </ul>
        </ChartCard>
      </div>

      <p className="caption-2 text-ink-subtle flex items-center gap-1">
        <ArrowDown size={14} weight="bold" aria-hidden="true" />
        Run custom HiveQL in the query console tab.
      </p>
    </div>
  );
}

/** Horizontal bar chart used for cuisine panels. */
function CuisineBar({ data }: { data: Array<{ name: string; count: number }> }) {
  return (
    <div className="h-80">
      <ul className="sr-only" aria-hidden="true">
        {data.map((d) => (
          <li key={d.name}>{d.name}: {d.count}</li>
        ))}
      </ul>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ left: 8, right: 24, top: 8, bottom: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#313131" horizontal={false} />
          <XAxis type="number" tick={{ fill: '#9b9b9b', fontSize: 12 }} />
          <YAxis type="category" dataKey="name" tick={{ fill: '#9b9b9b', fontSize: 12 }} width={110} />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: '#272727' }} />
          <Bar dataKey="count" fill="#4cc38a" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Dark-themed Recharts tooltip. */
function ChartTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string | number;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="surface-raised px-3 py-2 flex flex-col gap-1">
      {label !== undefined && <p className="caption-3 text-ink">{label}</p>}
      {payload.map((entry, i) => (
        <p key={i} className="caption-2 text-ink-muted">
          {entry.name}: <span className="text-ink">{entry.value}</span>
        </p>
      ))}
    </div>
  );
}
