"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Card, Notice, StatusBadge } from "@/components/admin/ui";
import type { GalleryBackend, GalleryRow } from "@/lib/gallery/backend";
import { missingGalleryKinds } from "@/lib/gallery/kinds";
import { artworkConfigSchema, type VersionPatch } from "@/lib/print/schema";
import { versionFile, type ProductionStore, type ProductKind, type VersionRow } from "@/lib/print/store";
import { defaultArtworkConfig, type ArtworkConfig, type PrintSettings } from "@/lib/print/types";
import { createPrintWorker } from "@/lib/print/worker/client";
import { restoreWork } from "./actions";
import { Progress } from "./shared";
import { DetectStage } from "./stages/DetectStage";
import { GalleryStage } from "./stages/GalleryStage";
import { PrepareStage } from "./stages/PrepareStage";
import { PublishStage } from "./stages/PublishStage";
import { ReviewStage } from "./stages/ReviewStage";
import { UploadStage } from "./stages/UploadStage";
import { VectorStage } from "./stages/VectorStage";
import { emptyWork, vectorDecided, type StageId, type VariantInfo, type Work, type WizardCtx } from "./wizard";

export interface ProductionWizardProps {
  productId: string;
  productName: string;
  kind: ProductKind;
  variants: VariantInfo[];
  settings: PrintSettings;
  versions: VersionRow[];
  isPublished: boolean;
  isTemplate: boolean;
  store: ProductionStore;
  /** Publishes or unpublishes the product. Absent in the local test page. */
  publishAction?: (publish: boolean, options?: { allowIncompleteGallery?: boolean }) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Saves generated gallery pictures to the shop. Absent in the local test page. */
  gallery?: GalleryBackend;
  /** The pictures the product has in the shop now. */
  initialGallery: GalleryRow[];
  /** Called after something changed that other pages show (approval, publication). */
  onChanged?: () => void;
}

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

function configOf(row: VersionRow | null, kind: ProductKind): ArtworkConfig {
  const parsed = artworkConfigSchema.safeParse(row?.config);
  return parsed.success && parsed.data.kind === kind ? parsed.data : defaultArtworkConfig(kind);
}

function firstStage(row: VersionRow, galleryComplete: boolean, kind: ProductKind): StageId {
  if (row.status !== "draft") return "review";
  if (!row.original_path) return "upload";
  if (!row.prepared_path) return kind === "sticker" ? "detect" : "prepare";
  return vectorDecided(row) ? (galleryComplete ? "review" : "gallery") : "vectorize";
}

export function ProductionWizard(props: ProductionWizardProps) {
  const { productId, productName, kind, variants, settings, store } = props;
  const worker = useMemo(() => createPrintWorker(), []);
  useEffect(() => () => worker.dispose(), [worker]);

  const [rows, setRows] = useState<VersionRow[]>(() => [...props.versions].sort((a, b) => b.version - a.version));
  const [currentId, setCurrentId] = useState<string | null>(() => rows.find((r) => r.status === "draft")?.id ?? rows.find((r) => r.status === "approved")?.id ?? rows[0]?.id ?? null);
  const row = rows.find((r) => r.id === currentId) ?? null;
  const [stage, setStage] = useState<StageId>("upload");
  const [work, setWorkState] = useState<Work>(emptyWork);
  const [config, setConfigState] = useState<ArtworkConfig>(() => configOf(row, kind));
  const [loading, setLoading] = useState<string | null>(row ? "Loading…" : null);
  const [error, setError] = useState<string | null>(null);
  const [published, setPublished] = useState(props.isPublished);
  const [galleryRows, setGalleryRows] = useState<GalleryRow[]>(props.initialGallery);
  const [busy, setBusy] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const rowRef = useRef(row);
  // brought up to date right after each render (saves also set it directly, so a queued save never sees a stale row)
  useLayoutEffect(() => {
    rowRef.current = row;
  }, [row]);

  const setWork = useCallback((u: Partial<Work> | ((w: Work) => Partial<Work>)) => setWorkState((w) => ({ ...w, ...(typeof u === "function" ? u(w) : u) })), []);
  const setConfig = useCallback((fn: (c: ArtworkConfig) => ArtworkConfig) => setConfigState((c) => fn(c)), []);

  const replaceRow = useCallback((next: VersionRow) => setRows((list) => list.map((r) => (r.id === next.id ? next : r))), []);

  // writes to one draft happen one after another, so a slow save can never overtake a later one
  const save = useCallback(
    (patch: VersionPatch) => {
      const run = queue.current.then(async () => {
        const current = rowRef.current;
        if (!current) throw new Error("There is no draft to save to.");
        const next = await store.saveDraft(current.id, patch);
        rowRef.current = next;
        replaceRow(next);
        return next;
      });
      queue.current = run.catch(() => undefined);
      return run;
    },
    [store, replaceRow],
  );

  const putFile = useCallback(
    async (name: string, blob: Blob, contentType: string) => {
      const current = rowRef.current;
      if (!current) throw new Error("There is no draft to save to.");
      const path = versionFile(productId, current.id, name);
      await store.putFile(path, blob, contentType);
      return path;
    },
    [productId, store],
  );

  // bring the selected version's files back into memory
  useEffect(() => {
    const current = rowRef.current;
    if (!current) return;
    let alive = true;
    setError(null);
    setLoading("Loading…");
    const cfg = configOf(current, kind);
    setConfigState(cfg);
    restoreWork({ productId, productName, kind, variants, settings, store, worker, row: current, config: cfg, isPublished: published, isTemplate: props.isTemplate, approve: async () => {} }, (m) => alive && setLoading(m))
      .then((w) => {
        if (!alive) return;
        setWorkState({ ...emptyWork(), ...w });
        setStage(firstStage(current, missingGalleryKinds(kind, galleryRows.map((r) => r.path)).length === 0, kind));
      })
      .catch((e: Error) => alive && setError(`The saved files of this version could not be loaded: ${e.message}`))
      .finally(() => alive && setLoading(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  async function startVersion(from?: VersionRow) {
    setError(null);
    setBusy(from ? "Copying the original into a new version…" : "Creating a new draft…");
    try {
      const id = crypto.randomUUID();
      let next = await store.createDraft(id);
      if (from?.original_path) {
        const blob = await store.readFile(from.original_path);
        const path = versionFile(productId, id, from.original_path.split("/").pop()!);
        await store.putFile(path, blob, from.original_mime ?? "application/octet-stream");
        const old = configOf(from, kind);
        next = await store.saveDraft(id, {
          original_path: path, original_name: from.original_name, original_mime: from.original_mime, original_bytes: from.original_bytes, original_sha256: from.original_sha256,
          original_width_px: from.original_width_px, original_height_px: from.original_height_px, has_alpha: from.has_alpha, processing: "uploaded",
          config: { ...old, vector: undefined, print: { mode: "raster" } },
        });
      }
      rowRef.current = next;
      setRows((list) => [next, ...list]);
      setCurrentId(next.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function discard() {
    if (!row || row.status !== "draft") return;
    setBusy("Discarding the draft…");
    try {
      await store.discard(row.id);
      const rest = rows.filter((r) => r.id !== row.id);
      setRows(rest);
      setCurrentId(rest.find((r) => r.status === "approved")?.id ?? rest[0]?.id ?? null);
      if (!rest.length) setWorkState(emptyWork());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const approve = useCallback(async () => {
    const current = rowRef.current;
    if (!current) return;
    await queue.current;
    const next = await store.approve(current.id);
    rowRef.current = next;
    setRows((list) => list.map((r) => (r.id === next.id ? next : r.status === "approved" ? { ...r, status: "superseded" as const } : r)));
    props.onChanged?.();
  }, [store, props]);

  const publish = props.publishAction
    ? async (want: boolean, options?: { allowIncompleteGallery?: boolean }) => {
        const r = await props.publishAction!(want, options);
        if (!r.ok) throw new Error(r.error);
        setPublished(want);
        props.onChanged?.();
      }
    : undefined;

  const ctx: WizardCtx | null = row
    ? { productId, productName, kind, variants, settings, store, worker, row, save, putFile, work, setWork, config, setConfig, go: setStage, isPublished: published, isTemplate: props.isTemplate, approve, publish, gallery: props.gallery, galleryRows, setGalleryRows }
    : null;

  const stages: Array<{ id: StageId; label: string; done: boolean; open: boolean }> = [
    { id: "upload", label: "Upload", done: !!row?.original_path, open: true },
    ...(kind === "sticker" ? [{ id: "detect" as const, label: "Detect & cut out", done: !!work.source, open: !!work.original }] : []),
    { id: "prepare", label: kind === "sticker" ? "Border & cut path" : "Size & frame", done: work.preparedSaved, open: kind === "sticker" ? !!work.source && !!work.original : !!work.original },
    { id: "vectorize", label: "Vectorise", done: vectorDecided(row), open: work.preparedSaved },
    { id: "gallery", label: "Gallery", done: missingGalleryKinds(kind, galleryRows.map((r) => r.path)).length === 0 && !work.galleryStale, open: work.preparedSaved },
    { id: "review", label: "Review", done: row?.status === "approved", open: work.preparedSaved },
    { id: "publish", label: "Approve & publish", done: row?.status === "approved", open: work.preparedSaved },
  ];
  const editable = row?.status === "draft";

  return (
    <div className="space-y-6">
      <section aria-label="Versions" className="rounded-3xl bg-paper-white p-5 shadow-sm ring-1 ring-ink/5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Print artwork versions</h2>
            <p className="text-sm text-ink-muted">Each version is a complete, separate set of files. Orders stay linked to the version that was approved when they were placed.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {!rows.some((r) => r.status === "draft") && rows.find((r) => r.status === "approved" && r.original_path) && (
              <button type="button" disabled={!!busy} onClick={() => void startVersion(rows.find((r) => r.status === "approved"))} className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:opacity-50">Regenerate from the original</button>
            )}
            {!rows.some((r) => r.status === "draft") && (
              <button type="button" disabled={!!busy} onClick={() => void startVersion()} className="inline-flex h-10 items-center rounded-full border border-ink/15 bg-paper-white px-5 text-sm font-semibold transition hover:border-ink/35 hover:bg-white disabled:opacity-50">{rows.length ? "New version with a new original" : "Prepare production artwork"}</button>
            )}
            {editable && (
              <button type="button" disabled={!!busy} onClick={() => void discard()} className="inline-flex h-10 items-center rounded-full px-4 text-sm font-semibold text-blush-deep transition hover:bg-blush-soft/50 disabled:opacity-50">Discard this draft</button>
            )}
          </div>
        </div>
        {rows.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2" role="list">
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" aria-current={r.id === currentId} onClick={() => setCurrentId(r.id)} className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm transition ${r.id === currentId ? "border-ink bg-gold-soft/50" : "border-paper-line bg-white hover:border-ink/40"}`}>
                  <span className="font-semibold">Version {r.version}</span>
                  <StatusBadge tone={r.status === "approved" ? "live" : r.status === "draft" ? "warn" : "draft"}>{r.status === "approved" ? "Approved · used by orders" : r.status === "draft" ? "Draft" : "Superseded"}</StatusBadge>
                  <span className="hidden text-xs text-ink-muted sm:inline">{when.format(new Date(r.approved_at ?? r.updated_at))}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3"><Progress message={busy ?? loading} error={error} /></div>
        {!rows.length && !busy && <p className="mt-4 text-sm text-ink-muted">No production artwork has been prepared for this product yet. Start a draft to upload the artwork, prepare it for print and approve it.</p>}
      </section>

      <StageArea ctx={ctx} loading={loading} editable={editable} status={row?.status} stage={stage} stages={stages} kind={kind} setStage={setStage} />
      {loading && !error && <Card title="Loading"><Progress message={loading} /></Card>}
    </div>
  );
}

/**
 * The steps and the stage that is open. A child of its own, so the wizard context (which holds callbacks that
 * read the latest row from a ref) reaches it as a prop and is never inspected while the wizard renders.
 */
function StageArea({ ctx, loading, editable, status, stage, stages, kind, setStage }: { ctx: WizardCtx | null; loading: string | null; editable: boolean; status: string | undefined; stage: StageId; stages: Array<{ id: StageId; label: string; done: boolean; open: boolean }>; kind: ProductKind; setStage: (s: StageId) => void }) {
  if (!ctx || loading) return null;
  return (
    <>
      {!editable && (
        <Notice tone="info">
          {status === "approved" ? "This version is approved and frozen: orders use these exact files. You can review it and run a test sheet; to change anything, use “Regenerate from the original” to start a new version." : "This version was replaced by a newer approved version. It stays available for orders that were placed with it."}
        </Notice>
      )}
      <nav aria-label="Steps">
        <ol className="flex flex-wrap gap-2">
          {stages.map((s, i) => {
            const reachable = editable ? s.open : s.id === "review" || s.id === "publish";
            return (
              <li key={s.id}>
                <button type="button" disabled={!reachable} aria-current={stage === s.id ? "step" : undefined} onClick={() => setStage(s.id)} className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold transition disabled:opacity-40 ${stage === s.id ? "bg-ink text-paper" : "bg-paper-white ring-1 ring-ink/10 hover:ring-ink/30"}`}>
                  <span className={`grid size-5 place-items-center rounded-full text-[11px] ${stage === s.id ? "bg-paper text-ink" : s.done ? "bg-ink text-paper" : "bg-paper-deep"}`}>{s.done && stage !== s.id ? "✓" : i + 1}</span>
                  {s.label}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      {stage === "upload" && editable && <UploadStage ctx={ctx} />}
      {stage === "detect" && editable && kind === "sticker" && <DetectStage ctx={ctx} />}
      {stage === "prepare" && editable && <PrepareStage ctx={ctx} />}
      {stage === "vectorize" && editable && <VectorStage ctx={ctx} />}
      {stage === "gallery" && editable && <GalleryStage ctx={ctx} />}
      {(stage === "review" || (!editable && stage !== "publish")) && <ReviewStage ctx={ctx} />}
      {stage === "publish" && <PublishStage ctx={ctx} />}
    </>
  );
}
