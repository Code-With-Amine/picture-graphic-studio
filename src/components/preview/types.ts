/** The customer's photo, decoded and shrunk. It never leaves the device. */
export interface Photo {
  /** Changes with every new photo so dependent state can reset. */
  id: string;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  name: string;
}
