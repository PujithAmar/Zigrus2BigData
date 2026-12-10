import { useState } from 'react';
import { ChartLineUp, Database, Terminal, ChartPie } from '@phosphor-icons/react';
import Dashboard from './pages/Dashboard.tsx';
import QueryConsole from './pages/QueryConsole.tsx';
import DataTable from './pages/DataTable.tsx';

type Tab = 'dashboard' | 'console' | 'data';

const TABS: Array<{ id: Tab; label: string; icon: typeof ChartLineUp }> = [
  { id: 'dashboard', label: 'Overview', icon: ChartLineUp },
  { id: 'console', label: 'Query console', icon: Terminal },
  { id: 'data', label: 'Restaurant data', icon: Database },
];

export default function App() {
  const [tab, setTab] = useState<Tab>('dashboard');

  return (
    <div className="min-h-screen flex flex-col">
      {/* Compact floating navigation (SKILL.md B7 navigation rules) */}
      <header className="sticky top-3 z-20 flex justify-center">
        <nav
          aria-label="Main"
          className="flex items-center gap-1 rounded-2xl border border-line bg-surface/80 p-1 backdrop-blur"
        >
          <div className="flex items-center gap-2 px-4 py-1.5">
            <ChartPie size={20} weight="duotone" className="text-brand" aria-hidden="true" />
            <span className="title-2 text-ink">Zigrus</span>
            <span className="caption-4 text-ink-subtle">Zomato on Hive</span>
          </div>
          <div className="w-px h-6 bg-line" aria-hidden="true" />
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-ghost'}`}
              >
                <Icon size={16} weight={active ? 'fill' : 'regular'} aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </nav>
      </header>

      <main id="main" className="flex-1 w-full max-w-7xl mx-auto px-6 py-10">
        {tab === 'dashboard' && <Dashboard />}
        {tab === 'console' && <QueryConsole />}
        {tab === 'data' && <DataTable />}
      </main>

      <footer className="border-t border-line">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4">
          <p className="caption-2 text-ink-subtle">
            Zigrus analyzes Zomato restaurant data with Apache Hive. Figures come straight from the loaded dataset.
          </p>
          <p className="caption-2 text-ink-subtle">Apache Hive · HiveQL · Docker</p>
        </div>
      </footer>
    </div>
  );
}
