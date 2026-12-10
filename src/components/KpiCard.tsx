import type { ReactNode } from 'react';
import type { Icon } from '@phosphor-icons/react';

/** KPI stat card: icon, label, value, optional delta/hint line. */
export function KpiCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: Icon;
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <article className="surface p-6 flex flex-col gap-3 rise-in">
      <div className="flex items-center gap-2">
        <Icon size={20} weight="duotone" className="text-brand" aria-hidden="true" />
        <p className="caption-3 text-ink-subtle">{label}</p>
      </div>
      <p className="heading-4">{value}</p>
      {hint && <p className="caption-2 text-ink-muted">{hint}</p>}
    </article>
  );
}
