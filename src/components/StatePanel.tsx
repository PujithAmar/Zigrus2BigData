/**
 * Shared panel states: loading skeletons, inline errors with retry, and
 * composed empty views. Never a blank panel, never window.alert (SKILL.md B9).
 */

import type { ReactNode } from 'react';
import { ArrowClockwise, Warning } from '@phosphor-icons/react';

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-live="polite">
      <p className="caption-3 text-ink-subtle">{label}</p>
      <div className="skeleton h-28 w-full" />
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div
          role="alert"
          className="surface-raised p-6 flex flex-col gap-3"
        >
          <div className="flex items-center gap-2">
            <Warning size={20} weight="duotone" className="text-rose" aria-hidden="true" />
            <p className="title-3">Could not load this view</p>
          </div>
          <p className="body-3 text-ink-muted">{message}</p>
          {onRetry && (
            <button type="button" onClick={onRetry} className="btn btn-sm btn-ghost self-start">
              <ArrowClockwise size={16} weight="bold" aria-hidden="true" />
              Try again
            </button>
          )}
        </div>
      );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="surface-raised p-6 flex flex-col gap-2">
      <p className="title-3">{title}</p>
      {hint && <p className="body-6 text-ink-muted">{hint}</p>}
    </div>
  );
}

export function ChartCard({
  title,
  subtitle,
  children,
  loading,
  error,
  onRetry,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  loading?: boolean;
  error?: string;
  onRetry?: () => void;
}) {
  return (
    <section className="surface p-6 flex flex-col gap-4 rise-in">
      <header className="flex flex-col gap-1">
        <h3 className="title-2">{title}</h3>
        {subtitle && <p className="caption-2 text-ink-subtle">{subtitle}</p>}
      </header>
      {loading ? (
        <LoadingState label={`Loading ${title}`} />
      ) : error ? (
        <ErrorState message={error} onRetry={onRetry} />
      ) : (
        children
      )}
    </section>
  );
}
