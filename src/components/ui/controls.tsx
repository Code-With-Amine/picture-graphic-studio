"use client";

import { type ReactNode, useId } from "react";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-b border-ink-700/70 px-5 py-5 last:border-b-0">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-fog-500">{title}</h2>
        {aside}
      </div>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

export function Field({ label, value, hint, children }: { label: string; value?: ReactNode; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <span className="text-[13px] font-medium text-fog-100">{label}</span>
        {value !== undefined && <span className="font-mono text-[12px] text-fog-300">{value}</span>}
      </div>
      {children}
      {hint && <p className="mt-1.5 text-[11.5px] leading-snug text-fog-500">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: ReactNode; title?: string }[];
  label: string;
  size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-ink-900 p-1 ring-1 ring-ink-700">
      {options.map((o) => {
        const active = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.id)}
            className={cx(
              "flex-1 rounded-md font-medium transition-colors focus-visible:outline-2 focus-visible:outline-iris-500",
              size === "sm" ? "px-2 py-1.5 text-[12px]" : "px-3 py-2 text-[13px]",
              active ? "bg-ink-700 text-fog-100 shadow-sm shadow-black/40" : "text-fog-500 hover:text-fog-300",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 1,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const fill = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      className="studio-range"
      style={{ ["--fill" as string]: `${fill}%` }}
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <label htmlFor={id} className="cursor-pointer">
        <span className="block text-[13px] font-medium text-fog-100">{label}</span>
        {hint && <span className="mt-0.5 block text-[11.5px] leading-snug text-fog-500">{hint}</span>}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-iris-500",
          checked ? "bg-iris-500" : "bg-ink-600",
        )}
      >
        <span
          className={cx(
            "absolute left-0 top-0.5 h-4 w-4 rounded-full bg-white transition-transform",
            checked ? "translate-x-[18px]" : "translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}

export function Swatch({
  color,
  active,
  onClick,
  title,
  size = 26,
}: {
  color: string;
  active?: boolean;
  onClick?: () => void;
  title?: string;
  size?: number;
}) {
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
        "inline-block shrink-0 rounded-md ring-1 ring-white/10 transition",
        onClick && "hover:scale-105 focus-visible:outline-2 focus-visible:outline-iris-500",
        active && "ring-2 ring-iris-400 ring-offset-2 ring-offset-ink-850",
      )}
    />
  );
}
