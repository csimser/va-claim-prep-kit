import type { CanvasFactory } from "./canvas";

export const createBrowserCanvas: CanvasFactory = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return {
    width,
    height,
    canvas,
    getContext: (kind) => {
      const ctx = canvas.getContext(kind);
      if (!ctx) throw new Error("canvas 2d context is not available");
      return ctx;
    },
    toJpeg: (quality) =>
      new Promise((resolve, reject) => {
        canvas.toBlob(
          async (blob) => {
            if (!blob) {
              reject(new Error("jpeg encode failed"));
              return;
            }
            resolve(new Uint8Array(await blob.arrayBuffer()));
          },
          "image/jpeg",
          quality,
        );
      }),
  };
};
