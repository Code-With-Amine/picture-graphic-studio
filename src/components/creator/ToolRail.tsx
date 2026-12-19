"use client";

import { IconCrop, IconMove, IconPipette } from "./icons";
import { IconButton, cx } from "./ui";

export type ToolId = "move" | "inspect" | "crop";

const TOOLS: { id: ToolId; label: string; tip: string; key: string; icon: React.ReactNode }[] = [
  { id: "move", label: "Move and zoom", tip: "Move and zoom — drag to pan, scroll to zoom", key: "H", icon: <IconMove /> },
  { id: "inspect", label: "Inspect pixels", tip: "Inspect — read the colour under the cursor in both versions", key: "I", icon: <IconPipette /> },
  { id: "crop", label: "Crop", tip: "Crop the picture before it is processed", key: "C", icon: <IconCrop /> },
];

export function ToolRail({ tool, onTool, orientation, disabled }: { tool: ToolId; onTool: (t: ToolId) => void; orientation: "vertical" | "horizontal"; disabled?: boolean }) {
  return (
    <div role="toolbar" aria-label="Tools" aria-orientation={orientation} className={cx("flex items-center gap-1", orientation === "vertical" ? "flex-col" : "px-2 py-1.5")}>
      {TOOLS.map((t) => (
        <IconButton key={t.id} label={t.label} tip={t.tip} shortcut={t.key} side={orientation === "vertical" ? "right" : "bottom"} active={tool === t.id} disabled={disabled} onClick={() => onTool(t.id)}>
          {t.icon}
        </IconButton>
      ))}
    </div>
  );
}
