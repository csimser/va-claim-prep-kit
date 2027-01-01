import { createCanvas } from "@napi-rs/canvas";
import type { CanvasFactory } from "./canvas";

export const createNodeCanvas: CanvasFactory = (width, height) => {
  const canvas = createCanvas(width, height);
  return {
    width,
    height,
    canvas,
    getContext: (kind) => canvas.getContext(kind) as unknown as CanvasRenderingContext2D,
    toJpeg: async (quality) => {
      const buf = canvas.toBuffer("image/jpeg", Math.round(quality * 100));
      return new Uint8Array(buf);
    },
  };
};
