"use client";

import { useState } from "react";
import { Card, Notice, StatusBadge } from "@/components/admin/ui";
import { missingGalleryKinds } from "@/lib/gallery/kinds";
import { approvalProblems } from "@/lib/print/approval";
import { Progress, StageFooter, Toggle } from "../shared";
import type { WizardCtx } from "../wizard";

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export function PublishStage({ ctx }: { ctx: WizardCtx }) {
  const { row } = ctx;
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const problems = approvalProblems(row);
  const approved = row.status === "approved";
  const missing = ctx.isTemplate ? [] : missingGalleryKinds(ctx.kind, ctx.galleryRows.map((r) => r.path));
  const [allowGap, setAllowGap] = useState(false);

  async function run(label: string, fn: () => Promise<void>) {
    setError(null);
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card title="Approve and publish" description="Approving freezes this version. Orders from now on are printed from exactly these files; to change anything later, make a new version.">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <StatusBadge tone={approved ? "live" : "draft"}>{approved ? `Version ${row.version} approved` : `Version ${row.version} is a draft`}</StatusBadge>
          {approved && row.approved_at && <span className="text-sm text-ink-muted">on {when.format(new Date(row.approved_at))}</span>}
        </div>

        {!approved && (
          <section aria-label="Approval" className="space-y-3">
            {problems.length > 0 ? (
              <Notice tone="warn"><strong>This version cannot be approved yet:</strong><ul className="mt-1 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul></Notice>
            ) : (
              <Notice tone="info">
                Approving locks the original, the prepared picture, the {row.print_mode === "vector" ? "vector" : "high-resolution picture"}, the cut path and the sizes. Any older approved version is kept for the orders that already use it.
              </Notice>
            )}
            <button type="button" disabled={problems.length > 0 || !!busy} onClick={() => void run("Approving…", ctx.approve)} className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50">
              Approve for production
            </button>
          </section>
        )}

        <section aria-label="Publishing" className="space-y-3 rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
          <h3 className="font-semibold">Shop listing</h3>
          {ctx.isTemplate && <Notice tone="info">This product is a template for “Create your own artwork”. It is never listed in the shop, whether or not it is published.</Notice>}
          <p className="text-sm text-ink-muted">The product is currently <strong className="text-ink">{ctx.isPublished ? "published" : "a draft"}</strong>.</p>
          {!approved && !ctx.isPublished && <Notice tone="warn">Publishing is available once a version is approved, so a product is never sold with artwork that has not been prepared for print.</Notice>}
          {!approved && ctx.isPublished && <Notice tone="warn">This product is already published but has no approved print artwork yet. Orders for it cannot be turned into print files until you approve a version.</Notice>}
          {missing.length > 0 && (
            <Notice tone="warn">
              <strong>The gallery is not complete.</strong> Visitors would not see: {missing.map((m) => m.label.toLowerCase()).join(", ")}.{" "}
              <button type="button" className="font-semibold underline underline-offset-2" onClick={() => ctx.go("gallery")}>Open the Gallery step</button> to generate and save them.
            </Notice>
          )}
          {missing.length > 0 && !ctx.isPublished && (
            <Toggle id="allow-gap" label="Publish anyway, without the full gallery" hint="Only the pictures already in the shop gallery will be shown." checked={allowGap} onChange={setAllowGap} />
          )}
          {ctx.publish && (
            <button
              type="button"
              disabled={!!busy || (!ctx.isPublished && !approved) || (!ctx.isPublished && missing.length > 0 && !allowGap)}
              onClick={() => void run(ctx.isPublished ? "Moving to drafts…" : "Publishing…", () => ctx.publish!(!ctx.isPublished, { allowIncompleteGallery: allowGap }))}
              className="inline-flex h-10 items-center rounded-full border border-ink/15 bg-paper-white px-5 text-sm font-semibold transition hover:border-ink/35 hover:bg-white disabled:pointer-events-none disabled:opacity-50"
            >
              {ctx.isPublished ? "Unpublish" : "Publish the product"}
            </button>
          )}
        </section>
        <Progress message={busy} error={error} />
      </div>
      <StageFooter onBack={() => ctx.go("review")} />
    </Card>
  );
}
