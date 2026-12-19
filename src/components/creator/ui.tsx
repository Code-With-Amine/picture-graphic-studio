"use client";

import { useId, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { IconChevron, IconInfo, IconReset } from "./icons";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** CSS-only tooltip. Shows on hover and on keyboard focus. */
export function Tip({ text, side, wrap, className, children }: { text: string; side?: "top" | "right" | "bottom"; wrap?: boolean; className?: string; children: ReactNode }) {
  return (
    <span className={cx("cs-tip", className)} data-tip={text} data-side={side} data-wrap={wrap ? "true" : undefined}>
      {children}
    </span>
  );
}

export function IconButton({
  label,
  tip,
  shortcut,
  active,
  side,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; tip?: string; shortcut?: string; active?: boolean; side?: "top" | "right" | "bottom" }) {
  const text = tip ?? label;
  return (
    <Tip text={shortcut ? `${text} · ${shortcut}` : text} side={side}>
      <button type="button" aria-label={label} aria-pressed={active} data-active={active || undefined} className={cx("cs-icon-btn", className)} {...rest}>
        {children}
      </button>
    </Tip>
  );
}

export function Button({
  variant = "secondary",
  busy,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost"; busy?: boolean }) {
  return (
    <button type="button" className={cx("cs-btn", variant === "primary" && "cs-btn-primary", variant === "ghost" && "cs-btn-ghost", className)} {...rest}>
      {busy && <span className="cs-spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded-md border border-cs-line-strong bg-ink/[0.04] px-1.5 py-0.5 font-mono text-[10.5px] text-cs-muted">{children}</kbd>;
}

/** A collapsible group of controls. Collapsed groups show a one-line summary of their values. */
export function Section({ title, icon, summary, defaultOpen = false, children }: { title: string; icon?: ReactNode; summary?: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b border-cs-line last:border-b-0">
      <h3 className="m-0">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-ink/[0.03]"
        >
          {icon && <span className="text-cs-muted">{icon}</span>}
          <span className="flex-1 font-display text-[13.5px] font-bold tracking-tight">{title}</span>
          {!open && summary && <span className="cs-num max-w-[9.5rem] truncate text-[11.5px] text-cs-muted">{summary}</span>}
          <IconChevron size={16} className={cx("shrink-0 text-cs-muted transition-transform duration-300", open && "rotate-180")} />
        </button>
      </h3>
      <div id={id} role="region" aria-label={title} className="cs-collapse" data-open={open} inert={!open}>
        <div>
          <div className="space-y-5 px-4 pb-5 pt-1">{children}</div>
        </div>
      </div>
    </section>
  );
}

function Label({ htmlFor, text, hint }: { htmlFor?: string; text: string; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="flex items-center gap-1.5 text-[12.5px] font-semibold">
      {text}
      {hint && (
        <Tip text={hint} wrap>
          <span tabIndex={0} role="img" aria-label={hint} className="text-cs-faint transition-colors hover:text-cs-muted focus-visible:text-cs-text">
            <IconInfo size={13} />
          </span>
        </Tip>
      )}
    </label>
  );
}

export function Slider({
  label,
  hint,
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  defaultValue,
  disabled,
  format,
  note,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** When set, a reset arrow appears once the value differs. */
  defaultValue?: number;
  disabled?: boolean;
  format?: (v: number) => string;
  note?: string;
}) {
  const id = useId();
  const fill = ((value - min) / (max - min || 1)) * 100;
  return (
    <div className={cx(disabled && "opacity-45")}>
      <div className="mb-1 flex items-center justify-between gap-2">
        <Label htmlFor={id} text={label} hint={hint} />
        <span className="flex items-center gap-1.5">
          {defaultValue !== undefined && value !== defaultValue && !disabled && (
            <button type="button" aria-label={`Reset ${label}`} title="Reset to the preset value" onClick={() => onChange(defaultValue)} className="text-cs-faint transition-colors hover:text-cs-text">
              <IconReset size={12} />
            </button>
          )}
          <output htmlFor={id} className="cs-num min-w-[2ch] text-right font-mono text-[12px] text-cs-muted">
            {format ? format(value) : value}
          </output>
        </span>
      </div>
      <input id={id} type="range" className="cs-range" style={{ ["--fill" as string]: `${fill}%` }} min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />
      {note && <p className="mt-0.5 text-[11.5px] leading-snug text-cs-muted">{note}</p>}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  disabled,
  className,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: ReactNode; title?: string }[];
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx("cs-seg", className)}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={o.id === value} title={o.title} disabled={disabled} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Tabs<T extends string>({ label, value, onChange, tabs, idPrefix }: { label: string; value: T; onChange: (v: T) => void; tabs: { id: T; label: string; icon?: ReactNode }[]; idPrefix: string }) {
  return (
    <div role="tablist" aria-label={label} className="cs-seg">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${t.id}`}
          aria-selected={t.id === value}
          aria-controls={`${idPrefix}-panel-${t.id}`}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            const i = tabs.findIndex((x) => x.id === value);
            if (e.key === "ArrowRight") onChange(tabs[(i + 1) % tabs.length].id);
            if (e.key === "ArrowLeft") onChange(tabs[(i - 1 + tabs.length) % tabs.length].id);
          }}
          className="flex items-center justify-center gap-1.5"
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange, disabled, note }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; note?: string }) {
  const id = useId();
  return (
    <div className={cx("flex items-start justify-between gap-4", disabled && "opacity-45")}>
      <div className="min-w-0">
        <Label htmlFor={id} text={label} hint={hint} />
        {note && <p className="mt-0.5 text-[11.5px] leading-snug text-cs-muted">{note}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx("relative mt-px h-[22px] w-10 shrink-0 rounded-full border transition-colors duration-200", checked ? "border-transparent" : "border-cs-line-strong bg-cs-sunken")}
        style={checked ? { background: "var(--cs-iris-soft)" } : undefined}
      >
        <span className={cx("absolute left-0.5 top-0.5 size-4 rounded-full bg-cs-text shadow-md shadow-ink/25 transition-transform duration-200", checked ? "translate-x-[18px]" : "translate-x-0", !checked && "opacity-70")} />
      </button>
    </div>
  );
}

export function Swatch({ color, active, onClick, title, size = 26, className }: { color: string; active?: boolean; onClick?: () => void; title?: string; size?: number; className?: string }) {
  const Comp = onClick ? "button" : "span";
  return (
    <Comp
      type={onClick ? "button" : undefined}
      title={title ?? color}
      aria-label={title ?? color}
      aria-pressed={onClick ? active : undefined}
      onClick={onClick}
      style={{ background: color, width: size, height: size }}
      className={cx(
        "inline-block shrink-0 rounded-lg ring-1 ring-ink/15 transition-transform duration-150",
        onClick && "hover:scale-110",
        active && "ring-2 ring-cs-text ring-offset-2 ring-offset-cs-surface",
        className,
      )}
    />
  );
}

export function Callout({ tone = "info", title, children, action }: { tone?: "info" | "warn" | "error" | "ok"; title?: string; children?: ReactNode; action?: ReactNode }) {
  const tones = {
    info: "border-cs-sky/30 bg-cs-sky/10 text-cs-text",
    warn: "border-cs-gold/35 bg-cs-gold/10 text-cs-text",
    error: "border-cs-err/40 bg-cs-err/10 text-cs-text",
    ok: "border-cs-ok/35 bg-cs-ok/10 text-cs-text",
  } as const;
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-xl border px-3 py-2.5 text-[12.5px] leading-snug", tones[tone])}>
      {title && <p className="font-display font-bold">{title}</p>}
      {children && <div className={cx(title && "mt-0.5", "text-cs-muted")}>{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function FieldGroup({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <div id={id} className="mb-1.5">
        <Label text={label} hint={hint} />
      </div>
      {children}
    </div>
  );
}
