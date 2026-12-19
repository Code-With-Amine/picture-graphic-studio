"use client";

import Link from "next/link";
import { useRef } from "react";
import { ACCEPT_ATTR } from "@/lib/creator/intake";
import { IconClock, IconDownload, IconFocus, IconKeyboard, IconUpload, Mark } from "./icons";
import { Button, IconButton, cx } from "./ui";

export type StatusTone = "idle" | "work" | "ok" | "err";

export function TopBar({
  fileName,
  dims,
  status,
  hasSource,
  focus,
  onFocus,
  onOpenFile,
  onProjects,
  onShortcuts,
  onExport,
  canExport,
}: {
  fileName: string | null;
  dims: string | null;
  status: { tone: StatusTone; text: string } | null;
  hasSource: boolean;
  focus: boolean;
  onFocus: () => void;
  onOpenFile: (f: File) => void;
  onProjects: () => void;
  onShortcuts: () => void;
  onExport: () => void;
  canExport: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <header className="cs-glass relative z-30 flex h-14 shrink-0 items-center gap-3 rounded-none border-x-0 border-t-0 px-3 sm:px-4">
      <Link href="/" className="group flex items-center gap-2.5 rounded-xl py-1 pr-2" aria-label="StreamSphere home">
        <Mark size={30} />
        <span className="hidden leading-none sm:block">
          <span className="block text-[15px] font-semibold tracking-[-0.015em]">StreamSphere</span>
          <span className="mt-0.5 block text-[10.5px] font-semibold uppercase tracking-[0.18em] text-cs-muted">Creator Studio</span>
        </span>
      </Link>

      <nav aria-label="StreamSphere" className="hidden items-center gap-0.5 xl:flex">
        {[
          { href: "/products", label: "Shop" },
          { href: "/preview", label: "Room preview" },
        ].map((l) => (
          // the shop pages are heavy and unrelated to the picture being edited, so they are not prefetched
          <Link key={l.href} href={l.href} prefetch={false} className="rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-cs-muted transition-colors hover:bg-ink/[0.05] hover:text-cs-text">
            {l.label}
          </Link>
        ))}
      </nav>

      <div className="mx-1 hidden h-6 w-px bg-cs-line-strong md:block" aria-hidden="true" />

      <div className="flex min-w-0 flex-1 items-center gap-3">
        {fileName && (
          <p className="hidden min-w-0 truncate text-[13px] md:block" title={fileName}>
            <span className="font-semibold">{fileName}</span>
            {dims && <span className="cs-num ml-2 font-mono text-[12px] text-cs-muted">{dims}</span>}
          </p>
        )}
        {status && (
          <span
            role="status"
            aria-live="polite"
            className={cx(
              "inline-flex max-w-full items-center gap-2 truncate rounded-full border px-3 py-1 text-[12px] font-semibold",
              status.tone === "ok" && "border-cs-ok/30 bg-cs-ok/10 text-cs-ok",
              status.tone === "work" && "border-cs-violet/35 bg-cs-violet/10 text-cs-text",
              status.tone === "err" && "border-cs-err/40 bg-cs-err/10 text-cs-err",
              status.tone === "idle" && "border-cs-line bg-ink/[0.04] text-cs-muted",
            )}
          >
            <span className={cx("size-1.5 shrink-0 rounded-full", status.tone === "ok" && "bg-cs-ok", status.tone === "work" && "animate-pulse bg-cs-violet", status.tone === "err" && "bg-cs-err", status.tone === "idle" && "bg-cs-faint")} />
            <span className="truncate">{status.text}</span>
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button onClick={() => input.current?.click()} className="!px-2.5 sm:!px-3.5" aria-label={hasSource ? "Open another picture" : "Open a picture"}>
          <IconUpload size={16} />
          <span className="hidden sm:inline">{hasSource ? "Replace" : "Open"}</span>
        </Button>
        <input
          ref={input}
          type="file"
          accept={ACCEPT_ATTR}
          className="sr-only"
          aria-label="Open a picture"
          tabIndex={-1}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onOpenFile(f);
            e.target.value = "";
          }}
        />
        <IconButton label="Projects" tip="Recent projects" side="bottom" onClick={onProjects}>
          <IconClock />
        </IconButton>
        <span className="hidden items-center gap-1 lg:flex">
          <IconButton label="Focus mode" tip="Hide the panels" shortcut="F" side="bottom" active={focus} onClick={onFocus} disabled={!hasSource}>
            <IconFocus />
          </IconButton>
          <IconButton label="Keyboard shortcuts" shortcut="?" side="bottom" onClick={onShortcuts}>
            <IconKeyboard />
          </IconButton>
        </span>
        <Button variant="primary" onClick={onExport} disabled={!hasSource || !canExport} className="ml-1">
          <IconDownload size={16} />
          <span className="hidden sm:inline">Export</span>
        </Button>
      </div>
    </header>
  );
}
