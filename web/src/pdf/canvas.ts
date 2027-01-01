export type CanvasLike = {
  width: number;
  height: number;
  canvas: unknown;
  getContext(kind: "2d"): CanvasRenderingContext2D;
  toJpeg(quality: number): Promise<Uint8Array>;
};

export type CanvasFactory = (width: number, height: number) => CanvasLike;
