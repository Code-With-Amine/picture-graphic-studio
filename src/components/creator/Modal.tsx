"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { IconClose } from "./icons";
import { IconButton, cx } from "./ui";

/** A native <dialog>: focus is trapped, Esc closes it, and the page behind it is inert. */
export function Modal({
  open,
  onClose,
  title,
  variant = "center",
  width,
  children,
  light = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  variant?: "center" | "drawer";
  width?: string;
  children: ReactNode;
  /** A cream sheet (for the shop's own forms) instead of dark glass. */
  light?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Start on the panel itself, not on the first button (whose tooltip would pop up the moment the dialog opens).
      d.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
    }
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className={cx("cs-dialog", variant === "drawer" ? "cs-drawer" : "cs-center")}
      style={width ? ({ ["--w" as string]: width } as React.CSSProperties) : undefined}
    >
      {open && (
        <div data-autofocus tabIndex={-1} className={cx("relative flex max-h-[inherit] flex-col overflow-hidden outline-none", variant === "drawer" ? "h-full rounded-r-3xl" : "max-h-[calc(100dvh-1.5rem)] rounded-3xl", light ? "bg-paper text-ink shadow-2xl" : "cs-glass cs-panel")}>
          <div className={cx("flex shrink-0 items-center justify-between gap-3 px-5 py-3.5", light ? "border-b border-paper-line" : "border-b border-cs-line")}>
            <h2 className="font-display text-[16px] font-extrabold tracking-tight">{title}</h2>
            <IconButton label="Close" side="bottom" onClick={onClose} className={light ? "!text-ink-muted hover:!bg-ink/10 hover:!text-ink" : undefined}>
              <IconClose />
            </IconButton>
          </div>
          <div className="cs-scroll min-h-0 flex-1 overflow-y-auto">{children}</div>
        </div>
      )}
    </dialog>
  );
}
