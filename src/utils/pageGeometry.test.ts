import { describe, it, expect } from 'vitest';
import { contain, drawAnswer, fitScale } from './pageGeometry';
import { buildSceneQ3A } from '../geometry/scenes';

describe('Imported drawings and viewport', () => {
  it.each([[400, 1200], [2800, 400], [913, 701]])('keeps %i × %i undistorted', (w, h) => {
    const page = contain(w, h);
    expect(page.width / page.height).toBeCloseTo(w / h, 10);
    expect(page.width).toBeLessThanOrEqual(1200.00001);
    expect(page.height).toBeLessThanOrEqual(2200.00001);
    for (const [vw, vh] of [[1128, 778], [755, 1138]]) {
      const zoom = fitScale(vw, vh, page.width, page.height);
      expect(page.width * zoom).toBeLessThanOrEqual(vw - 79.99);
      expect(page.height * zoom).toBeLessThanOrEqual(vh - 79.99);
    }
  });

  it('contains an independent answer and registers a filtered original exactly', () => {
    const calls: number[][] = [];
    const ctx = { drawImage: (_img: unknown, ...args: number[]) => calls.push(args) } as unknown as CanvasRenderingContext2D;
    const img = { naturalWidth: 600, naturalHeight: 900 } as HTMLImageElement;
    drawAnswer(ctx, img, 1200, 600, false);
    drawAnswer(ctx, img, 1200, 600, true);
    expect(calls).toEqual([[-200, -300, 400, 600], [-600, -300, 1200, 600]]);
  });
});

it('Q3-A solid junction interrupts both vertical silhouettes at the rim', () => {
  const scene = buildSceneQ3A('solid-solid');
  const contours = scene.basePrimitives.flatMap((p) => {
    if (p.kind === 'segment' && p.role === 'visible') return [[p.p1, p.p2]];
    if (p.kind !== 'polyline' || p.role !== 'visible') return [];
    const pts = p.closed ? [...p.points, p.points[0]] : p.points;
    return pts.slice(1).map((b, i) => [pts[i], b]);
  });
  for (const x of [267, 463]) {
    const vertical = contours.filter(([a,b]) => a.x === x && b.x === x && Math.min(a.y,b.y) < 430)
      .map(([a,b]) => [Math.min(a.y,b.y), Math.max(a.y,b.y)]).sort((a,b) => a[0]-b[0]);
    expect(vertical).toEqual([[165,238], [354,430]]);
  }
});
