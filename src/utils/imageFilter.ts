import { FilterSettings, FilterTargetColor } from '../types';

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) {
      h = 60 * (((gn - bn) / d) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / d + 2);
    } else {
      h = 60 * ((rn - gn) / d + 4);
    }
    if (h < 0) h += 360;
  }
  const s = max < 1e-6 ? 0 : d / max;
  return [h, s, max];
}

function isTargetColorPixel(
  r: number,
  g: number,
  b: number,
  targetColor: FilterTargetColor,
  sensitivity: number
): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;

  // Never classify neutral white/gray/black ink pixels as colored answer lines
  if (chroma < 14) return false;

  const sNorm = Math.max(0, Math.min(100, sensitivity));
  const [h, sat, val] = rgbToHsv(r, g, b);

  const satThreshold = Math.max(0.10, 0.44 - sNorm * 0.0033);
  const excessThreshold = Math.max(16, 78 - sNorm * 0.60);

  if (targetColor === 'red') {
    const redExcess = r - Math.max(g, b);
    const isRedHue = h <= 34 || h >= 312;
    if (redExcess >= excessThreshold && r > 72) return true;
    if (isRedHue && sat >= satThreshold && val >= 0.25 && chroma >= Math.max(16, excessThreshold * 0.62)) {
      return true;
    }
    return false;
  }

  if (targetColor === 'blue') {
    const blueExcess = b - Math.max(r, g * 0.88);
    const isBlueHue = h >= 182 && h <= 268;
    if (blueExcess >= excessThreshold && b > 65) return true;
    if (isBlueHue && sat >= satThreshold && val >= 0.22 && chroma >= Math.max(16, excessThreshold * 0.65)) {
      return true;
    }
    return false;
  }

  const chromaThreshold = Math.max(16, 74 - sNorm * 0.56);
  return sat >= satThreshold && chroma >= chromaThreshold && val >= 0.2;
}

/**
 * Checks if a dilation neighbor pixel carries residual color tint (e.g., JPEG pink/blue halo)
 * rather than being a neutral anti-aliased gray/black pixel belonging to an original question line.
 */
function hasResidualColorHalo(r: number, g: number, b: number, targetColor: FilterTargetColor): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const chroma = max - min;
  // Pure neutral gray/black pixels (R ≈ G ≈ B) belong to the original black question line -> ALWAYS preserve!
  if (chroma < 10) return false;
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  // Dark low-chroma pixels are dark original ink even with slight color bleed
  if (luma < 105 && chroma < 24) return false;

  if (targetColor === 'red') {
    return r - Math.min(g, b) >= 10 && r >= g && r >= b;
  }
  if (targetColor === 'blue') {
    return b - Math.min(r, g) >= 10 && b >= r;
  }
  return chroma >= 12;
}

function isNeutralDarkInk(r: number, g: number, b: number): boolean {
  const luma = 0.299 * r + 0.587 * g + 0.114 * b;
  const chroma = Math.max(r, g, b) - Math.min(r, g, b);
  return luma < 165 && chroma < 26;
}

// 8 directional unit-step axes (0°, 90°, ±45°, and ±26.6°/±63.4° for curved arcs & oblique lines)
const BRIDGE_DIRS: Array<[number, number]> = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
  [2, 1],
  [1, 2],
  [-1, 2],
  [2, -1],
];

/**
 * Pure pixel-buffer processor (testable in Node & runs identically in Canvas):
 * 1. Removes colored answer lines (`red` / `blue` / `all-color`).
 * 2. Smart chroma-aware edge dilation wipes JPEG halos WITHOUT damaging anti-aliased gray/black lines.
 * 3. Collinear Black-Line Crossing Repair: wherever a colored answer line crossed over an original
 *    black line/circle, detects collinear dark ink continuing on BOTH opposite sides of the gap
 *    and seamlessly reconstructs the black line so original figures never break!
 */
export function processAnswerPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  settings: FilterSettings
): void {
  if (!settings.enabled) return;

  const total = width * height;
  const mask = new Uint8Array(total);

  // Pass 1: Core target-color detection
  for (let i = 0; i < total; i++) {
    const idx = i * 4;
    if (data[idx + 3] < 10) continue;
    if (isTargetColorPixel(data[idx], data[idx + 1], data[idx + 2], settings.targetColor, settings.sensitivity)) {
      mask[i] = 1;
    }
  }

  // Pass 2: Chroma-aware halo dilation (0..3px) — NEVER erodes neutral gray/black edges!
  const dilation = Math.max(0, Math.min(3, Math.round(settings.dilation)));
  const finalMask = dilation > 0 ? new Uint8Array(mask) : mask;

  if (dilation > 0) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (mask[y * width + x] !== 1) continue;
        for (let dy = -dilation; dy <= dilation; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -dilation; dx <= dilation; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            if (dx * dx + dy * dy > dilation * dilation + 0.5) continue;
            const nPos = ny * width + nx;
            if (finalMask[nPos] === 1) continue;

            const pIdx = nPos * 4;
            if (hasResidualColorHalo(data[pIdx], data[pIdx + 1], data[pIdx + 2], settings.targetColor)) {
              finalMask[nPos] = 1;
            }
          }
        }
      }
    }
  }

  // Pass 3: Collinear Black-Line Crossing Repair (bridges gaps where red lines crossed black contours!)
  const bridgeEnabled = settings.bridgeBlackLines !== false;
  // Scale bridge search radius cleanly with image width (e.g. ~8px at 960px, ~14px at 2000px)
  const maxHalfSpan = Math.max(6, Math.min(14, Math.round((Math.max(width, height) / 960) * 7)));
  const maxTotalBridge = maxHalfSpan * 2;

  const repairedColors = bridgeEnabled ? new Int16Array(total).fill(-1) : null;

  if (bridgeEnabled && repairedColors) {
    const isInkAt = (px: number, py: number): boolean => {
      if (px < 0 || px >= width || py < 0 || py >= height) return false;
      const pos = py * width + px;
      if (finalMask[pos] === 1) return false;
      const pIdx = pos * 4;
      return isNeutralDarkInk(data[pIdx], data[pIdx + 1], data[pIdx + 2]);
    };

    // Walk along unit/fractional step (vx, vy) looking for nearest non-masked pixel that is dark ink
    // and verify the black stroke actually continues along that direction (rejecting perpendicular walls!).
    const findCollinearInkEndpoint = (
      sx: number,
      sy: number,
      vx: number,
      vy: number,
      sign: 1 | -1
    ): { dist: number; luma: number } | null => {
      const stepLen = Math.hypot(vx, vy);
      const ux = (vx / stepLen) * sign;
      const uy = (vy / stepLen) * sign;

      for (let d = 1; d <= maxHalfSpan; d++) {
        const cx = Math.round(sx + ux * d);
        const cy = Math.round(sy + uy * d);
        if (cx < 0 || cx >= width || cy < 0 || cy >= height) return null;
        const pos = cy * width + cx;
        if (finalMask[pos] === 1) continue; // still inside removed colored stroke

        const pIdx = pos * 4;
        if (!isNeutralDarkInk(data[pIdx], data[pIdx + 1], data[pIdx + 2])) {
          // Hit white paper first -> no black line crossing in this direction!
          return null;
        }

        // Verify collinear continuation of the black line/arc (at least 2 of the next 3-4 steps stay ink,
        // allowing ±1px perpendicular tolerance for slightly curved circles or anti-aliased thin lines)
        let contHits = 0;
        const pxPerpX = -uy;
        const pxPerpY = ux;
        for (const extra of [1, 2, 3, 4]) {
          const ex = sx + ux * (d + extra);
          const ey = sy + uy * (d + extra);
          const hitMain = isInkAt(Math.round(ex), Math.round(ey));
          const hitShift1 = isInkAt(Math.round(ex + pxPerpX), Math.round(ey + pxPerpY));
          const hitShift2 = isInkAt(Math.round(ex - pxPerpX), Math.round(ey - pxPerpY));
          if (hitMain || hitShift1 || hitShift2) {
            contHits++;
          }
        }
        if (contHits >= 2) {
          const luma = Math.round(0.299 * data[pIdx] + 0.587 * data[pIdx + 1] + 0.114 * data[pIdx + 2]);
          return { dist: d, luma };
        }
        return null;
      }
      return null;
    };

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const pos = y * width + x;
        if (finalMask[pos] !== 1) continue;

        let bestSpan = Infinity;
        let bestLuma = -1;

        for (let dIdx = 0; dIdx < BRIDGE_DIRS.length; dIdx++) {
          const [vx, vy] = BRIDGE_DIRS[dIdx];
          const fwd = findCollinearInkEndpoint(x, y, vx, vy, 1);
          if (!fwd) continue;
          const bwd = findCollinearInkEndpoint(x, y, vx, vy, -1);
          if (!bwd) continue;

          const span = fwd.dist + bwd.dist;
          if (span <= maxTotalBridge && span < bestSpan) {
            bestSpan = span;
            // Weighted average gray/black tone matching the surrounding original black line!
            const t = fwd.dist / span;
            bestLuma = Math.round(fwd.luma * (1 - t) + bwd.luma * t);
          }
        }

        if (bestLuma >= 0) {
          repairedColors[pos] = bestLuma;
        }
      }
    }
  }

  // Pass 4: Write output — repaired crossing pixels get smooth neutral black ink, others get clean white
  for (let i = 0; i < total; i++) {
    if (finalMask[i] !== 1) continue;
    const idx = i * 4;
    const rep = repairedColors ? repairedColors[i] : -1;
    if (rep >= 0) {
      data[idx] = rep;
      data[idx + 1] = rep;
      data[idx + 2] = rep;
      data[idx + 3] = 255;
    } else {
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = 255;
    }
  }
}

export function processAnswerImageToCanvas(
  source: HTMLImageElement | HTMLCanvasElement,
  settings: FilterSettings,
  maxDimension?: number
): HTMLCanvasElement {
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight : source.height;

  let outW = srcW;
  let outH = srcH;
  if (maxDimension && Math.max(srcW, srcH) > maxDimension) {
    const ratio = maxDimension / Math.max(srcW, srcH);
    outW = Math.max(1, Math.round(srcW * ratio));
    outH = Math.max(1, Math.round(srcH * ratio));
  }

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return canvas;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(source, 0, 0, outW, outH);

  if (!settings.enabled) {
    return canvas;
  }

  const imgData = ctx.getImageData(0, 0, outW, outH);
  processAnswerPixels(imgData.data, outW, outH, settings);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode canvas to PNG blob'));
    }, 'image/png');
  });
}
