"use client";

import { Button } from "@/components/ui/button";
import { PlusIcon, TrashIcon } from "@/components/ui/icons";
import { MATERIAL_PRESETS, SIZE_PRESETS, blankVariant, newKey, type FormVariant } from "./product-form-types";
import { inputClass } from "./ui";
import type { ProductType } from "@/lib/data/types";

interface Props {
  variants: FormVariant[];
  productType: ProductType;
  errors: Record<string, string>;
  onChange: (variants: FormVariant[]) => void;
}

function Cell({ label, id, error, children, className = "" }: { label: string; id: string; error?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="text-xs font-semibold text-ink-muted">
        {label}
      </label>
      <div className="mt-1">{children}</div>
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-blush-deep">
          {error}
        </p>
      )}
    </div>
  );
}

export function VariantEditor({ variants, productType, errors, onChange }: Props) {
  const patch = (key: string, change: Partial<FormVariant>) => onChange(variants.map((v) => (v.key === key ? { ...v, ...change } : v)));
  const presets = SIZE_PRESETS[productType];
  const has = (size: string) => variants.some((v) => v.sizeLabel.toLowerCase() === size.toLowerCase());

  return (
    <div>
      <datalist id="size-presets">
        {presets.map((p) => (
          <option key={p.size} value={p.size} />
        ))}
      </datalist>
      <datalist id="material-presets">
        {MATERIAL_PRESETS[productType].map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>

      {errors.variants && (
        <p role="alert" className="mb-4 rounded-xl bg-blush/25 px-4 py-3 text-sm font-medium">
          {errors.variants}
        </p>
      )}

      {variants.length === 0 && (
        <p className="rounded-2xl bg-paper px-5 py-6 text-center text-sm text-ink-muted">
          No sizes yet. Add at least one — customers choose a size, and the price comes from it.
        </p>
      )}

      <ul className="space-y-4">
        {variants.map((v, i) => {
          const e = (field: string) => errors[`variants.${i}.${field}`];
          return (
            <li key={v.key} className={`rounded-2xl border p-4 ${v.isActive ? "border-paper-line bg-paper/50" : "border-dashed border-paper-line bg-paper-deep/60"}`}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
                <Cell label="Size" id={`${v.key}-size`} error={e("size_label")} className="col-span-2 md:col-span-2">
                  <input
                    id={`${v.key}-size`}
                    list="size-presets"
                    value={v.sizeLabel}
                    onChange={(ev) => {
                      const size = ev.target.value;
                      const preset = presets.find((p) => p.size === size);
                      patch(v.key, {
                        sizeLabel: size,
                        ...(preset && !v.widthMm && !v.heightMm ? { widthMm: String(preset.widthMm), heightMm: String(preset.heightMm) } : {}),
                      });
                    }}
                    placeholder={productType === "poster" ? "A3" : "8 cm"}
                    maxLength={60}
                    aria-invalid={e("size_label") ? true : undefined}
                    className={inputClass}
                  />
                </Cell>
                <Cell label="Material" id={`${v.key}-material`} error={e("material")} className="col-span-2 md:col-span-2">
                  <input
                    id={`${v.key}-material`}
                    list="material-presets"
                    value={v.material}
                    onChange={(ev) => patch(v.key, { material: ev.target.value })}
                    placeholder={productType === "poster" ? "Matte paper 250 g" : "Vinyl"}
                    maxLength={80}
                    className={inputClass}
                  />
                </Cell>
                <Cell label="Price (MAD)" id={`${v.key}-price`} error={e("price_cents")}>
                  <input
                    id={`${v.key}-price`}
                    inputMode="decimal"
                    value={v.price}
                    onChange={(ev) => patch(v.key, { price: ev.target.value })}
                    placeholder="120"
                    aria-invalid={e("price_cents") ? true : undefined}
                    className={inputClass}
                  />
                </Cell>
                <Cell label="Old price (optional)" id={`${v.key}-compare`} error={e("compare_at_price_cents")}>
                  <input
                    id={`${v.key}-compare`}
                    inputMode="decimal"
                    value={v.compareAt}
                    onChange={(ev) => patch(v.key, { compareAt: ev.target.value })}
                    placeholder="150"
                    aria-invalid={e("compare_at_price_cents") ? true : undefined}
                    className={inputClass}
                  />
                </Cell>
                <Cell label="Width (mm)" id={`${v.key}-w`} error={e("width_mm")}>
                  <input id={`${v.key}-w`} inputMode="numeric" value={v.widthMm} onChange={(ev) => patch(v.key, { widthMm: ev.target.value })} placeholder="297" className={inputClass} />
                </Cell>
                <Cell label="Height (mm)" id={`${v.key}-h`} error={e("height_mm")}>
                  <input id={`${v.key}-h`} inputMode="numeric" value={v.heightMm} onChange={(ev) => patch(v.key, { heightMm: ev.target.value })} placeholder="420" className={inputClass} />
                </Cell>
                <Cell label="SKU (optional)" id={`${v.key}-sku`} error={e("sku")} className="col-span-2 md:col-span-2">
                  <input id={`${v.key}-sku`} value={v.sku} onChange={(ev) => patch(v.key, { sku: ev.target.value })} maxLength={60} className={inputClass} />
                </Cell>
                <div className="col-span-2 flex items-end justify-between gap-3 md:col-span-2">
                  <label className="flex h-11 cursor-pointer items-center gap-2.5 text-sm font-medium">
                    <input type="checkbox" checked={v.isActive} onChange={(ev) => patch(v.key, { isActive: ev.target.checked })} className="size-4 accent-ink" />
                    Available to order
                  </label>
                  <button
                    type="button"
                    onClick={() => onChange(variants.filter((x) => x.key !== v.key))}
                    className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-muted transition hover:bg-ink/6 hover:text-blush-deep"
                    aria-label={`Remove size ${v.sizeLabel || i + 1}`}
                  >
                    <TrashIcon size={16} /> Remove
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => onChange([...variants, blankVariant()])}>
          <PlusIcon size={16} /> Add a size
        </Button>
        <span className="text-xs text-ink-muted">Quick add:</span>
        {presets.map((p) => (
          <button
            key={p.size}
            type="button"
            disabled={has(p.size)}
            onClick={() =>
              onChange([
                ...variants,
                { ...blankVariant(), key: newKey("v"), sizeLabel: p.size, widthMm: String(p.widthMm), heightMm: String(p.heightMm) },
              ])
            }
            className="rounded-full border border-paper-line px-3 py-1.5 text-xs font-semibold transition hover:border-ink disabled:opacity-40 disabled:hover:border-paper-line"
          >
            {p.size}
          </button>
        ))}
      </div>
    </div>
  );
}
