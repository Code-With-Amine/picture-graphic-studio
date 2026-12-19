import type { ReactNode } from "react";

export function SectionHeading({
  eyebrow,
  title,
  subtitle,
  action,
  as: Tag = "h2",
  className = "",
  id,
}: {
  id?: string;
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
        {eyebrow && <p className="eyebrow eyebrow-rule mb-3">{eyebrow}</p>}
        <Tag id={id} className={Tag === "h1" ? "h-display text-[2.6rem] leading-[1.02] text-balance sm:text-6xl" : "h-section text-[2.15rem] sm:text-5xl"}>
          {title}
        </Tag>
        {subtitle && <p className="mt-4 text-base leading-relaxed text-ink-muted text-pretty sm:text-[17px]">{subtitle}</p>}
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
    <div className="mat-paper mx-auto flex max-w-md flex-col items-center rounded-[1.75rem] px-6 py-14 text-center">
      {icon && <div className="mat-satin mb-5 flex size-12 items-center justify-center rounded-full text-gold-deep">{icon}</div>}
      <h2 className="h-section text-2xl">{title}</h2>
      {children && <div className="mt-2 text-sm leading-relaxed text-ink-muted text-pretty">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Chip({ children, tone = "paper" }: { children: ReactNode; tone?: "paper" | "gold" | "ink" | "blush" | "sky" }) {
  const tones = {
    paper: "bg-paper-white text-ink-soft ring-1 ring-ink/8",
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
