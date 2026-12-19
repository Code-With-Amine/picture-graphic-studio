import type { ReactNode, SVGProps } from "react";
import { LogoMark } from "@/components/shop/Logo";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

function make(paths: ReactNode) {
  return function Icon({ size = 18, ...rest }: IconProps) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
        {paths}
      </svg>
    );
  };
}

export const IconMove = make(<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" />);
export const IconCrop = make(<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14" />);
export const IconPipette = make(<path d="m14.5 5.5 4 4M4 20l1-4 9.5-9.5a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L9 20l-5 0Z" />);
export const IconSlider = make(<path d="M3 5h18v14H3zM12 3v18M8.5 10.5 7 12l1.5 1.5M15.5 10.5 17 12l-1.5 1.5" />);
export const IconSplit = make(<path d="M3 5h8v14H3zM13 5h8v14h-8z" />);
export const IconImage = make(<><path d="M3 5h18v14H3z" /><path d="m3 16 5-5 4 4 3-3 6 6" /><circle cx="15.5" cy="9.5" r="1" fill="currentColor" stroke="none" /></>);
export const IconPen = make(<><circle cx="5" cy="19" r="2" /><circle cx="19" cy="5" r="2" /><path d="M7 17C9 8 14 16 17 7" /></>);
export const IconFit = make(<path d="M4 9V5h4M20 9V5h-4M4 15v4h4M20 15v4h-4M9 9h6v6H9z" />);
export const IconActual = make(<><path d="M5 5h14v14H5z" /><path d="M10 9.5 12 8v8" /></>);
export const IconZoomIn = make(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2M11 8.5v5M8.5 11h5" /></>);
export const IconZoomOut = make(<><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2M8.5 11h5" /></>);
export const IconFullscreen = make(<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />);
export const IconExitFullscreen = make(<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />);
export const IconFocus = make(<><path d="M3 5h18v14H3z" /><path d="M9 5v14M15 5v14" strokeDasharray="2 3" /></>);
export const IconFolder = make(<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />);
export const IconClock = make(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>);
export const IconUpload = make(<path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />);
export const IconDownload = make(<path d="M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />);
export const IconSpark = make(<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7z" />);
export const IconPalette = make(<><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.2-1-1.5-1-2.7 0-.9.8-1.5 1.7-1.5H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3Z" /><circle cx="7.5" cy="11" r="1" fill="currentColor" stroke="none" /><circle cx="10" cy="7.2" r="1" fill="currentColor" stroke="none" /><circle cx="14.5" cy="7.2" r="1" fill="currentColor" stroke="none" /></>);
export const IconLayers = make(<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12.5l9 5 9-5M3 16.5l9 5 9-5" />);
export const IconCurve = make(<><circle cx="5" cy="18" r="1.8" /><circle cx="19" cy="6" r="1.8" /><path d="M6.8 18C16 18 8 6 17.2 6" /></>);
export const IconBroom = make(<path d="M14 4l6 6M5 19l6-6m-2-2 4 4M4 20l2-6 6 6z" />);
export const IconCheckerboard = make(<><path d="M4 4h16v16H4z" /><path d="M4 12h8V4m0 16v-8h8" fill="currentColor" fillOpacity=".25" /></>);
export const IconCpu = make(<><path d="M7 7h10v10H7z" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>);
export const IconSliders = make(<path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6" />);
export const IconChevron = make(<path d="m6 9 6 6 6-6" />);
export const IconClose = make(<path d="M6 6l12 12M18 6 6 18" />);
export const IconCheck = make(<path d="m5 12.5 4.5 4.5L19 7.5" />);
export const IconInfo = make(<><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>);
export const IconReset = make(<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5" />);
export const IconTrash = make(<path d="M4 7h16M10 3h4M6 7l1 13h10l1-13M10 11v6M14 11v6" />);
export const IconPlus = make(<path d="M12 5v14M5 12h14" />);
export const IconBag = make(<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2" />);
export const IconBack = make(<path d="M15 5l-7 7 7 7" />);
export const IconKeyboard = make(<><path d="M3 6h18v12H3z" /><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" /></>);
export const IconWarn = make(<path d="M12 4 2.5 20h19L12 4ZM12 10v4M12 17h.01" />);
export const IconShield = make(<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" />);
export const IconFrame = make(<><path d="M4 4h16v16H4z" /><path d="M8 8h8v8H8z" /></>);
export const IconFile = make(<path d="M6 3h8l4 4v14H6zM14 3v4h4" />);
export const IconCopy = make(<path d="M8 8h11v12H8zM5 16V4h11" />);

/** The StreamSphere mark (kept in step with `components/shop/Logo.tsx`). */
/** The StreamSphere mark (the shop's sphere coin) inside a thin pearl ring, for the studio bar. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <span className="inline-flex shrink-0 rounded-full p-px shadow-[0_4px_12px_-6px_rgb(74_56_24/0.5)]" style={{ width: size, height: size, background: "var(--cs-iris)" }}>
      <LogoMark size={size - 2} />
    </span>
  );
}
