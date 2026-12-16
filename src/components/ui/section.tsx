import type { ReactNode } from "react";

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  action,
  as: Tag = "h2",
  className = "",
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  as?: "h1" | "h2" | "h3";
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-3 ${className}`}>
      <div className="max-w-2xl">
        {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">{eyebrow}</p>}
        <Tag className="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">{title}</Tag>
        {subtitle && <p className="mt-3 text-base leading-relaxed text-ink-muted text-pretty">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
  icon,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl border border-dashed border-paper-line bg-paper-white/60 px-6 py-14 text-center">
      {icon && <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-paper-deep text-ink-muted">{icon}</div>}
      <h2 className="font-display text-xl font-bold tracking-tight">{title}</h2>
      {children && <div className="mt-2 text-sm leading-relaxed text-ink-muted text-pretty">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Chip({ children, tone = "paper" }: { children: ReactNode; tone?: "paper" | "gold" | "ink" | "blush" | "sky" }) {
  const tones = {
    paper: "bg-paper-deep text-ink-soft",
    gold: "bg-gold text-ink",
    ink: "bg-ink text-paper",
    blush: "bg-blush text-ink",
    sky: "bg-sky text-ink",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide ${tones[tone]}`}>
      {children}
    </span>
  );
}
