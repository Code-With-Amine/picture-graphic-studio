import type { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink-muted text-pretty">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Card({
  title,
  description,
  children,
  className = "",
  id,
}: {
  title?: string;
  description?: string;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`rounded-3xl bg-paper-white p-6 ring-1 ring-ink/5 sm:p-7 ${className}`}>
      {title && (
        <div className="mb-5">
          <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
          {description && <p className="mt-1 text-sm leading-relaxed text-ink-muted text-pretty">{description}</p>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl bg-paper-white p-5 ring-1 ring-ink/5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">{label}</p>
      <p className="mt-2 font-display text-3xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function StatusBadge({ tone, children }: { tone: "live" | "draft" | "warn"; children: ReactNode }) {
  const tones = {
    live: "bg-gold/40 text-ink",
    draft: "bg-paper-deep text-ink-soft",
    warn: "bg-blush/40 text-ink",
  };
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${tones[tone]}`}>{children}</span>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error"; children: ReactNode }) {
  const tones = { info: "bg-sky/20", warn: "bg-gold/30", error: "bg-blush/30" };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`rounded-2xl px-5 py-4 text-sm leading-relaxed ${tones[tone]}`}>
      {children}
    </div>
  );
}

/**
 * Stand-in for the part of an admin page that waits for the database. The page
 * header and the sidebar are already on screen when this shows, so moving
 * between admin pages feels immediate instead of freezing on the old page.
 */
export function PanelSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true" className="space-y-4">
        <div className="skeleton h-24 rounded-2xl" />
        <div className="skeleton h-64 rounded-3xl" />
      </div>
    </div>
  );
}

export const inputClass =
  "h-11 w-full rounded-xl border border-paper-line bg-paper px-3.5 text-[15px] outline-none transition placeholder:text-ink-muted/60 focus:border-ink aria-[invalid=true]:border-blush-deep";
export const textareaClass =
  "w-full rounded-xl border border-paper-line bg-paper px-3.5 py-3 text-[15px] leading-relaxed outline-none transition placeholder:text-ink-muted/60 focus:border-ink aria-[invalid=true]:border-blush-deep";

export function Field({
  id,
  label,
  hint,
  error,
  children,
  className = "",
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-xs leading-relaxed text-ink-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-sm font-medium text-blush-deep">
          {error}
        </p>
      )}
    </div>
  );
}
