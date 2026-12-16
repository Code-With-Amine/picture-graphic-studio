declare module "imagetracerjs" {
  export interface ITColor {
    r: number;
    g: number;
    b: number;
    a: number;
  }

  export interface ITImageData {
    width: number;
    height: number;
    data: Uint8ClampedArray | number[];
  }

  export interface ITOptions {
    ltres?: number;
    qtres?: number;
    pathomit?: number;
    rightangleenhance?: boolean;
    colorsampling?: 0 | 1 | 2;
    numberofcolors?: number;
    mincolorratio?: number;
    colorquantcycles?: number;
    layering?: 0 | 1;
    strokewidth?: number;
    linefilter?: boolean;
    scale?: number;
    roundcoords?: number;
    viewbox?: boolean;
    desc?: boolean;
    blurradius?: number;
    blurdelta?: number;
    pal?: ITColor[];
  }

  export interface ITPath {
    isholepath: boolean;
    segments: unknown[];
  }

  export interface ITTraceData {
    width: number;
    height: number;
    palette: ITColor[];
    layers: ITPath[][];
  }

  interface ImageTracer {
    imagedataToTracedata(imgd: ITImageData, options?: ITOptions): ITTraceData;
    svgpathstring(td: ITTraceData, layer: number, path: number, options: ITOptions): string;
    checkoptions(options?: ITOptions): ITOptions;
  }

  const tracer: ImageTracer;
  export default tracer;
}
