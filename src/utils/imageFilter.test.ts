import { describe, expect, it } from 'vitest';
import { processAnswerPixels } from './imageFilter';

function makeBlankRgba(w: number, h: number): Uint8ClampedArray {
  const buf = new Uint8ClampedArray(w * h * 4);
  buf.fill(255);
  return buf;
}

function setPx(buf: Uint8ClampedArray, w: number, x: number, y: number, r: number, g: number, b: number) {
  const idx = (y * w + x) * 4;
  buf[idx] = r;
  buf[idx + 1] = g;
  buf[idx + 2] = b;
  buf[idx + 3] = 255;
}

function getLuma(buf: Uint8ClampedArray, w: number, x: number, y: number): number {
  const idx = (y * w + x) * 4;
  return 0.299 * buf[idx] + 0.587 * buf[idx + 1] + 0.114 * buf[idx + 2];
}

describe('Red-Line Removal & Black-Line Crossing Repair Filter', () => {
  it('removes a vertical red line crossing a horizontal black line while healing the black crossing completely', () => {
    const w = 80;
    const h = 80;
    const buf = makeBlankRgba(w, h);

    // Draw horizontal black original line at y = 40..41 (x = 10..70)
    for (let x = 10; x <= 70; x++) {
      setPx(buf, w, x, 40, 20, 20, 20);
      setPx(buf, w, x, 41, 20, 20, 20);
    }

    // Draw vertical red answer line at x = 39..41 (y = 10..70), OVERWRITING the black line at the crossing!
    for (let y = 10; y <= 70; y++) {
      setPx(buf, w, 39, y, 225, 30, 30);
      setPx(buf, w, 40, y, 225, 30, 30);
      setPx(buf, w, 41, y, 225, 30, 30);
    }

    processAnswerPixels(buf, w, h, {
      enabled: true,
      targetColor: 'red',
      sensitivity: 52,
      dilation: 1,
      bridgeBlackLines: true,
    });

    // Red line away from black crossing must be completely wiped to pure white
    expect(getLuma(buf, w, 40, 20)).toBeGreaterThan(250);
    expect(getLuma(buf, w, 40, 60)).toBeGreaterThan(250);

    // Black horizontal line right through the crossing (x = 39, 40, 41, y = 40) must be healed & unbroken!
    expect(getLuma(buf, w, 39, 40)).toBeLessThan(60);
    expect(getLuma(buf, w, 40, 40)).toBeLessThan(60);
    expect(getLuma(buf, w, 41, 40)).toBeLessThan(60);
  });

  it('heals a black circle crossed by a vertical red answer chord (like cylinder top-view cut)', () => {
    const w = 120;
    const h = 120;
    const buf = makeBlankRgba(w, h);
    const cx = 60;
    const cy = 60;
    const R = 36;

    // Draw 2px thick black circle
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = Math.abs(Math.hypot(x - cx, y - cy) - R);
        if (d <= 1.1) {
          setPx(buf, w, x, y, 18, 18, 18);
        }
      }
    }

    // Draw vertical red chord at x = 60 (width 3px) cutting top and bottom of circle!
    for (let y = 20; y <= 100; y++) {
      setPx(buf, w, 59, y, 220, 35, 35);
      setPx(buf, w, 60, y, 220, 35, 35);
      setPx(buf, w, 61, y, 220, 35, 35);
    }

    processAnswerPixels(buf, w, h, {
      enabled: true,
      targetColor: 'red',
      sensitivity: 52,
      dilation: 1,
      bridgeBlackLines: true,
    });

    // Interior of circle where red chord passed must be clean white
    expect(getLuma(buf, w, 60, 60)).toBeGreaterThan(250);

    // Top crossing (60, 24) and bottom crossing (60, 96) of the black circle must be restored dark ink!
    expect(getLuma(buf, w, 60, 24)).toBeLessThan(80);
    expect(getLuma(buf, w, 60, 96)).toBeLessThan(80);
  });

  it('wipes pink JPEG halo during dilation while preserving neutral anti-aliased gray ink pixels', () => {
    const w = 40;
    const h = 40;
    const buf = makeBlankRgba(w, h);

    // Red pixel at (20, 20), pink halo at (21, 20), neutral gray anti-aliased black edge at (19, 20)
    setPx(buf, w, 20, 20, 220, 30, 30);
    setPx(buf, w, 21, 20, 245, 205, 205); // pink halo
    setPx(buf, w, 19, 20, 140, 140, 140); // neutral gray edge of black line

    processAnswerPixels(buf, w, h, {
      enabled: true,
      targetColor: 'red',
      sensitivity: 52,
      dilation: 1,
      bridgeBlackLines: false,
    });

    // Red core and pink halo both wiped to white
    expect(getLuma(buf, w, 20, 20)).toBeGreaterThan(250);
    expect(getLuma(buf, w, 21, 20)).toBeGreaterThan(250);
    // Neutral gray anti-aliased ink pixel MUST remain intact!
    expect(getLuma(buf, w, 19, 20)).toBeCloseTo(140, 0);
  });

  it('does NOT falsely connect two close parallel vertical black walls crossed by a horizontal red line', () => {
    const w = 60;
    const h = 60;
    const buf = makeBlankRgba(w, h);

    // Two thin parallel vertical black walls at x = 25 and x = 31 (6px apart)
    for (let y = 10; y <= 50; y++) {
      setPx(buf, w, 25, y, 20, 20, 20);
      setPx(buf, w, 31, y, 20, 20, 20);
    }
    // Horizontal red line bridging them at y = 30 (x = 26..30)
    for (let x = 26; x <= 30; x++) {
      setPx(buf, w, x, 30, 220, 30, 30);
    }

    processAnswerPixels(buf, w, h, {
      enabled: true,
      targetColor: 'red',
      sensitivity: 52,
      dilation: 1,
      bridgeBlackLines: true,
    });

    // Open gap between the two vertical walls at (28, 30) must stay WHITE, not falsely turned black!
    expect(getLuma(buf, w, 28, 30)).toBeGreaterThan(250);
    // Both vertical black walls stay intact
    expect(getLuma(buf, w, 25, 30)).toBeLessThan(60);
    expect(getLuma(buf, w, 31, 30)).toBeLessThan(60);
  });
});
