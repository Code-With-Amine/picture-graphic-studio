/** The finished, framed vector graphic — what the print-order panel (and any future publish step) works with. */
export interface StudioGraphic {
  /** Framed SVG markup, ready to export. */
  svg: string;
  /** The same SVG as an object URL, for showing it in an <img>. */
  url: string;
  /** Size of the canvas in px (PNG/JPEG exports multiply this by their scale). */
  width: number;
  height: number;
  /** File-name-safe base taken from the uploaded picture's name. */
  baseName: string;
  /** Backdrop colour — the fill behind transparent areas in JPEG. */
  background: string;
}
