import { Point2D, RulerShape, RulerState } from '../types';
import { dist2, pointInPolygon2D } from '../geometry/math';

// Exact 1:1 A4 exam paper ratio: 1200 x 840 world units = 300 mm x 210 mm -> 4 world units = 1 mm!
// Matches the 5 mm (20 px) engineering grid 1:1!
export const WORLD_UNITS_PER_MM = 4;

export const RULER_SNAP_ANGLES = [
  0, 30, 45, 60, 90, 120, 135, 150, 180, -150, -135, -120, -90, -60, -45, -30,
];

export interface RulerEdge {
  index: number;
  p1: Point2D;
  p2: Point2D;
  /** Unit vector along edge p1 -> p2 */
  dir: Point2D;
  /** Outward unit normal pointing away from ruler interior */
  outwardNormal: Point2D;
  length: number;
}

export interface RulerWorldGeometry {
  outerPoly: Point2D[];
  innerCutout?: Point2D[];
  edges: RulerEdge[];
  rotateHandles: [Point2D, Point2D];
}

export interface RulerEdgeSnapHit {
  edge: RulerEdge;
  projectedPoint: Point2D;
  signedDist: number;
  absDist: number;
  t: number;
}

interface LocalRulerSpec {
  outer: Point2D[];
  cutout?: Point2D[];
  guidingPairs: Array<[number, number]>;
  handles: [Point2D, Point2D];
}

// Local coordinates centered around (0, 0), +X right, +Y down
function getLocalRulerSpec(shape: RulerShape): LocalRulerSpec {
  if (shape === 'straightedge') {
    // True 20 cm (200 mm = 800 px) graduation span + 12 px (3 mm) physical end bevels
    const hw = 412;
    const hh = 34; // 17 mm wide acrylic ruler
    return {
      outer: [
        { x: -hw, y: -hh },
        { x: hw, y: -hh },
        { x: hw, y: hh },
        { x: -hw, y: hh },
      ],
      guidingPairs: [
        [0, 1], // top scale edge (0 -> 20 cm)
        [2, 3], // bottom scale edge
      ],
      handles: [
        { x: -hw + 24, y: 0 },
        { x: hw - 24, y: 0 },
      ],
    };
  }

  if (shape === 'triangle-45') {
    // Authentic 10 cm (400 px) 45-45-90 drafting set-square
    const leg = 400;
    const cx = leg / 3;
    const cy = (2 * leg) / 3;
    const v0 = { x: -cx, y: leg - cy };      // 90° bottom-left vertex (0 cm origin)
    const v1 = { x: leg - cx, y: leg - cy }; // 45° bottom-right
    const v2 = { x: -cx, y: -cy };           // 45° top-left
    const c0 = { x: v0.x + 56, y: v0.y - 56 };
    const c1 = { x: v1.x - 134, y: v1.y - 56 };
    const c2 = { x: v2.x + 56, y: v2.y + 134 };
    return {
      outer: [v0, v1, v2],
      cutout: [c0, c1, c2],
      guidingPairs: [
        [0, 1], // bottom 10cm leg
        [1, 2], // 45° hypotenuse
        [2, 0], // left 10cm leg
      ],
      handles: [
        { x: v1.x - 46, y: v1.y - 20 },
        { x: v2.x + 22, y: v2.y + 52 },
      ],
    };
  }

  // 'triangle-3060': Authentic 7 cm x 12.1 cm (280 px x 485 px) 30-60-90 drafting set-square
  const shortLeg = 280;
  const longLeg = shortLeg * Math.sqrt(3);
  const cx = shortLeg / 3;
  const cy = (2 * longLeg) / 3;
  const v0 = { x: -cx, y: longLeg - cy };           // 90° bottom-left (0 cm origin)
  const v1 = { x: shortLeg - cx, y: longLeg - cy }; // 60° bottom-right
  const v2 = { x: -cx, y: -cy };                    // 30° top-left
  const c0 = { x: v0.x + 52, y: v0.y - 52 };
  const c1 = { x: v1.x - 86, y: v1.y - 52 };
  const c2 = { x: v2.x + 52, y: v2.y + 148 };
  return {
    outer: [v0, v1, v2],
    cutout: [c0, c1, c2],
    guidingPairs: [
      [0, 1], // short 7cm leg
      [1, 2], // 30°/60° hypotenuse
      [2, 0], // long 12cm leg
    ],
    handles: [
      { x: v1.x - 40, y: v1.y - 20 },
      { x: v2.x + 22, y: v2.y + 62 },
    ],
  };
}

export function normalizeAngleDeg(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a <= -180) a += 360;
  return a;
}

export function snapRulerAngle(
  rawDeg: number,
  enabled: boolean,
  thresholdDeg = 3.5
): { angleDeg: number; snappedDeg: number | null } {
  const norm = normalizeAngleDeg(rawDeg);
  if (!enabled) return { angleDeg: norm, snappedDeg: null };

  let best: number | null = null;
  let bestDiff = thresholdDeg;
  for (const target of RULER_SNAP_ANGLES) {
    let diff = Math.abs(norm - target);
    if (diff > 180) diff = 360 - diff;
    if (diff <= bestDiff) {
      bestDiff = diff;
      best = target;
    }
  }
  if (best !== null) {
    const clean = best === -180 ? 180 : best;
    return { angleDeg: clean, snappedDeg: clean };
  }
  return { angleDeg: norm, snappedDeg: null };
}

function localToWorld(pt: Point2D, ruler: RulerState): Point2D {
  const rad = (ruler.angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: ruler.x + pt.x * cos - pt.y * sin,
    y: ruler.y + pt.x * sin + pt.y * cos,
  };
}

export function getRulerWorldGeometry(ruler: RulerState): RulerWorldGeometry {
  const spec = getLocalRulerSpec(ruler.shape);
  const outerPoly = spec.outer.map((p) => localToWorld(p, ruler));
  const innerCutout = spec.cutout ? spec.cutout.map((p) => localToWorld(p, ruler)) : undefined;

  const centroid = outerPoly.reduce(
    (acc, p) => ({ x: acc.x + p.x / outerPoly.length, y: acc.y + p.y / outerPoly.length }),
    { x: 0, y: 0 }
  );

  const edges: RulerEdge[] = spec.guidingPairs.map(([i, j], index) => {
    const p1 = outerPoly[i];
    const p2 = outerPoly[j];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const length = Math.hypot(dx, dy) || 1;
    const dir = { x: dx / length, y: dy / length };
    let nx = -dir.y;
    let ny = dir.x;
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
    if (nx * (mid.x - centroid.x) + ny * (mid.y - centroid.y) < 0) {
      nx = -nx;
      ny = -ny;
    }
    return {
      index,
      p1,
      p2,
      dir,
      outwardNormal: { x: nx, y: ny },
      length,
    };
  });

  const rotateHandles: [Point2D, Point2D] = [
    localToWorld(spec.handles[0], ruler),
    localToWorld(spec.handles[1], ruler),
  ];

  return { outerPoly, innerCutout, edges, rotateHandles };
}

// ============================================================================
// Physical Backing Rail ("靠山尺" — Real Two-Ruler Parallel Sliding!)
// ============================================================================

/**
 * Places a fixed physical backing rail snug against the ruler/set-square so it can ONLY
 * slide parallel along that rail with zero rotation drift:
 * - For straightedge: places a perpendicular T-square rail against the left end (slides perpendicular to ruling edge, perfect for parallel hatching & horizontal/vertical projection lines!).
 * - For set-squares: places the backing rail flush against edge `railEdgeIndex` (0=bottom, 1=hypotenuse, 2=left), exactly matching two plastic set-squares sliding against each other!
 */
export function lockBackingRailForRuler(ruler: RulerState, railEdgeIndex = 0): RulerState {
  if (ruler.shape === 'straightedge') {
    const rad = (ruler.angleDeg * Math.PI) / 180;
    // Left end of straightedge in world coordinates
    const leftEndX = ruler.x - Math.cos(rad) * 412;
    const leftEndY = ruler.y - Math.sin(rad) * 412;
    // Slide axis is perpendicular to straightedge length -> angleDeg + 90°
    return {
      ...ruler,
      railLocked: true,
      railEdgeIndex: 0,
      railOriginX: leftEndX,
      railOriginY: leftEndY,
      railSlideAngleDeg: normalizeAngleDeg(ruler.angleDeg + 90),
    };
  }

  const geom = getRulerWorldGeometry(ruler);
  const idx = ((railEdgeIndex % geom.edges.length) + geom.edges.length) % geom.edges.length;
  const edge = geom.edges[idx];
  const midX = (edge.p1.x + edge.p2.x) / 2;
  const midY = (edge.p1.y + edge.p2.y) / 2;
  const slideAngleDeg = (Math.atan2(edge.dir.y, edge.dir.x) * 180) / Math.PI;

  return {
    ...ruler,
    railLocked: true,
    railEdgeIndex: idx,
    railOriginX: midX,
    railOriginY: midY,
    railSlideAngleDeg: normalizeAngleDeg(slideAngleDeg),
  };
}

/**
 * Projects a hand drag delta strictly onto the fixed backing rail's slide axis
 * so the ruler/set-square translates smoothly in pure parallel motion with 0.00° angle drift!
 */
export function constrainRulerSlideAlongRail(
  startRuler: RulerState,
  dx: number,
  dy: number
): RulerState {
  if (!startRuler.railLocked) {
    return { ...startRuler, x: startRuler.x + dx, y: startRuler.y + dy };
  }
  const rad = (startRuler.railSlideAngleDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const proj = dx * ux + dy * uy;
  return {
    ...startRuler,
    x: startRuler.x + ux * proj,
    y: startRuler.y + uy * proj,
  };
}

// ============================================================================
// Hit-Testing (Hand Touch vs Apple Pencil Edge Capture)
// ============================================================================

export function hitTestRulerForHand(
  ruler: RulerState,
  worldPt: Point2D,
  zoom: number
): 'rotate-0' | 'rotate-1' | 'body' | null {
  if (!ruler.visible) return null;
  const geom = getRulerWorldGeometry(ruler);
  const handleRadius = Math.max(18, 22 / zoom);

  // When locked against the backing rail, rotation handles are disabled (pure parallel slide!)
  if (!ruler.railLocked) {
    if (dist2(worldPt, geom.rotateHandles[0]) <= handleRadius) return 'rotate-0';
    if (dist2(worldPt, geom.rotateHandles[1]) <= handleRadius) return 'rotate-1';
  }

  const insideOuter = pointInPolygon2D(worldPt, geom.outerPoly);
  if (insideOuter) {
    if (geom.innerCutout && pointInPolygon2D(worldPt, geom.innerCutout)) {
      return null;
    }
    return 'body';
  }

  const grabPad = 8 / zoom;
  for (const edge of geom.edges) {
    const vx = worldPt.x - edge.p1.x;
    const vy = worldPt.y - edge.p1.y;
    const along = vx * edge.dir.x + vy * edge.dir.y;
    if (along >= -grabPad && along <= edge.length + grabPad) {
      const dist = Math.abs(vx * edge.outwardNormal.x + vy * edge.outwardNormal.y);
      if (dist <= grabPad) return 'body';
    }
  }

  return null;
}

export function findNearestRulerEdge(
  ruler: RulerState,
  worldPt: Point2D,
  zoom: number,
  isPen: boolean
): RulerEdgeSnapHit | null {
  if (!ruler.visible) return null;
  const geom = getRulerWorldGeometry(ruler);
  const outerTol = (isPen ? 24 : 20) / zoom;
  const innerTol = (isPen ? 18 : 4) / zoom;
  const endPad = 12 / zoom;

  let best: RulerEdgeSnapHit | null = null;
  for (const edge of geom.edges) {
    // If set-square is pressed flush against a backing rail on this edge, you can't draw along the blocked edge!
    if (ruler.railLocked && ruler.shape !== 'straightedge' && edge.index === ruler.railEdgeIndex) {
      continue;
    }

    const vx = worldPt.x - edge.p1.x;
    const vy = worldPt.y - edge.p1.y;
    const along = vx * edge.dir.x + vy * edge.dir.y;
    if (along < -endPad || along > edge.length + endPad) continue;

    const signedDist = vx * edge.outwardNormal.x + vy * edge.outwardNormal.y;
    if (signedDist > outerTol || signedDist < -innerTol) continue;

    const absDist = Math.abs(signedDist);
    if (!best || absDist < best.absDist) {
      const clampedAlong = Math.max(0, Math.min(edge.length, along));
      const t = clampedAlong / edge.length;
      best = {
        edge,
        projectedPoint: {
          x: edge.p1.x + edge.dir.x * clampedAlong,
          y: edge.p1.y + edge.dir.y * clampedAlong,
        },
        signedDist,
        absDist,
        t,
      };
    }
  }
  return best;
}

export function projectPointOntoRulerEdge(
  edge: RulerEdge,
  worldPt: Point2D
): { point: Point2D; along: number } {
  const vx = worldPt.x - edge.p1.x;
  const vy = worldPt.y - edge.p1.y;
  const along = Math.max(0, Math.min(edge.length, vx * edge.dir.x + vy * edge.dir.y));
  return {
    point: {
      x: edge.p1.x + edge.dir.x * along,
      y: edge.p1.y + edge.dir.y * along,
    },
    along,
  };
}

// ============================================================================
// Frosted Acrylic Ruler & Fixed Backing Rail Renderer (True 0..20 cm Reading Scale)
// ============================================================================

function drawBackingRail(ctx: CanvasRenderingContext2D, ruler: RulerState, zoom: number): void {
  if (!ruler.railLocked) return;

  const railHalfLen = 360;
  const railThickness = 28;
  const slideRad = (ruler.railSlideAngleDeg * Math.PI) / 180;
  const ux = Math.cos(slideRad);
  const uy = Math.sin(slideRad);

  // Determine outward direction away from ruler interior so rail sits flush OUTSIDE the sliding ruler
  let nx = -uy;
  let ny = ux;
  if (ruler.shape === 'straightedge') {
    // Straightedge left-end outward normal points along -(cos(angle), sin(angle))
    const rRad = (ruler.angleDeg * Math.PI) / 180;
    const outX = -Math.cos(rRad);
    const outY = -Math.sin(rRad);
    if (nx * outX + ny * outY < 0) {
      nx = -nx;
      ny = -ny;
    }
  } else {
    const geom = getRulerWorldGeometry(ruler);
    const edge = geom.edges[ruler.railEdgeIndex] || geom.edges[0];
    if (nx * edge.outwardNormal.x + ny * edge.outwardNormal.y < 0) {
      nx = -nx;
      ny = -ny;
    }
  }

  const p0 = { x: ruler.railOriginX - ux * railHalfLen, y: ruler.railOriginY - uy * railHalfLen };
  const p1 = { x: ruler.railOriginX + ux * railHalfLen, y: ruler.railOriginY + uy * railHalfLen };
  const p2 = { x: p1.x + nx * railThickness, y: p1.y + ny * railThickness };
  const p3 = { x: p0.x + nx * railThickness, y: p0.y + ny * railThickness };

  ctx.save();
  // Smoked fixed-rail body
  ctx.fillStyle = 'rgba(71, 85, 105, 0.24)';
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.8)';
  ctx.lineWidth = 1.5 / zoom;
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sliding contact edge highlight
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 2.2 / zoom;
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.stroke();

  // Label along backing rail
  const labelCenter = {
    x: ruler.railOriginX + nx * (railThickness * 0.5),
    y: ruler.railOriginY + ny * (railThickness * 0.5),
  };
  ctx.save();
  ctx.translate(labelCenter.x, labelCenter.y);
  let textAng = slideRad;
  if (textAng > Math.PI / 2 || textAng < -Math.PI / 2) textAng += Math.PI;
  ctx.rotate(textAng);
  ctx.font = `700 ${Math.max(10, 11 / zoom)}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
  ctx.fillStyle = '#334155';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('固定靠山尺（沿此轨平推平行线）', 0, 0);
  ctx.restore();

  ctx.restore();
}

export function drawDraftingRuler(
  ctx: CanvasRenderingContext2D,
  ruler: RulerState,
  zoom: number,
  activeEdgeIndex: number | null,
  snappedDeg: number | null,
  examSimMode: boolean
): void {
  if (!ruler.visible) return;

  // Draw fixed backing rail first (behind/flush against the sliding ruler)
  drawBackingRail(ctx, ruler, zoom);

  const spec = getLocalRulerSpec(ruler.shape);
  const geom = getRulerWorldGeometry(ruler);

  ctx.save();

  // 1. Translucent frosted acrylic ruler body
  ctx.save();
  ctx.translate(ruler.x, ruler.y);
  ctx.rotate((ruler.angleDeg * Math.PI) / 180);

  ctx.beginPath();
  spec.outer.forEach((p, idx) => {
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();

  if (spec.cutout) {
    spec.cutout.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
  }

  ctx.shadowColor = 'rgba(15, 23, 42, 0.12)';
  ctx.shadowBlur = 10 / zoom;
  ctx.shadowOffsetY = 2 / zoom;
  ctx.fillStyle = 'rgba(248, 250, 252, 0.56)';
  ctx.fill('evenodd');
  ctx.shadowColor = 'transparent';

  // Clip strictly INSIDE the acrylic ruler polygon so borders & ticks NEVER cover drawn ink outside the edge!
  ctx.save();
  ctx.clip('evenodd');

  // Subtle translucent inner acrylic rim (half-width sits strictly inside, zero bleed onto ink!)
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.52)';
  ctx.lineWidth = 1.6 / zoom;
  ctx.stroke();

  // 2. Authentic Physical Millimeter Graduations (Inset cleanly inside edge so ruling line stays 100% unobstructed!)
  if (ruler.shape === 'straightedge') {
    const startX = -400; // 0 cm mark (12px physical bevel from left edge)
    const hh = 34;
    const inset = 1.6 / zoom; // Keeps exact outer ruling edge completely clear for user's drawn line!

    // Subtle internal center parallel sighting line (turns crisp navy when gently squared to 0°/30°/45°/60°/90°)
    ctx.strokeStyle = snappedDeg !== null ? 'rgba(15, 76, 129, 0.42)' : 'rgba(15, 76, 129, 0.14)';
    ctx.lineWidth = (snappedDeg !== null ? 1.0 : 0.7) / zoom;
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.lineTo(startX + 800, 0);
    ctx.stroke();

    // Fine 1mm, medium 5mm, long 10mm (1cm) ticks along TOP edge (0..20 cm) & BOTTOM edge (0..20 cm)
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.lineWidth = 0.85 / zoom;
    ctx.beginPath();
    for (let mm = 0; mm <= 200; mm++) {
      const x = startX + mm * WORLD_UNITS_PER_MM;
      const is10 = mm % 10 === 0;
      const is5 = mm % 5 === 0;
      const tickLen = is10 ? 12.5 : is5 ? 8.2 : 4.5;
      // Top bevel edge (starts inset inward from outer edge!)
      ctx.moveTo(x, -hh + inset);
      ctx.lineTo(x, -hh + inset + tickLen);
      // Bottom bevel edge (starts inset inward from outer edge!)
      ctx.moveTo(x, hh - inset);
      ctx.lineTo(x, hh - inset - tickLen);
    }
    ctx.stroke();

    // Accentuate 0 cm origin tick slightly for instant eye alignment
    ctx.strokeStyle = 'rgba(220, 38, 38, 0.78)';
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    ctx.moveTo(startX, -hh + inset);
    ctx.lineTo(startX, -hh + inset + 14.5);
    ctx.moveTo(startX, hh - inset);
    ctx.lineTo(startX, hh - inset - 14.5);
    ctx.stroke();

    // Crisp centimeter numerals 0..20
    const numSize = Math.max(9.5, Math.min(11.5, 10.5 / Math.sqrt(zoom)));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.font = `700 ${numSize}px "SF Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let cm = 0; cm <= 20; cm++) {
      const x = startX + cm * 40;
      ctx.fillText(String(cm), x, -hh + 15.5);
    }
    ctx.font = `600 ${Math.max(8, numSize - 2)}px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillStyle = 'rgba(100, 116, 139, 0.9)';
    ctx.textAlign = 'left';
    ctx.fillText('cm', startX + 10, -hh + 16.5);
  } else {
    // Set-Squares: true 0-at-90°-corner millimeter scale inset cleanly inside the acrylic legs!
    const [v0, v1, v2] = spec.outer;
    const botMm = Math.round((v1.x - v0.x) / WORLD_UNITS_PER_MM);
    const leftMm = Math.round((v0.y - v2.y) / WORLD_UNITS_PER_MM);
    const inset = 1.6 / zoom;

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.lineWidth = 0.85 / zoom;
    ctx.beginPath();
    for (let mm = 0; mm <= botMm - 4; mm++) {
      const x = v0.x + mm * WORLD_UNITS_PER_MM;
      const tick = mm % 10 === 0 ? 12 : mm % 5 === 0 ? 7.8 : 4.2;
      ctx.moveTo(x, v0.y - inset);
      ctx.lineTo(x, v0.y - inset - tick);
    }
    for (let mm = 0; mm <= leftMm - 4; mm++) {
      const y = v0.y - mm * WORLD_UNITS_PER_MM;
      const tick = mm % 10 === 0 ? 12 : mm % 5 === 0 ? 7.8 : 4.2;
      ctx.moveTo(v0.x + inset, y);
      ctx.lineTo(v0.x + inset + tick, y);
    }
    ctx.stroke();

    const numSize = Math.max(9, Math.min(11, 10 / Math.sqrt(zoom)));
    ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
    ctx.font = `700 ${numSize}px "SF Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (let cm = 1; cm * 10 <= botMm - 6; cm++) {
      ctx.fillText(String(cm), v0.x + cm * 40, v0.y - 15);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let cm = 1; cm * 10 <= leftMm - 6; cm++) {
      ctx.fillText(String(cm), v0.x + 16, v0.y - cm * 40);
    }

    ctx.fillStyle = 'rgba(15, 76, 129, 0.72)';
    ctx.font = `700 11px -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('0', v0.x + 6, v0.y - 15);
    ctx.fillText(ruler.shape === 'triangle-45' ? '45°' : '60°', v1.x - 46, v1.y - 16);
    ctx.fillText(ruler.shape === 'triangle-45' ? '45°' : '30°', v2.x + 12, v2.y + 44);
  }

  ctx.restore(); // end inner acrylic clip
  ctx.restore();

  // 3. Soft INNER-ONLY edge bevel tint when Apple Pencil is near/drawing along an edge.
  //    NEVER covers the ruling line itself so drawn ink stays 100% sharp and readable!
  if (activeEdgeIndex !== null && geom.edges[activeEdgeIndex]) {
    const edge = geom.edges[activeEdgeIndex];
    const inShift = 3.5 / zoom;
    ctx.save();
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.22)';
    ctx.lineWidth = 5.5 / zoom;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(edge.p1.x - edge.outwardNormal.x * inShift, edge.p1.y - edge.outwardNormal.y * inShift);
    ctx.lineTo(edge.p2.x - edge.outwardNormal.x * inShift, edge.p2.y - edge.outwardNormal.y * inShift);
    ctx.stroke();
    ctx.restore();
  }

  // 4. 1-finger Rotation Grips (only shown when NOT locked against backing rail)
  if (!ruler.railLocked) {
    for (const grip of geom.rotateHandles) {
      ctx.save();
      const r = Math.max(9, 11 / zoom);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.strokeStyle = '#0F4C81';
      ctx.lineWidth = 1.5 / zoom;
      ctx.beginPath();
      ctx.arc(grip.x, grip.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#0F4C81';
      ctx.lineWidth = 1.3 / zoom;
      ctx.beginPath();
      ctx.arc(grip.x, grip.y, r * 0.48, -Math.PI * 0.75, Math.PI * 0.55);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Digital Center Angle Readout Badge -> ONLY shown in Assist Mode (hidden in Exam-Sim Mode!)
  if (!examSimMode) {
    ctx.save();
    const displayDeg = Math.abs(ruler.angleDeg) < 0.05 ? 0 : ruler.angleDeg;
    const formatted =
      Math.abs(displayDeg - Math.round(displayDeg)) < 0.05
        ? `${Math.round(displayDeg)}°`
        : `${displayDeg.toFixed(1)}°`;
    const badgeText =
      snappedDeg !== null
        ? `${formatted}${
            snappedDeg === 0 || snappedDeg === 180
              ? ' 水平'
              : Math.abs(snappedDeg) === 90
              ? ' 竖直'
              : ''
          }`
        : formatted;

    const fontSize = Math.max(11, 12 / zoom);
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
    const tw = ctx.measureText(badgeText).width + 14 / zoom;
    const bh = 22 / zoom;
    const bx = ruler.x - tw / 2;
    const by = ruler.y - bh / 2;

    ctx.fillStyle = snappedDeg !== null ? '#0F4C81' : 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx, by, tw, bh, 999);
    } else {
      ctx.rect(bx, by, tw, bh);
    }
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, ruler.x, ruler.y);
    ctx.restore();
  }

  ctx.restore();
}
