"use client";

import { useState } from "react";
import { relativeTime } from "@/lib/creator/format";
import { useObjectUrl } from "@/lib/creator/hooks";
import type { CreatorProject } from "@/lib/creator/projects";
import { IconShield, IconTrash } from "./icons";
import { Button, IconButton, Kbd } from "./ui";

export function ProjectsPanel({ projects, current, onOpen, onRemove, onNew, unavailable }: { projects: CreatorProject[]; current: string | null; onOpen: (id: string) => void; onRemove: (id: string) => void; onNew: () => void; unavailable: boolean }) {
  return (
    <div className="p-4">
      <Button variant="primary" className="w-full" onClick={onNew}>
        New project
      </Button>
      {unavailable && <p className="mt-3 rounded-xl border border-cs-gold/35 bg-cs-gold/10 px-3 py-2 text-[12.5px] text-cs-muted">Your browser isn&apos;t letting this site store projects (private browsing, or storage is full), so work can&apos;t be saved here.</p>}
      {projects.length === 0 ? (
        <p className="mt-6 text-center text-[13px] leading-relaxed text-cs-muted">Nothing here yet. Projects are saved automatically on this device as you work, so you can come back to them later.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {projects.map((p) => (
            <ProjectRow key={p.id} p={p} active={p.id === current} onOpen={() => onOpen(p.id)} onRemove={() => onRemove(p.id)} />
          ))}
        </ul>
      )}
      <p className="mt-6 flex items-start gap-2 text-[12px] leading-relaxed text-cs-muted">
        <IconShield size={15} className="mt-0.5 shrink-0" />
        Projects live only in this browser — nothing is uploaded. Clearing site data removes them.
      </p>
    </div>
  );
}

function ProjectRow({ p, active, onOpen, onRemove }: { p: CreatorProject; active: boolean; onOpen: () => void; onRemove: () => void }) {
  const url = useObjectUrl(p.thumb);
  const [confirm, setConfirm] = useState(false);
  return (
    <li className="cs-card flex items-center gap-3 !p-2" data-active={active || undefined}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="cs-checker-light block size-14 shrink-0 overflow-hidden rounded-lg" style={{ ["--t" as string]: "10px" } as React.CSSProperties}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="" className="size-full object-contain" draggable={false} />}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold">{p.name}</span>
          <span className="block text-[11.5px] text-cs-muted">
            {relativeTime(p.updatedAt)}
            {p.summary && ` · ${p.summary.kind}`}
          </span>
          {p.summary && (
            <span className="cs-num block text-[11.5px] text-cs-faint">
              {p.summary.colors} colours · {p.summary.shapes} shapes
            </span>
          )}
        </span>
      </button>
      {confirm ? (
        <span className="flex shrink-0 items-center gap-1">
          <Button className="!h-8 !px-2.5 !text-[12px]" onClick={onRemove}>
            Delete
          </Button>
          <Button variant="ghost" className="!h-8 !px-2 !text-[12px]" onClick={() => setConfirm(false)}>
            Keep
          </Button>
        </span>
      ) : (
        <IconButton label={`Delete ${p.name}`} onClick={() => setConfirm(true)}>
          <IconTrash size={16} />
        </IconButton>
      )}
    </li>
  );
}

const KEYS: [string, string][] = [
  ["H", "Move and zoom tool"],
  ["I", "Inspect pixel colours"],
  ["C", "Crop"],
  ["S", "Slide to compare"],
  ["D", "Side by side"],
  ["O", "Original only"],
  ["V", "Vector only"],
  ["0", "Fit to screen"],
  ["1", "Actual pixels (100%)"],
  ["+  −", "Zoom in / out"],
  ["Scroll", "Zoom to the cursor"],
  ["Drag", "Pan the picture"],
  ["Double-click", "Toggle 100% and fit"],
  ["F", "Focus mode (hide panels)"],
  ["Shift F", "Full screen"],
  ["Enter Esc", "Apply / cancel a crop"],
];

export function ShortcutsPanel() {
  return (
    <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-2.5 p-5 text-[13px]">
      {KEYS.map(([k, d]) => (
        <div key={k} className="contents">
          <dt className="flex gap-1">
            {k.split(/\s+/).map((part) => (
              <Kbd key={part}>{part}</Kbd>
            ))}
          </dt>
          <dd className="text-cs-muted">{d}</dd>
        </div>
      ))}
    </dl>
  );
}
