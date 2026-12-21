"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createPrintJob } from "@/app/admin/_actions/production";
import { Card, Field, Notice, inputClass, textareaClass } from "@/components/admin/ui";
import { parseOrderMessage } from "@/lib/print/order";
import { matchOrderLines } from "@/lib/print/order-match";
import type { JobProductOption } from "@/lib/print/queries";
import type { SheetChoice } from "@/lib/print/types";
import { Progress, secondaryBtn } from "../shared";

interface Draft {
  key: string;
  productId: string;
  variantId: string;
  /** The name the message used, kept when it did not match any product. */
  typedName: string;
  quantity: string;
  widthMm: string;
  heightMm: string;
  note: string | null;
}

let counter = 0;
const blank = (over: Partial<Draft> = {}): Draft => ({ key: `l${++counter}`, productId: "", variantId: "", typedName: "", quantity: "1", widthMm: "", heightMm: "", note: null, ...over });
const num = (s: string) => (s.trim() === "" || !Number.isFinite(Number(s)) ? null : Number(s));
const mm = (n: number | null) => (n ? `${Math.round(n * 10) / 10}` : "?");

const SHEETS: Array<{ id: SheetChoice; label: string; hint: string }> = [
  { id: "auto", label: "Choose for me", hint: "The studio compares A4 and A3 and uses what wastes the least paper." },
  { id: "A4", label: "A4", hint: "210 × 297 mm" },
  { id: "A3", label: "A3", hint: "297 × 420 mm" },
];

/** Creates a print job: the order reference, the items and their quantities. Nothing about the customer is stored. */
export function NewJobForm({ products, defaultSheet }: { products: JobProductOption[]; defaultSheet: SheetChoice }) {
  const router = useRouter();
  const [reference, setReference] = useState("");
  const [sheet, setSheet] = useState<SheetChoice>(defaultSheet);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [lines, setLines] = useState<Draft[]>([blank()]);
  const [readNote, setReadNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refError, setRefError] = useState<string | undefined>();
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  function readMessage() {
    const parsed = parseOrderMessage(message);
    if (!parsed.length) {
      setReadNote("No items were found. The message needs lines like “1. *Product name* — Size” followed by “2 × …”.");
      return;
    }
    const matched = matchOrderLines(parsed, products);
    const drafts = matched.map((m) =>
      blank({
        productId: m.productId ?? "",
        variantId: m.variantId ?? "",
        typedName: m.source.name,
        quantity: String(m.quantity),
        note: m.note,
      }),
    );
    // replace the empty starter line, keep anything the administrator already filled in
    setLines((cur) => [...cur.filter((l) => l.productId || l.typedName), ...drafts]);
    const open = matched.filter((m) => !m.productId || !m.variantId).length;
    setReadNote(`Read ${parsed.length} item${parsed.length === 1 ? "" : "s"} from the message.${open ? ` ${open} need${open === 1 ? "s" : ""} a closer look below.` : " Every item was matched to a product and size."}`);
    setMessage("");
  }

  const patch = (key: string, p: Partial<Draft>) => setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...p } : l)));

  function problems(): string[] {
    const out: string[] = [];
    if (!reference.trim()) out.push("Enter the order reference (for example Order-1234).");
    if (!lines.length) out.push("Add at least one item.");
    lines.forEach((l, i) => {
      const n = i + 1;
      const q = Number(l.quantity);
      if (!l.productId && !l.typedName.trim()) out.push(`Item ${n}: choose a product.`);
      if (!Number.isInteger(q) || q < 1 || q > 10000) out.push(`Item ${n}: the quantity must be a whole number from 1 to 10000.`);
      for (const [label, v] of [["width", l.widthMm], ["height", l.heightMm]] as const) {
        const x = num(v);
        if (v.trim() !== "" && (x === null || x < 5 || x > 5000)) out.push(`Item ${n}: the ${label} must be between 5 and 5000 mm.`);
      }
    });
    return out;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setRefError(undefined);
    const found = problems();
    if (found.length) return setError(found.join(" "));
    setBusy(true);
    const result = await createPrintJob({
      reference,
      sheet_choice: sheet,
      note: note.trim() || undefined,
      lines: lines.map((l) => {
        const p = byId.get(l.productId);
        const v = p?.variants.find((x) => x.id === l.variantId);
        return {
          product_id: p?.id ?? null,
          variant_id: v?.id ?? null,
          product_name: p?.name ?? l.typedName.trim(),
          kind: p?.productType ?? "sticker",
          size_label: v?.sizeLabel ?? "",
          material: v?.material ?? "",
          width_mm: num(l.widthMm),
          height_mm: num(l.heightMm),
          quantity: Number(l.quantity),
        };
      }),
    });
    setBusy(false);
    if (!result.ok) {
      setRefError(result.fieldErrors?.reference);
      return setError(result.error);
    }
    router.push(`/admin/print-jobs/${result.id}`);
  }

  const missingArt = lines.filter((l) => l.productId && byId.get(l.productId)?.approvedVersion === null).length;

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Card title="Order" description="The reference names every file (Order-1234-Stickers-A4.pdf). Do not enter the customer's name, phone or address: print files do not need them.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="reference" label="Order reference" error={refError} hint="Letters, numbers, dots, dashes and underscores. A plain number becomes Order-1234.">
            <input id="reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Order-1234" className={inputClass} autoComplete="off" aria-invalid={!!refError} />
          </Field>
          <fieldset>
            <legend className="text-sm font-semibold">Sheet size</legend>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {SHEETS.map((s) => (
                <label key={s.id} className={`cursor-pointer rounded-xl border px-3.5 py-2 text-sm transition ${sheet === s.id ? "border-ink bg-gold-soft/50 font-semibold" : "border-paper-line bg-paper"}`}>
                  <input type="radio" name="sheet" value={s.id} checked={sheet === s.id} onChange={() => setSheet(s.id)} className="sr-only" />
                  {s.label}
                  <span className="block text-xs font-normal text-ink-muted">{s.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field id="note" label="Note for the printer" hint="Optional. Shown on the job, not printed on the sheets." className="sm:col-span-2">
            <input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} className={inputClass} />
          </Field>
        </div>
      </Card>

      <Card title="Fill in from the customer's message" description="Paste the WhatsApp message the shop wrote for the order. Items are matched to your products and sizes; you can correct any line afterwards.">
        <div className="space-y-3">
          <label htmlFor="message" className="sr-only">Order message</label>
          <textarea id="message" value={message} onChange={(e) => setMessage(e.target.value)} rows={5} placeholder={"1. *Fox & Friends* — 8 cm · Vinyl\n   12 × 15,00 MAD = 180,00 MAD"} className={textareaClass} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={secondaryBtn} disabled={!message.trim()} onClick={readMessage}>Read the message</button>
            {readNote && <p role="status" className="text-sm text-ink-muted">{readNote}</p>}
          </div>
        </div>
      </Card>

      <Card title="Items" description="Each item is printed from the artwork version approved today. The order keeps that version even if the product is changed later.">
        <ul className="space-y-4">
          {lines.map((l, i) => {
            const p = byId.get(l.productId);
            const variants = p?.variants.filter((v) => v.isActive) ?? [];
            const v = variants.find((x) => x.id === l.variantId);
            const needsSize = !!p && (!v || !v.widthMm || !v.heightMm);
            return (
              <li key={l.key} className="rounded-2xl bg-paper p-4 ring-1 ring-ink/5">
                <div className="grid gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_6rem_auto] md:items-end">
                  <Field id={`${l.key}-product`} label={`Item ${i + 1} · product`}>
                    <select id={`${l.key}-product`} value={l.productId} onChange={(e) => patch(l.key, { productId: e.target.value, variantId: "", note: null })} className={inputClass}>
                      <option value="">{l.typedName ? `Not matched: “${l.typedName}”` : "Choose a product…"}</option>
                      {products.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.name} · {x.productType}
                          {x.approvedVersion === null ? " (no approved artwork)" : ""}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`${l.key}-variant`} label="Size">
                    <select id={`${l.key}-variant`} value={l.variantId} disabled={!p} onChange={(e) => patch(l.key, { variantId: e.target.value })} className={inputClass}>
                      <option value="">{p ? (variants.length ? "Choose a size…" : "No active sizes: enter one below") : "Choose a product first"}</option>
                      {variants.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.sizeLabel}
                          {x.material ? ` · ${x.material}` : ""} — {x.widthMm && x.heightMm ? `${mm(x.widthMm)} × ${mm(x.heightMm)} mm` : "no dimensions"}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`${l.key}-qty`} label="Quantity">
                    <input id={`${l.key}-qty`} type="number" min={1} max={10000} inputMode="numeric" value={l.quantity} onChange={(e) => patch(l.key, { quantity: e.target.value })} className={inputClass} />
                  </Field>
                  <button type="button" className={`${secondaryBtn} md:mb-0.5`} onClick={() => setLines((cur) => cur.filter((x) => x.key !== l.key))} aria-label={`Remove item ${i + 1}`}>Remove</button>
                </div>
                {needsSize && (
                  <div className="mt-4 grid max-w-md grid-cols-2 gap-4">
                    <Field id={`${l.key}-w`} label="Width (mm)" hint="Used when the size has no dimensions of its own.">
                      <input id={`${l.key}-w`} inputMode="decimal" value={l.widthMm} onChange={(e) => patch(l.key, { widthMm: e.target.value })} className={inputClass} />
                    </Field>
                    <Field id={`${l.key}-h`} label="Height (mm)">
                      <input id={`${l.key}-h`} inputMode="decimal" value={l.heightMm} onChange={(e) => patch(l.key, { heightMm: e.target.value })} className={inputClass} />
                    </Field>
                  </div>
                )}
                {l.note && <p className="mt-3 text-sm text-ink-muted">{l.note}</p>}
                {p && p.approvedVersion === null && <p className="mt-3 text-sm font-medium text-blush-deep">This product has no approved print artwork yet. The item can be added, but its files cannot be made until the artwork is approved.</p>}
              </li>
            );
          })}
        </ul>
        <div className="mt-4">
          <button type="button" className={secondaryBtn} onClick={() => setLines((cur) => [...cur, blank()])}>Add an item</button>
        </div>
      </Card>

      {missingArt > 0 && <Notice tone="warn">{missingArt} item{missingArt === 1 ? " has" : "s have"} no approved print artwork. You can still create the job, then approve the artwork and attach it from the job page.</Notice>}
      <Progress message={busy ? "Creating the print job…" : null} error={error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50">Create print job</button>
      </div>
    </form>
  );
}
