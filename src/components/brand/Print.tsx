import type { CSSProperties, ReactNode } from "react";

export type PrintFrame = "none" | "oak" | "ink" | "white";

/** A caller that positions the print itself (absolute, fixed, sticky) must not be overridden by our own `relative`. */
const SELF_POSITIONED = /(^|\s)(absolute|fixed|sticky|relative)(\s|$)/;

const FRAMES: Record<Exclude<PrintFrame, "none">, string> = {
  oak: "bg-[linear-gradient(135deg,#ecd8ab,#c9a466_42%,#e5c993_70%,#b8935a)]",
  ink: "bg-[linear-gradient(135deg,#353841,#17191e_55%,#2a2d35)]",
  white: "bg-[linear-gradient(135deg,#ffffff,#f1ece1)]",
};

/**
 * A print in soft studio light: matte paper (or a frame with a mat board), a glass sheen and a
 * layered warm shadow. Pass the artwork as children; it fills the A-series sheet.
 */
export function Print({
  children,
  frame = "none",
  className = "",
  style,
  ratio = "aspect-[300/424]",
}: {
  children: ReactNode;
  frame?: PrintFrame;
  className?: string;
  style?: CSSProperties;
  /** Tailwind aspect class for the sheet. */
  ratio?: string;
}) {
  const sheet = (
    <div className={`relative ${ratio} overflow-hidden ${frame === "none" ? "rounded-[3px]" : "rounded-[1px]"} bg-[#fffdf8]`}>
      {children}
      {/* Paper catches the light: a soft diagonal sheen. */}
      <div
        className="pointer-events-none absolute inset-0 mix-blend-soft-light"
        style={{ background: "linear-gradient(118deg, rgb(255 255 255 / 0.45), transparent 36%, transparent 64%, rgb(255 255 255 / 0.16))" }}
      />
    </div>
  );
  return (
    <div className={`${SELF_POSITIONED.test(className) ? "" : "relative"} ${className}`} style={style}>
      {frame === "none" ? (
        <div className="relative rounded-[3px] shadow-float ring-1 ring-ink/5">{sheet}</div>
      ) : (
        <div className={`relative rounded-[3px] p-[4.5%] shadow-float ${FRAMES[frame]}`}>
          <div className="bg-[#fffdf8] p-[7%] shadow-[inset_0_1px_3px_rgb(74_56_24/0.28)]">{sheet}</div>
          {/* Glazing: a faint reflection across the whole frame. */}
          <div
            className="pointer-events-none absolute inset-0 rounded-[3px]"
            style={{ background: "linear-gradient(125deg, rgb(255 255 255 / 0.32), transparent 30%, transparent 70%, rgb(255 255 255 / 0.1))" }}
          />
        </div>
      )}
    </div>
  );
}
