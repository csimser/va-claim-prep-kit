const SAUVOLA_WINDOW = 41;
const SAUVOLA_K = 0.2;
const MIN_INK = 0.0002;
const MAX_INK = 0.35;

function grayFromImageData(data: ImageData): Uint8Array {
  const out = new Uint8Array(data.width * data.height);
  for (let i = 0, p = 0; i < data.data.length; i += 4, p++) {
    out[p] = Math.round(0.299 * data.data[i] + 0.587 * data.data[i + 1] + 0.114 * data.data[i + 2]);
  }
  return out;
}

function median3(src: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(src.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const vals: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx));
          const yy = Math.min(height - 1, Math.max(0, y + dy));
          vals.push(src[yy * width + xx]);
        }
      }
      vals.sort((a, b) => a - b);
      out[y * width + x] = vals[4];
    }
  }
  return out;
}

function sauvola(src: Uint8Array, width: number, height: number): Uint8Array {
  const radius = Math.floor(SAUVOLA_WINDOW / 2);
  const integral = new Float64Array((width + 1) * (height + 1));
  const integralSq = new Float64Array((width + 1) * (height + 1));
  for (let y = 1; y <= height; y++) {
    let row = 0;
    let rowSq = 0;
    for (let x = 1; x <= width; x++) {
      const v = src[(y - 1) * width + (x - 1)];
      row += v;
      rowSq += v * v;
      integral[y * (width + 1) + x] = integral[(y - 1) * (width + 1) + x] + row;
      integralSq[y * (width + 1) + x] = integralSq[(y - 1) * (width + 1) + x] + rowSq;
    }
  }

  const out = new Uint8Array(src.length);
  let ink = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const y0 = Math.max(0, y - radius);
      const x1 = Math.min(width, x + radius + 1);
      const y1 = Math.min(height, y + radius + 1);
      const count = (x1 - x0) * (y1 - y0);
      const sum =
        integral[y1 * (width + 1) + x1] -
        integral[y0 * (width + 1) + x1] -
        integral[y1 * (width + 1) + x0] +
        integral[y0 * (width + 1) + x0];
      const sumSq =
        integralSq[y1 * (width + 1) + x1] -
        integralSq[y0 * (width + 1) + x1] -
        integralSq[y1 * (width + 1) + x0] +
        integralSq[y0 * (width + 1) + x0];
      const mean = sum / count;
      const variance = Math.max(sumSq / count - mean * mean, 0);
      const thresh = mean * (1 + SAUVOLA_K * (Math.sqrt(variance) / 128 - 1));
      const paper = src[y * width + x] > thresh;
      out[y * width + x] = paper ? 255 : 0;
      if (!paper) ink += 1;
    }
  }
  const fraction = ink / src.length;
  if (fraction < MIN_INK || fraction > MAX_INK) return src;
  return out;
}

export function preprocessCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = source.getContext("2d");
  if (!ctx) return source;
  const image = ctx.getImageData(0, 0, source.width, source.height);
  const gray = median3(grayFromImageData(image), source.width, source.height);
  const cleaned = sauvola(gray, source.width, source.height);
  const out = document.createElement("canvas");
  out.width = source.width;
  out.height = source.height;
  const outCtx = out.getContext("2d");
  if (!outCtx) return source;
  const dest = outCtx.createImageData(source.width, source.height);
  for (let i = 0, p = 0; i < cleaned.length; i++, p += 4) {
    dest.data[p] = cleaned[i];
    dest.data[p + 1] = cleaned[i];
    dest.data[p + 2] = cleaned[i];
    dest.data[p + 3] = 255;
  }
  outCtx.putImageData(dest, 0, 0);
  return out;
}
