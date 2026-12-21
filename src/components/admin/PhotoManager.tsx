"use client";

import Image from "next/image";
import { useId, useRef, useState } from "react";
import { ArrowLeftIcon, ArrowRightIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import { IMAGE_ACCEPT } from "@/lib/admin/upload";
import { galleryInfo, galleryKindOf } from "@/lib/gallery/kinds";
import type { FormImage } from "./product-form-types";
import { inputClass } from "./ui";

interface PhotosProps {
  images: FormImage[];
  max: number;
  error?: string;
  onAdd: (files: File[]) => void;
  onRemove: (key: string) => void;
  onMove: (key: string, delta: -1 | 1) => void;
  onAlt: (key: string, alt: string) => void;
}

function DropZone({
  id,
  label,
  hint,
  multiple,
  onFiles,
  disabled,
}: {
  id: string;
  label: string;
  hint: string;
  multiple: boolean;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        if (!disabled) onFiles(Array.from(e.dataTransfer.files));
      }}
      className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition ${
        over ? "border-ink bg-gold/20" : "border-paper-line bg-paper/60"
      } ${disabled ? "opacity-50" : ""}`}
    >
      <UploadIcon size={26} className="text-ink-muted" />
      <label htmlFor={id} className="mt-3 cursor-pointer text-sm font-semibold underline underline-offset-4">
        {label}
      </label>
      <p className="mt-1 text-xs text-ink-muted">{hint}</p>
      <input
        ref={input}
        id={id}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          onFiles(Array.from(e.target.files ?? []));
          e.target.value = "";
        }}
      />
    </div>
  );
}

export function PhotoManager({ images, max, error, onAdd, onRemove, onMove, onAlt }: PhotosProps) {
  const id = useId();
  return (
    <div>
      {images.length > 0 && (
        <ul className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((img, i) => (
            <li key={img.key} className="rounded-2xl border border-paper-line bg-paper/50 p-3">
              <div className="relative aspect-[4/5] overflow-hidden rounded-xl bg-paper-deep">
                {/* Unsaved photos are blob: URLs, which next/image cannot optimise. */}
                <Image src={img.url} alt={img.alt || `Photo ${i + 1}`} fill sizes="240px" unoptimized={img.url.startsWith("blob:") || !!galleryKindOf(img.path)} className="object-cover" />
                {i === 0 && <span className="absolute left-2 top-2 rounded-full bg-ink px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-gold">Cover</span>}
                {galleryKindOf(img.path) && <span className="absolute right-2 top-2 rounded-full bg-sky-soft px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-sky-deep">Generated · {galleryInfo(galleryKindOf(img.path)!).label}</span>}
                {!img.path && <span className="absolute bottom-2 left-2 rounded-full bg-gold px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">Uploads on save</span>}
              </div>
              <label htmlFor={`${id}-alt-${img.key}`} className="mt-3 block text-xs font-semibold text-ink-muted">
                Describe this photo (for accessibility &amp; search)
              </label>
              <input
                id={`${id}-alt-${img.key}`}
                value={img.alt}
                onChange={(e) => onAlt(img.key, e.target.value)}
                maxLength={200}
                placeholder="A3 poster of a desert at dusk"
                className={`${inputClass} mt-1`}
              />
              <div className="mt-3 flex items-center justify-between">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => onMove(img.key, -1)}
                    disabled={i === 0}
                    className="inline-flex size-9 items-center justify-center rounded-full border border-paper-line transition hover:border-ink disabled:opacity-35"
                    aria-label={`Move photo ${i + 1} earlier`}
                  >
                    <ArrowLeftIcon size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMove(img.key, 1)}
                    disabled={i === images.length - 1}
                    className="inline-flex size-9 items-center justify-center rounded-full border border-paper-line transition hover:border-ink disabled:opacity-35"
                    aria-label={`Move photo ${i + 1} later`}
                  >
                    <ArrowRightIcon size={16} />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(img.key)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-ink-muted transition hover:bg-ink/6 hover:text-blush-deep"
                  aria-label={`Remove photo ${i + 1}`}
                >
                  <TrashIcon size={15} /> Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mb-3 text-sm font-medium text-blush-deep">
          {error}
        </p>
      )}
      <DropZone
        id={`${id}-add`}
        label={images.length ? "Add more photos" : "Choose photos"}
        hint={`or drop them here · JPEG, PNG, WebP or AVIF · up to ${max} photos · they're resized for the web automatically`}
        multiple
        onFiles={onAdd}
        disabled={images.length >= max}
      />
    </div>
  );
}

export function ArtworkField({
  url,
  pending,
  onPick,
  onClear,
}: {
  url: string | null;
  pending: boolean;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  const id = useId();
  return (
    <div className="grid items-start gap-5 sm:grid-cols-[11rem_1fr]">
      <div className="relative aspect-[4/5] overflow-hidden rounded-2xl border border-paper-line bg-[conic-gradient(#ebe5d6_25%,#f5f1e8_0_50%,#ebe5d6_0_75%,#f5f1e8_0)] bg-[length:20px_20px]">
        {url ? (
          <Image src={url} alt="Preview artwork" fill sizes="176px" unoptimized={url.startsWith("blob:")} className="object-contain" />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-ink-muted">No artwork — the first photo is used instead</span>
        )}
        {pending && <span className="absolute bottom-2 left-2 rounded-full bg-gold px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">Uploads on save</span>}
      </div>
      <div>
        <DropZone id={`${id}-artwork`} label={url ? "Replace the artwork" : "Choose the artwork"} hint="Just the poster or sticker itself — no frame, no background. A PNG or WebP with a transparent background is ideal." multiple={false} onFiles={(f) => f[0] && onPick(f[0])} />
        {url && (
          <button type="button" onClick={onClear} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted hover:text-blush-deep">
            <TrashIcon size={15} /> Remove the artwork
          </button>
        )}
      </div>
    </div>
  );
}
