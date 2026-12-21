"use client";

import { useMemo, useState } from "react";
import { Card, Notice } from "@/components/admin/ui";
import { useObjectUrl } from "@/lib/creator/hooks";
import { approvalProblems } from "@/lib/print/approval";
import { cutlineSvg } from "@/lib/print/export";
import type { JobOutput } from "@/lib/print/job";
import { assembleJobInput, type RunnerLine } from "@/lib/print/job-runner";
import { safeReference } from "@/lib/print/order";
import { createRunnerDeps } from "@/lib/print/runner-client";
import { DEFAULT_STICKER_CONFIG } from "@/lib/print/types";
import { JobFilesView } from "../JobFilesView";
import { FILE_KINDS, FileKindTag, Progress, RasterView, StageFooter, StickerCanvas, secondaryBtn } from "../shared";
import { mmText, type WizardCtx } from "../wizard";

export function ReviewStage({ ctx }: { ctx: WizardCtx }) {
  const { work, row } = ctx;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [output, setOutput] = useState<JobOutput | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const problems = approvalProblems(row);
  const sticker = ctx.config.sticker ?? DEFAULT_STICKER_CONFIG;

  // plain Blobs in memory; the hook makes and revokes their object URLs
  const cutBlob = useMemo(() => (work.prep ? new Blob([cutlineSvg(work.prep.outlines, ctx.settings.cutline, `${ctx.productName} cut path`)], { type: "image/svg+xml" }) : null), [work.prep, ctx.settings.cutline, ctx.productName]);
  const vectorBlob = useMemo(() => (work.vector ? new Blob([work.vector.svg], { type: "image/svg+xml" }) : null), [work.vector]);
  const preparedUrl = useObjectUrl(work.preparedBlob ?? null);
  const cutUrl = useObjectUrl(cutBlob);
  const vectorUrl = useObjectUrl(vectorBlob);
  const downloads: Array<{ name: string; url: string; label: string }> = [];
  if (preparedUrl) downloads.push({ name: row.prepared_path?.endsWith(".jpg") ? "prepared.jpg" : "prepared.png", url: preparedUrl, label: "Prepared picture" });
  if (cutUrl) downloads.push({ name: "cutline.svg", url: cutUrl, label: "Cut path (SVG)" });
  if (vectorUrl) downloads.push({ name: "vector.svg", url: vectorUrl, label: "Vector (SVG)" });

  async function testSheet() {
    setError(null);
    setOutput(null);
    try {
      setBusy("Reading the saved files back…");
      const line: RunnerLine = {
        id: "test",
        productName: ctx.productName,
        kind: ctx.kind,
        sizeLabel: ctx.kind === "sticker" ? "" : `${Math.round(work.widthMm * 10) / 10}x${Math.round(work.heightMm * 10) / 10}mm`,
        material: "",
        quantity: ctx.kind === "sticker" ? 6 : 1,
        widthMm: ctx.kind === "poster" ? work.widthMm : null,
        heightMm: ctx.kind === "poster" ? work.heightMm : null,
        problem: null,
        // the very path an order takes, with this draft treated as if it were approved
        version: { ...row, status: "approved" },
      };
      const { input, notes: n } = await assembleJobInput({ reference: safeReference(`Test-${ctx.productName}`), createdAt: new Date().toISOString(), sheetChoice: "auto", settings: ctx.settings, lines: [line] }, createRunnerDeps(ctx.store, ctx.worker, setBusy));
      setNotes(n);
      if (input.unprocessable.length) throw new Error(input.unprocessable[0].reason);
      setBusy("Building the test sheet…");
      setOutput(await ctx.worker.call("buildJob", input, { onProgress: setBusy }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const generated = ctx.galleryRows.filter((r) => r.kind);
  return (
    <Card title="Review everything before approving" description="Five different kinds of file belong to a product. They are kept apart on purpose.">
      <div className="space-y-6">
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <li className="space-y-2 rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
            <FileKindTag kind="original" />
            {work.original ? <RasterView raster={work.original.raster} label="The original" maxPx={360} className="w-full" /> : <p className="text-sm text-ink-muted">Missing</p>}
            <p className="text-xs text-ink-muted">{FILE_KINDS.original.hint}</p>
          </li>
          <li className="space-y-2 rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
            <FileKindTag kind="prepared" />
            {ctx.kind === "sticker" && work.prep ? <StickerCanvas prep={work.prep} borderColor={sticker.borderColor} cutlineColor={ctx.settings.cutline.rgb} /> : work.posterRaster ? <RasterView raster={work.posterRaster} label="The prepared poster" maxPx={360} className="w-full" /> : <p className="text-sm text-ink-muted">Not prepared</p>}
            <p className="text-xs text-ink-muted">{ctx.kind === "sticker" && work.prep ? `${mmText(work.widthMm)} wide sticker · cut path shown in ${ctx.settings.cutline.mode === "spot" ? "the spot colour" : "its line colour"}` : FILE_KINDS.prepared.hint}</p>
          </li>
          <li className="space-y-2 rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
            <FileKindTag kind="vector" />
            <p className="text-sm font-semibold">{row.print_mode === "vector" ? "Prints as vector" : "Prints as a high-resolution picture"}</p>
            <p className="text-xs text-ink-muted">{row.print_mode === "vector" && work.vector ? `${work.vector.paths} shapes · ${work.vector.colors} colours · ${work.vector.fidelity.score}% match with the original` : row.print_mode_reason ?? FILE_KINDS.vector.hint}</p>
          </li>
          <li className="space-y-2 rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
            <FileKindTag kind="mockup" />
            {generated.length ? (
              <div className="grid grid-cols-4 gap-1.5">
                {generated.map((g) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={g.id} src={g.url} alt={g.alt} className="aspect-[4/5] rounded-lg object-cover" />
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-muted">None in the shop yet</p>
            )}
            <p className="text-xs text-ink-muted">{generated.length} in the shop gallery · presentation only, never printed</p>
          </li>
          <li className="space-y-2 rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
            <FileKindTag kind="pdf" />
            <p className="text-sm font-semibold">{output ? (output.ok ? "Test sheet passed its checks" : "Test sheet has problems") : "Made when an order arrives"}</p>
            <p className="text-xs text-ink-muted">Build a test sheet now to see exactly what an order will send to the printer.</p>
          </li>
        </ul>

        <div className="flex flex-wrap gap-2">
          {downloads.map((d) => <a key={d.name} href={d.url} download={d.name} className={secondaryBtn}>{d.label}</a>)}
          <button type="button" onClick={() => void testSheet()} disabled={!!busy || !row.prepared_path} className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:opacity-50">
            {ctx.kind === "sticker" ? "Build a test sheet (6 stickers)" : "Build the poster PDF"}
          </button>
        </div>
        <Progress message={busy} error={error} />
        {notes.map((n) => <Notice key={n} tone="info">{n}</Notice>)}
        {output && <JobFilesView output={output} />}

        <section aria-label="Approval checks" className="rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
          <h3 className="text-sm font-semibold">{problems.length ? "Still needed before approval" : "Ready to approve"}</h3>
          {problems.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-blush-deep">{problems.map((p) => <li key={p}>{p}</li>)}</ul> : <p className="mt-1 text-sm text-ink-muted">Everything an order needs is saved with this version.</p>}
        </section>
      </div>
      <StageFooter onBack={() => ctx.go("gallery")} onNext={() => ctx.go("publish")} nextLabel="Continue to approval" />
    </Card>
  );
}
