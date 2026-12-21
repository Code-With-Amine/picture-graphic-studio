"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { savePrintSettings } from "@/app/admin/_actions/production";
import { Card, Field, Notice, inputClass } from "@/components/admin/ui";
import { printSettingsSchema } from "@/lib/print/schema";
import { DEFAULT_CUTLINE, type PrintSettings } from "@/lib/print/types";
import { Progress, Toggle } from "../shared";

const num = (s: string) => (s.trim() === "" ? NaN : Number(s.replace(",", ".")));

/** The defaults every print job starts from. The cut-line convention belongs to the printing supplier, so it is set here and not assumed. */
export function PrintSettingsForm({ initial }: { initial: PrintSettings }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [margin, setMargin] = useState(String(initial.marginMm));
  const [spacing, setSpacing] = useState(String(initial.minSpacingMm));
  const [dpi, setDpi] = useState(String(initial.maxDpi));
  const [stroke, setStroke] = useState(String(initial.cutline.strokePt));
  const [alt, setAlt] = useState(initial.cutline.alt.map((v) => String(Math.round(v * 100))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const cut = s.cutline;
  const setCut = (p: Partial<PrintSettings["cutline"]>) => setS((cur) => ({ ...cur, cutline: { ...cur.cutline, ...p } }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    const candidate: PrintSettings = {
      ...s,
      marginMm: num(margin),
      minSpacingMm: num(spacing),
      maxDpi: num(dpi),
      cutline: { ...s.cutline, strokePt: num(stroke), alt: alt.map((v) => num(v) / 100) as PrintSettings["cutline"]["alt"] },
    };
    const parsed = printSettingsSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return setError(`Check “${issue.path.join(" → ") || "settings"}”: ${issue.message}`);
    }
    setBusy(true);
    const result = await savePrintSettings(parsed.data);
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setSaved(true);
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-6" noValidate>
      <Card title="Sheets" description="How stickers are laid out. A job keeps the settings it was created with, so changing these never alters an order that already exists.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="default-sheet" label="Default sheet size">
            <select id="default-sheet" value={s.defaultSheet} onChange={(e) => setS({ ...s, defaultSheet: e.target.value as PrintSettings["defaultSheet"] })} className={inputClass}>
              <option value="auto">Choose for me (A4 or A3, whichever wastes less)</option>
              <option value="A4">A4</option>
              <option value="A3">A3</option>
            </select>
          </Field>
          <Field id="margin" label="Sheet margin (mm)" hint="Nothing is placed closer than this to the paper's edge.">
            <input id="margin" inputMode="decimal" value={margin} onChange={(e) => setMargin(e.target.value)} className={inputClass} />
          </Field>
          <Field id="spacing" label="Minimum gap between cut lines (mm)" hint="Your cutter's blade and registration tolerance decide this. 3 mm is a common starting point.">
            <input id="spacing" inputMode="decimal" value={spacing} onChange={(e) => setSpacing(e.target.value)} className={inputClass} />
          </Field>
          <Field id="dpi" label="Highest picture resolution (dpi)" hint="Pictures are never embedded above this, which keeps files light without visible loss.">
            <input id="dpi" inputMode="numeric" value={dpi} onChange={(e) => setDpi(e.target.value)} className={inputClass} />
          </Field>
          <div className="space-y-3 sm:col-span-2">
            <Toggle id="rotation" label="Allow rotating stickers to fit more on a sheet" checked={s.allowRotation} onChange={(v) => setS({ ...s, allowRotation: v })} />
            {s.allowRotation && (
              <Field id="step" label="Rotation steps" className="max-w-xs">
                <select id="step" value={s.rotationStepDeg} onChange={(e) => setS({ ...s, rotationStepDeg: Number(e.target.value) as PrintSettings["rotationStepDeg"] })} className={inputClass}>
                  <option value={90}>Quarter turns (90°) · tidy</option>
                  <option value={45}>Every 45°</option>
                  <option value={30}>Every 30°</option>
                  <option value={15}>Every 15° · densest, slowest</option>
                </select>
              </Field>
            )}
            <Toggle id="slug" label="Print the order reference in the sheet margin" hint="Placed on a layer that is marked as non-printing, so it never reaches the stickers." checked={s.slug} onChange={(v) => setS({ ...s, slug: v })} />
          </div>
        </div>
      </Card>

      <Card title="Cut-line convention" description="Cutting machines and print suppliers do not share one standard. Use the name and colour your supplier's software expects, and ask them if you are unsure.">
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            <button type="button" className="inline-flex h-10 items-center rounded-full border border-ink/15 bg-paper-white px-4 text-sm font-semibold transition hover:border-ink/35" onClick={() => { setS({ ...s, cutline: { ...DEFAULT_CUTLINE } }); setStroke(String(DEFAULT_CUTLINE.strokePt)); setAlt(DEFAULT_CUTLINE.alt.map((v) => String(Math.round(v * 100)))); }}>
              Reset to the default spot colour “{DEFAULT_CUTLINE.spotName}”
            </button>
          </div>
          <fieldset>
            <legend className="text-sm font-semibold">How the cut line is marked</legend>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {([["spot", "A named spot colour", "A Separation colour the cutter's software recognises by name. The most common request."], ["rgb", "A plain coloured line", "An RGB line on its own layer, for suppliers who ask for a specific colour instead."]] as const).map(([id, title, hint]) => (
                <label key={id} className={`cursor-pointer rounded-2xl border p-4 text-sm transition ${cut.mode === id ? "border-ink bg-gold-soft/40" : "border-paper-line bg-paper"}`}>
                  <input type="radio" name="cut-mode" className="sr-only" checked={cut.mode === id} onChange={() => setCut({ mode: id })} />
                  <span className="font-semibold">{title}</span>
                  <span className="mt-1 block text-xs leading-relaxed text-ink-muted">{hint}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-5 sm:grid-cols-2">
            {cut.mode === "spot" && (
              <Field id="spot" label="Spot colour name" hint="Typed exactly as the supplier writes it; capitals matter to most RIP software.">
                <input id="spot" value={cut.spotName} onChange={(e) => setCut({ spotName: e.target.value })} className={inputClass} autoComplete="off" />
              </Field>
            )}
            <Field id="layer" label="Layer name" hint="The cut paths sit alone on this PDF layer so they can be switched off or selected.">
              <input id="layer" value={cut.layerName} onChange={(e) => setCut({ layerName: e.target.value })} className={inputClass} autoComplete="off" />
            </Field>
            <Field id="rgb" label={cut.mode === "rgb" ? "Line colour" : "Preview colour"} hint={cut.mode === "rgb" ? "The colour the line is drawn in." : "How the line looks on screen when a viewer does not know the spot colour."}>
              <div className="flex items-center gap-3">
                <input id="rgb" type="color" value={cut.rgb} onChange={(e) => setCut({ rgb: e.target.value })} className="h-11 w-14 cursor-pointer rounded-xl border border-paper-line bg-paper p-1" />
                <span className="text-sm tabular-nums text-ink-muted">{cut.rgb.toUpperCase()}</span>
              </div>
            </Field>
            <Field id="stroke" label="Line width (pt)" hint="A hairline is 0.25 pt.">
              <input id="stroke" inputMode="decimal" value={stroke} onChange={(e) => setStroke(e.target.value)} className={inputClass} />
            </Field>
            {cut.mode === "spot" && (
              <fieldset className="sm:col-span-2">
                <legend className="text-sm font-semibold">Fallback colour as CMYK (%)</legend>
                <p className="mt-1 text-xs text-ink-muted">What viewers that do not know the spot colour fall back to. Magenta is conventional.</p>
                <div className="mt-2 grid max-w-md grid-cols-4 gap-3">
                  {["C", "M", "Y", "K"].map((label, i) => (
                    <div key={label}>
                      <label htmlFor={`alt-${label}`} className="text-xs font-semibold text-ink-muted">{label}</label>
                      <input id={`alt-${label}`} inputMode="numeric" value={alt[i]} onChange={(e) => setAlt((cur) => cur.map((v, j) => (j === i ? e.target.value : v)))} className={inputClass} />
                    </div>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="sm:col-span-2">
              <Toggle id="overprint" label="Overprint the cut line" hint="Stops the line from knocking out the artwork underneath it on the printer's RIP." checked={cut.overprint} onChange={(v) => setCut({ overprint: v })} />
            </div>
          </div>
          <Notice tone="info">The studio does not add registration marks. If your cutter reads them from the file, ask the supplier how to add them or send the cut-lines-only PDF as the cutting file.</Notice>
        </div>
      </Card>

      <Progress message={busy ? "Saving…" : null} error={error} />
      {saved && !error && <p role="status" className="rounded-2xl bg-pearl-mint px-4 py-3 text-sm font-medium">Print settings saved. New print jobs will use them.</p>}
      <button type="submit" disabled={busy} className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50">Save print settings</button>
    </form>
  );
}
