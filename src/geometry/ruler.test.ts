import { describe, expect, it } from 'vitest';
import {
  constrainRulerSlideAlongRail,
  findNearestRulerEdge,
  getRulerWorldGeometry,
  hitTestRulerForHand,
  lockBackingRailForRuler,
  projectPointOntoRulerEdge,
  snapRulerAngle,
  WORLD_UNITS_PER_MM,
} from '../utils/rulerGeometry';
import {
  getCompassWorldPoints,
  hitTestCompassForHand,
  hitTestCompassForPen,
} from '../utils/compassGeometry';
import { CompassState, RulerState } from '../types';

function makeRuler(partial: Partial<RulerState> = {}): RulerState {
  return {
    visible: true,
    shape: 'straightedge',
    x: 600,
    y: 400,
    angleDeg: 0,
    railLocked: false,
    railEdgeIndex: 0,
    railOriginX: 600,
    railOriginY: 400,
    railSlideAngleDeg: 90,
    ...partial,
  };
}

describe('Authentic Exam Drafting Ruler, Backing Rail & Physical Compass', () => {
  it('straightedge spans exact 20cm (200mm) scale + physical margins at 4px/mm', () => {
    const ruler = makeRuler();
    const geom = getRulerWorldGeometry(ruler);
    // 200mm * 4px/mm = 800px scale + 2 * 12px end bevels = 824px
    expect(geom.edges[0].length).toBeCloseTo(200 * WORLD_UNITS_PER_MM + 24, 6);
  });

  it('snaps ruler rotation magnetically only when enabled (disabled in exam-sim)', () => {
    expect(snapRulerAngle(1.8, true)).toEqual({ angleDeg: 0, snappedDeg: 0 });
    expect(snapRulerAngle(43.2, true)).toEqual({ angleDeg: 45, snappedDeg: 45 });
    const unsnapped = snapRulerAngle(43.2, false);
    expect(unsnapped.snappedDeg).toBeNull();
    expect(unsnapped.angleDeg).toBeCloseTo(43.2, 6);
  });

  it('projects Apple Pencil strokes accurately onto ruler edge', () => {
    const ruler = makeRuler();
    const hit = findNearestRulerEdge(ruler, { x: 650, y: 356 }, 1, true);
    expect(hit).not.toBeNull();
    expect(hit!.projectedPoint.x).toBeCloseTo(650, 6);
    expect(hit!.projectedPoint.y).toBeCloseTo(366, 6);

    const rot45 = makeRuler({ angleDeg: 45 });
    const edge0 = getRulerWorldGeometry(rot45).edges[0];
    const pA = projectPointOntoRulerEdge(edge0, { x: 520, y: 320 }).point;
    const pB = projectPointOntoRulerEdge(edge0, { x: 680, y: 480 }).point;
    expect((pB.y - pA.y) / (pB.x - pA.x)).toBeCloseTo(1, 6);
  });

  it('backing rail (靠山尺) constrains straightedge & set-square to exact parallel sliding with 0° angle drift', () => {
    // 45° straightedge locked to perpendicular rail -> slides strictly along 135° (parallel 45° hatching!)
    const hatchRuler = lockBackingRailForRuler(makeRuler({ angleDeg: 45 }));
    expect(hatchRuler.railLocked).toBe(true);
    expect(hatchRuler.railSlideAngleDeg).toBeCloseTo(135, 6);

    // Arbitrary sloppy hand drag (dx = -40, dy = 120) projects purely onto 135° axis (-1/sqrt2, +1/sqrt2)
    const slid = constrainRulerSlideAlongRail(hatchRuler, -40, 120);
    expect(slid.angleDeg).toBe(45);
    const moveX = slid.x - hatchRuler.x;
    const moveY = slid.y - hatchRuler.y;
    // Dot with 45° ruler edge vector (1, 1) must be 0 (strictly perpendicular parallel offset!)
    expect(moveX + moveY).toBeCloseTo(0, 6);

    // 45° set-square with bottom leg (edge 0) on horizontal rail slides strictly horizontally (长对正!)
    const triLocked = lockBackingRailForRuler(makeRuler({ shape: 'triangle-45', angleDeg: 0 }), 0);
    const slidTri = constrainRulerSlideAlongRail(triLocked, 85, 33);
    expect(slidTri.x).toBeCloseTo(triLocked.x + 85, 6);
    expect(slidTri.y).toBeCloseTo(triLocked.y, 6);
  });

  it('physical compass/divider preserves exact span (宽相等) and detects hand grips vs pen arc sweep', () => {
    const compass: CompassState = {
      visible: true,
      cx: 400,
      cy: 500,
      radius: 120,
      legAngleDeg: 0,
      radiusLocked: true,
    };
    const pts = getCompassWorldPoints(compass);
    expect(pts.tip.x).toBeCloseTo(520, 6);
    expect(pts.tip.y).toBeCloseTo(500, 6);

    // Hand grabs top handle / needle / tip
    expect(hitTestCompassForHand(compass, pts.topHandle, 1)).toBe('handle');
    expect(hitTestCompassForHand(compass, pts.needle, 1)).toBe('needle');
    expect(hitTestCompassForHand(compass, pts.tip, 1)).toBe('tip');

    // Apple Pencil near tip locks onto exact compass radius ring
    const penHit = hitTestCompassForPen(compass, { x: 522, y: 504 }, 1);
    expect(penHit).not.toBeNull();
    expect(Math.hypot(penHit!.startPoint.x - compass.cx, penHit!.startPoint.y - compass.cy)).toBeCloseTo(
      compass.radius,
      6
    );
  });

  it('set-square cutout passes touch through cleanly', () => {
    const tri45 = makeRuler({ shape: 'triangle-45', x: 500, y: 400 });
    const triGeom = getRulerWorldGeometry(tri45);
    const cutoutCenter = triGeom.innerCutout!.reduce(
      (acc, p) => ({ x: acc.x + p.x / 3, y: acc.y + p.y / 3 }),
      { x: 0, y: 0 }
    );
    expect(hitTestRulerForHand(tri45, cutoutCenter, 1)).toBeNull();
  });
});
