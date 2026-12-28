import { CompassState, Point2D, RulerState, StrokeEntity, VectorScene } from '../types';
import { dist2, intersectSegments2D } from '../geometry/math';
import { getRulerWorldGeometry, RulerEdge } from './rulerGeometry';

export type SnapTargetKind = 'point' | 'intersection' | 'endpoint' | 'vertex';

export interface SnapTarget {
  x: number;
  y: number;
  kind: SnapTargetKind;
}

const PRIORITY_BONUS: Record<SnapTargetKind, number> = {
  point: 0,
  intersection: 0.6,
  vertex: 1.0,
  endpoint: 1.4,
};

/**
 * Collects gentle precision snap anchors from the user's marked dots, line endpoints,
 * line-line intersections, Mode A base vertices, and compass center.
 */
export function collectSnapTargets(
  strokes: StrokeEntity[],
  vectorScene: VectorScene | null,
  compass?: CompassState,
  excludeStrokeId?: string | null
): SnapTarget[] {
  const targets: SnapTarget[] = [];
  const lineSegs: Array<[Point2D, Point2D]> = [];

  for (const s of strokes) {
    if (s.kind === 'eraser-pixel') continue;
    if (excludeStrokeId && s.id === excludeStrokeId) continue;
    if (s.kind === 'point' && s.points.length >= 1) {
      targets.push({ x: s.points[0].x, y: s.points[0].y, kind: 'point' });
    } else if (s.kind === 'line' && s.points.length >= 2) {
      targets.push({ x: s.points[0].x, y: s.points[0].y, kind: 'endpoint' });
      targets.push({ x: s.points[1].x, y: s.points[1].y, kind: 'endpoint' });
      lineSegs.push([s.points[0], s.points[1]]);
    } else if ((s.kind === 'circle' || s.kind === 'arc') && s.points.length >= 1) {
      targets.push({ x: s.points[0].x, y: s.points[0].y, kind: 'endpoint' });
    }
  }

  // Pairwise intersections of user-drawn straight lines (capped to latest 160 segments for <0.2ms speed)
  const recentLines = lineSegs.length > 160 ? lineSegs.slice(-160) : lineSegs;
  for (let i = 0; i < recentLines.length; i++) {
    const [a1, a2] = recentLines[i];
    for (let j = i + 1; j < recentLines.length; j++) {
      const [b1, b2] = recentLines[j];
      const hit = intersectSegments2D(a1, a2, b1, b2);
      if (hit) {
        targets.push({ x: hit.point.x, y: hit.point.y, kind: 'intersection' });
      }
    }
  }

  // Mode A base scene vertices & axis intersections (for clean alignment to given problem points)
  if (vectorScene) {
    for (const prim of vectorScene.basePrimitives) {
      if (prim.kind === 'point') {
        targets.push({ x: prim.p.x, y: prim.p.y, kind: 'vertex' });
      } else if (prim.kind === 'polyline') {
        for (const p of prim.points) {
          targets.push({ x: p.x, y: p.y, kind: 'vertex' });
        }
      } else if (prim.kind === 'circle') {
        targets.push({ x: prim.center.x, y: prim.center.y, kind: 'vertex' });
      }
    }
  }

  if (compass?.visible) {
    targets.push({ x: compass.cx, y: compass.cy, kind: 'point' });
  }

  return targets;
}

/**
 * Finds the best snap target within `maxDistWorld` of `pt`.
 */
export function findNearestSnapTarget(
  pt: Point2D,
  targets: SnapTarget[],
  maxDistWorld: number
): SnapTarget | null {
  let best: SnapTarget | null = null;
  let bestScore = Infinity;

  for (const t of targets) {
    const d = dist2(pt, t);
    if (d <= maxDistWorld) {
      const score = d + PRIORITY_BONUS[t.kind];
      if (score < bestScore) {
        bestScore = score;
        best = t;
      }
    }
  }
  return best;
}

/**
 * Projects `rawPt` onto a locked ruler edge, and gently snaps along the edge to any
 * marked point / intersection / endpoint sitting near that edge!
 */
export function snapPointAlongRulerEdge(
  edge: RulerEdge,
  rawPt: Point2D,
  targets: SnapTarget[],
  maxDistWorld: number
): { point: Point2D; snappedTarget: SnapTarget | null } {
  const vx = rawPt.x - edge.p1.x;
  const vy = rawPt.y - edge.p1.y;
  const rawAlong = Math.max(0, Math.min(edge.length, vx * edge.dir.x + vy * edge.dir.y));

  let bestTarget: SnapTarget | null = null;
  let bestAlong = rawAlong;
  let bestScore = Infinity;

  for (const t of targets) {
    const tx = t.x - edge.p1.x;
    const ty = t.y - edge.p1.y;
    const tAlong = tx * edge.dir.x + ty * edge.dir.y;
    if (tAlong < -2 || tAlong > edge.length + 2) continue;

    const perpDist = Math.abs(tx * edge.outwardNormal.x + ty * edge.outwardNormal.y);
    if (perpDist > maxDistWorld * 0.85) continue;

    const alongDist = Math.abs(tAlong - rawAlong);
    if (alongDist <= maxDistWorld) {
      const score = alongDist + perpDist * 0.5 + PRIORITY_BONUS[t.kind];
      if (score < bestScore) {
        bestScore = score;
        bestTarget = t;
        bestAlong = Math.max(0, Math.min(edge.length, tAlong));
      }
    }
  }

  return {
    point: {
      x: edge.p1.x + edge.dir.x * bestAlong,
      y: edge.p1.y + edge.dir.y * bestAlong,
    },
    snappedTarget: bestTarget,
  };
}

/**
 * Gently seats a sliding ruler's guiding edge right against a nearby marked point / vertex / endpoint
 * (just like feeling a plastic ruler edge kiss a tiny pin on paper).
 * Respects `ruler.railLocked` by sliding strictly along `railSlideAngleDeg`!
 */
export function snapRulerToNearbyPoint(
  ruler: RulerState,
  targets: SnapTarget[],
  maxDistWorld: number
): { ruler: RulerState; kissedTarget: SnapTarget | null } {
  if (!ruler.visible || targets.length === 0) {
    return { ruler, kissedTarget: null };
  }

  const geom = getRulerWorldGeometry(ruler);
  let bestShiftX = 0;
  let bestShiftY = 0;
  let bestTarget: SnapTarget | null = null;
  let bestScore = Infinity;

  const slideRad = (ruler.railSlideAngleDeg * Math.PI) / 180;
  const slideUx = Math.cos(slideRad);
  const slideUy = Math.sin(slideRad);

  for (const edge of geom.edges) {
    if (ruler.railLocked && ruler.shape !== 'straightedge' && edge.index === ruler.railEdgeIndex) {
      continue;
    }

    for (const t of targets) {
      const tx = t.x - edge.p1.x;
      const ty = t.y - edge.p1.y;
      const along = tx * edge.dir.x + ty * edge.dir.y;
      if (along < -4 || along > edge.length + 4) continue;

      // Signed perpendicular distance from edge to target
      const signedPerp = tx * edge.outwardNormal.x + ty * edge.outwardNormal.y;
      const absPerp = Math.abs(signedPerp);
      if (absPerp > maxDistWorld) continue;

      let shiftX = 0;
      let shiftY = 0;
      let moveMag = absPerp;

      if (ruler.railLocked) {
        // Must shift ONLY along rail slide axis (slideUx, slideUy) to keep rail flush!
        const denom = slideUx * edge.outwardNormal.x + slideUy * edge.outwardNormal.y;
        if (Math.abs(denom) < 0.25) continue; // edge nearly parallel to slide track
        const s = signedPerp / denom;
        moveMag = Math.abs(s);
        if (moveMag > maxDistWorld * 1.35) continue;
        shiftX = slideUx * s;
        shiftY = slideUy * s;
      } else {
        shiftX = edge.outwardNormal.x * signedPerp;
        shiftY = edge.outwardNormal.y * signedPerp;
      }

      const score = moveMag + PRIORITY_BONUS[t.kind];
      if (score < bestScore) {
        bestScore = score;
        bestShiftX = shiftX;
        bestShiftY = shiftY;
        bestTarget = t;
      }
    }
  }

  if (!bestTarget) {
    return { ruler, kissedTarget: null };
  }

  return {
    ruler: {
      ...ruler,
      x: ruler.x + bestShiftX,
      y: ruler.y + bestShiftY,
    },
    kissedTarget: bestTarget,
  };
}
