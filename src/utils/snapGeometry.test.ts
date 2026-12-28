import { describe, expect, it } from 'vitest';
import {
  collectSnapTargets,
  findNearestSnapTarget,
  snapPointAlongRulerEdge,
  snapRulerToNearbyPoint,
} from './snapGeometry';
import { getRulerWorldGeometry, lockBackingRailForRuler } from './rulerGeometry';
import { RulerState, StrokeEntity } from '../types';

function makeLine(id: string, x1: number, y1: number, x2: number, y2: number): StrokeEntity {
  return {
    id,
    kind: 'line',
    preset: 'thin-solid',
    color: '#334155',
    width: 1.3,
    points: [
      { x: x1, y: y1 },
      { x: x2, y: y2 },
    ],
  };
}

function makeDot(id: string, x: number, y: number): StrokeEntity {
  return {
    id,
    kind: 'point',
    preset: 'thick-solid',
    color: '#111827',
    width: 2.6,
    points: [{ x, y }],
  };
}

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

describe('Gentle Point, Intersection & Ruler Edge Micro-Snap Engine', () => {
  it('detects line-line intersections and snaps nearby pointer onto exact crossing', () => {
    const strokes: StrokeEntity[] = [
      makeLine('h', 100, 200, 500, 200),
      makeLine('v', 300, 50, 300, 400),
    ];
    const targets = collectSnapTargets(strokes, null);
    const hit = findNearestSnapTarget({ x: 304, y: 197 }, targets, 10);
    expect(hit).not.toBeNull();
    expect(hit!.kind).toBe('intersection');
    expect(hit!.x).toBeCloseTo(300, 6);
    expect(hit!.y).toBeCloseTo(200, 6);
  });

  it('snaps ruler-guided stroke start/end cleanly onto marked drafting point on the edge', () => {
    const ruler = makeRuler({ x: 500, y: 400, angleDeg: 0 }); // top edge is y = 366
    const edge = getRulerWorldGeometry(ruler).edges[0];
    const targets = collectSnapTargets([makeDot('d1', 420, 366)], null);

    const snapped = snapPointAlongRulerEdge(edge, { x: 425, y: 360 }, targets, 10);
    expect(snapped.snappedTarget).not.toBeNull();
    expect(snapped.point.x).toBeCloseTo(420, 6);
    expect(snapped.point.y).toBeCloseTo(366, 6);
  });

  it('gently seats sliding ruler edge against a marked point (both free and rail-locked)', () => {
    const targets = collectSnapTargets([makeDot('d1', 520, 363)], null);

    // Free straightedge top edge at y=366 is 3px away from dot at y=363 -> kisses y=363 exactly!
    const freeRes = snapRulerToNearbyPoint(makeRuler({ x: 500, y: 400 }), targets, 6);
    expect(freeRes.kissedTarget).not.toBeNull();
    const newTopY = getRulerWorldGeometry(freeRes.ruler).edges[0].p1.y;
    expect(newTopY).toBeCloseTo(363, 6);

    // Rail-locked 45° triangle sliding horizontally along bottom leg (edge 0):
    // Left vertical leg (edge 2) is at x = tri.x - 400/3. Kiss a dot 3px to the right while keeping y fixed!
    const tri = lockBackingRailForRuler(makeRuler({ shape: 'triangle-45', x: 500, y: 400 }), 0);
    const leftLegX = getRulerWorldGeometry(tri).edges[2].p1.x;
    const dotOnLeft = collectSnapTargets([makeDot('d2', leftLegX + 3.5, 350)], null);
    const railRes = snapRulerToNearbyPoint(tri, dotOnLeft, 6);
    expect(railRes.kissedTarget).not.toBeNull();
    expect(railRes.ruler.y).toBeCloseTo(tri.y, 6); // strictly stays on horizontal rail!
    expect(getRulerWorldGeometry(railRes.ruler).edges[2].p1.x).toBeCloseTo(leftLegX + 3.5, 6);
  });

  it('excludes a dragged point from snap targets so sub-millimeter sliding along ruler never sticks back', () => {
    const ruler = makeRuler({ x: 500, y: 400, angleDeg: 0 }); // top edge y = 366
    const edge = getRulerWorldGeometry(ruler).edges[0];
    const dot = makeDot('d-move', 420, 366);
    const otherDot = makeDot('d-other', 500, 366);

    const targetsWithoutSelf = collectSnapTargets([dot, otherDot], null, undefined, 'd-move');
    // Sliding 2px (0.5mm) right from 420 -> 422 must stay smoothly at 422, not snap back to 420
    const nudged = snapPointAlongRulerEdge(edge, { x: 422, y: 365 }, targetsWithoutSelf, 10);
    expect(nudged.snappedTarget).toBeNull();
    expect(nudged.point.x).toBeCloseTo(422, 6);
    expect(nudged.point.y).toBeCloseTo(366, 6);

    // Sliding near another dot at 500 still cleanly snaps to 500
    const nearOther = snapPointAlongRulerEdge(edge, { x: 497, y: 365 }, targetsWithoutSelf, 10);
    expect(nearOther.snappedTarget).not.toBeNull();
    expect(nearOther.point.x).toBeCloseTo(500, 6);
  });
});
