import { Point2D, Point3D } from '../types';

export const EPS = 1e-7;

// ============================================================================
// 1. First-Angle Orthographic Projection (GB/T 第一角画法)
// ============================================================================
// 3D coordinates (x, y, z):
//   x > 0 : Left from W-plane (OX points left)
//   y > 0 : Front from V-plane (OY_H points down, OY_W points right)
//   z > 0 : Up from H-plane (OZ points up)
// Canvas 2D coordinates (+X right, +Y down) relative to origin O(ox, oy):
//   V-view (Front, 主视图 p'):  (ox - x, oy - z)
//   H-view (Top,   俯视图 p ):  (ox - x, oy + y)
//   W-view (Left,  左视图 p''): (ox + y, oy - z)

export function projectV(p: Point3D, origin: Point2D): Point2D {
  return { x: origin.x - p.x, y: origin.y - p.z };
}

export function projectH(p: Point3D, origin: Point2D): Point2D {
  return { x: origin.x - p.x, y: origin.y + p.y };
}

export function projectW(p: Point3D, origin: Point2D): Point2D {
  return { x: origin.x + p.y, y: origin.y - p.z };
}

/** Point on the 45° miter line in the lower-right quadrant for width transfer (宽相等) */
export function miterPointForY(y: number, origin: Point2D): Point2D {
  return { x: origin.x + y, y: origin.y + y };
}

// ============================================================================
// 2. 3D Vector & Plane Algebra
// ============================================================================

export function add3(a: Point3D, b: Point3D): Point3D {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function sub3(a: Point3D, b: Point3D): Point3D {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scale3(v: Point3D, s: number): Point3D {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function lerp3(a: Point3D, b: Point3D, t: number): Point3D {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
  };
}

export function dot3(a: Point3D, b: Point3D): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function cross3(a: Point3D, b: Point3D): Point3D {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function dist3(a: Point3D, b: Point3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function dist2(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function lerp2(a: Point2D, b: Point2D, t: number): Point2D {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

export interface Plane3D {
  normal: Point3D;
  d: number; // dot(normal, P) = d
}

export function planeFrom3Points(a: Point3D, b: Point3D, c: Point3D): Plane3D {
  const normal = cross3(sub3(b, a), sub3(c, a));
  const d = dot3(normal, a);
  return { normal, d };
}

export function planeSignedResidual(plane: Plane3D, p: Point3D): number {
  const len = Math.hypot(plane.normal.x, plane.normal.y, plane.normal.z);
  return (dot3(plane.normal, p) - plane.d) / (len || 1);
}

export function evalPlaneYAtXZ(plane: Plane3D, x: number, z: number): number | null {
  if (Math.abs(plane.normal.y) < EPS) return null;
  return (plane.d - plane.normal.x * x - plane.normal.z * z) / plane.normal.y;
}

export function evalPlaneZAtXY(plane: Plane3D, x: number, y: number): number | null {
  if (Math.abs(plane.normal.z) < EPS) return null;
  return (plane.d - plane.normal.x * x - plane.normal.y * y) / plane.normal.z;
}

export function intersectLinePlane3D(
  p0: Point3D,
  p1: Point3D,
  plane: Plane3D
): { t: number; point: Point3D } | null {
  const dir = sub3(p1, p0);
  const denom = dot3(plane.normal, dir);
  if (Math.abs(denom) < EPS) return null;
  const t = (plane.d - dot3(plane.normal, p0)) / denom;
  return { t, point: lerp3(p0, p1, t) };
}

// ============================================================================
// 3. 2D Intersections & Exact Polygon Clipping (for Visibility Segmentation)
// ============================================================================

export function intersectLines2D(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D
): { t: number; u: number; point: Point2D } | null {
  const rX = a2.x - a1.x;
  const rY = a2.y - a1.y;
  const sX = b2.x - b1.x;
  const sY = b2.y - b1.y;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < EPS) return null;
  const qpX = b1.x - a1.x;
  const qpY = b1.y - a1.y;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  return {
    t,
    u,
    point: { x: a1.x + t * rX, y: a1.y + t * rY },
  };
}

export function intersectSegments2D(
  a1: Point2D,
  a2: Point2D,
  b1: Point2D,
  b2: Point2D
): { t: number; u: number; point: Point2D } | null {
  const hit = intersectLines2D(a1, a2, b1, b2);
  if (!hit) return null;
  if (hit.t >= -EPS && hit.t <= 1 + EPS && hit.u >= -EPS && hit.u <= 1 + EPS) {
    return {
      t: Math.max(0, Math.min(1, hit.t)),
      u: Math.max(0, Math.min(1, hit.u)),
      point: hit.point,
    };
  }
  return null;
}

export function pointInPolygon2D(p: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Splits segment p0->p1 into ordered sub-intervals [tStart, tEnd] at every crossing
 * with polygon edges and any extra split parameters (e.g. intersection point K).
 */
export function splitSegmentByPolygon2D(
  p0: Point2D,
  p1: Point2D,
  poly: Point2D[],
  extraParams: number[] = []
): Array<{ t0: number; t1: number; inside: boolean }> {
  const cuts: number[] = [0, 1];
  for (const t of extraParams) {
    if (t > 1e-5 && t < 1 - 1e-5) cuts.push(t);
  }
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const hit = intersectSegments2D(p0, p1, a, b);
    if (hit && hit.t > 1e-5 && hit.t < 1 - 1e-5) {
      cuts.push(hit.t);
    }
  }
  cuts.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const c of cuts) {
    if (unique.length === 0 || c - unique[unique.length - 1] > 1e-4) {
      unique.push(c);
    }
  }
  const result: Array<{ t0: number; t1: number; inside: boolean }> = [];
  for (let i = 0; i < unique.length - 1; i++) {
    const t0 = unique[i];
    const t1 = unique[i + 1];
    const tm = (t0 + t1) / 2;
    const mid = lerp2(p0, p1, tm);
    result.push({ t0, t1, inside: pointInPolygon2D(mid, poly) });
  }
  return result;
}

// ============================================================================
// 4. Q1-A Solver: Line DE intersecting Triangle ABC (Auxiliary Front-Projecting Plane)
// ============================================================================

export interface LineTriangleSolution {
  A: Point3D;
  B: Point3D;
  C: Point3D;
  D: Point3D;
  E: Point3D;
  planeABC: Plane3D;
  // Auxiliary intersection points 1 and 2 on edges of △ABC (via front-projecting plane through DE)
  P1: Point3D;
  P2: Point3D;
  edge1Name: string;
  edge2Name: string;
  // Piercing point K solved strictly via H-view intersection of (1-2) and (de), then projected up to V
  K: Point3D;
  K_direct3D: Point3D;
  tK: number;
  // V-view ghost point pair at 1' (on triangle edge) & 3' (on DE)
  ghostV_onTri: Point3D; // P1
  ghostV_onLine: Point3D; // point on DE sharing (x, z) with P1
  ghostV_lineVisible: boolean;
  // H-view ghost point pair at crossing of de with an edge of △abc
  ghostH_onLine: Point3D;
  ghostH_onTri: Point3D;
  ghostH_edgeName: string;
  ghostH_lineVisible: boolean;
  // Exact visibility-segmented V-view and H-view line pieces for DE
  vLineSegments: Array<{ p0: Point2D; p1: Point2D; visible: boolean }>;
  hLineSegments: Array<{ p0: Point2D; p1: Point2D; visible: boolean }>;
}

export function solveLineTriangleIntersection(
  A: Point3D,
  B: Point3D,
  C: Point3D,
  D: Point3D,
  E: Point3D,
  origin: Point2D
): LineTriangleSolution {
  const planeABC = planeFrom3Points(A, B, C);
  const directHit = intersectLinePlane3D(D, E, planeABC);
  if (!directHit) {
    throw new Error('Line DE is parallel to plane ABC');
  }

  const edges: Array<{ name: string; u: Point3D; v: Point3D }> = [
    { name: 'AB', u: A, v: B },
    { name: 'BC', u: B, v: C },
    { name: 'AC', u: A, v: C },
  ];

  // Step 1: Auxiliary front-projecting plane P_V passes through d'e' in V-view.
  // Find intersections 1' and 2' of line d'e' with edges of △a'b'c' in V-view.
  const dv = projectV(D, origin);
  const ev = projectV(E, origin);

  const vEdgeHits: Array<{ edgeName: string; p3: Point3D; tLine: number }> = [];
  for (const edge of edges) {
    const uv = projectV(edge.u, origin);
    const vv = projectV(edge.v, origin);
    const hit = intersectLines2D(dv, ev, uv, vv);
    if (hit && hit.u >= -EPS && hit.u <= 1 + EPS) {
      const p3 = lerp3(edge.u, edge.v, hit.u);
      vEdgeHits.push({ edgeName: edge.name, p3, tLine: hit.t });
    }
  }
  // Sort by tLine along DE so P1 is closer to D and P2 is closer to E
  vEdgeHits.sort((a, b) => a.tLine - b.tLine);
  if (vEdgeHits.length < 2) {
    throw new Error('Auxiliary plane through DE must cross two edges of △ABC in V-view');
  }
  const hit1 = vEdgeHits[0];
  const hit2 = vEdgeHits[vEdgeHits.length - 1];
  const P1 = hit1.p3;
  const P2 = hit2.p3;

  // Step 2 & 3: In H-view, intersect auxiliary line (1-2) with (d-e) -> k
  const p1h = projectH(P1, origin);
  const p2h = projectH(P2, origin);
  const dh = projectH(D, origin);
  const eh = projectH(E, origin);
  const hInter = intersectLines2D(dh, eh, p1h, p2h);
  if (!hInter) {
    throw new Error('H-view auxiliary intersection line 1-2 is parallel to de');
  }
  const tK = hInter.t;
  const K = lerp3(D, E, tK);

  // Step 4: V-view ghost points at crossing of d'e' with △a'b'c' edges — pick crossing with clearest Y separation
  const cand1Line = lerp3(D, E, hit1.tLine);
  const cand2Line = lerp3(D, E, hit2.tLine);
  const useHit1 = Math.abs(cand1Line.y - P1.y) >= Math.abs(cand2Line.y - P2.y);
  const ghostV_onTri = useHit1 ? P1 : P2;
  const ghostV_onLine = useHit1 ? cand1Line : cand2Line;
  // Larger y = closer to front = visible in V-view
  const ghostV_lineVisible = ghostV_onLine.y > ghostV_onTri.y;

  // Step 5: H-view ghost points where de crosses edges of △abc
  const hEdgeHits: Array<{ edgeName: string; onLine: Point3D; onTri: Point3D; tLine: number }> = [];
  for (const edge of edges) {
    const uh = projectH(edge.u, origin);
    const vh = projectH(edge.v, origin);
    const hit = intersectSegments2D(dh, eh, uh, vh);
    if (hit) {
      hEdgeHits.push({
        edgeName: edge.name,
        onLine: lerp3(D, E, hit.t),
        onTri: lerp3(edge.u, edge.v, hit.u),
        tLine: hit.t,
      });
    }
  }
  hEdgeHits.sort((a, b) => a.tLine - b.tLine);
  if (hEdgeHits.length < 1) {
    throw new Error('Line de must cross at least one edge of △abc in H-view');
  }
  // Pick the crossing with largest |z_line - z_tri| for clearest visual pedagogy
  const bestH = hEdgeHits.reduce((best, cur) =>
    Math.abs(cur.onLine.z - cur.onTri.z) > Math.abs(best.onLine.z - best.onTri.z) ? cur : best
  );
  const ghostH_onLine = bestH.onLine;
  const ghostH_onTri = bestH.onTri;
  const ghostH_edgeName = bestH.edgeName;
  // Larger z = higher = visible in H-view
  const ghostH_lineVisible = ghostH_onLine.z > ghostH_onTri.z;

  // Exact V-view visibility segmentation of DE against △a'b'c'
  const triV = [projectV(A, origin), projectV(B, origin), projectV(C, origin)];
  const vPieces = splitSegmentByPolygon2D(dv, ev, triV, [tK]);
  const vLineSegments = vPieces.map((seg) => {
    const tm = (seg.t0 + seg.t1) / 2;
    const p3 = lerp3(D, E, tm);
    let visible = true;
    if (seg.inside) {
      const yPlane = evalPlaneYAtXZ(planeABC, p3.x, p3.z);
      if (yPlane !== null) {
        visible = p3.y >= yPlane - 1e-4;
      }
    }
    return {
      p0: lerp2(dv, ev, seg.t0),
      p1: lerp2(dv, ev, seg.t1),
      visible,
    };
  });

  // Exact H-view visibility segmentation of DE against △abc
  const triH = [projectH(A, origin), projectH(B, origin), projectH(C, origin)];
  const hPieces = splitSegmentByPolygon2D(dh, eh, triH, [tK]);
  const hLineSegments = hPieces.map((seg) => {
    const tm = (seg.t0 + seg.t1) / 2;
    const p3 = lerp3(D, E, tm);
    let visible = true;
    if (seg.inside) {
      const zPlane = evalPlaneZAtXY(planeABC, p3.x, p3.y);
      if (zPlane !== null) {
        visible = p3.z >= zPlane - 1e-4;
      }
    }
    return {
      p0: lerp2(dh, eh, seg.t0),
      p1: lerp2(dh, eh, seg.t1),
      visible,
    };
  });

  return {
    A,
    B,
    C,
    D,
    E,
    planeABC,
    P1,
    P2,
    edge1Name: hit1.edgeName,
    edge2Name: hit2.edgeName,
    K,
    K_direct3D: directHit.point,
    tK,
    ghostV_onTri,
    ghostV_onLine,
    ghostV_lineVisible,
    ghostH_onLine,
    ghostH_onTri,
    ghostH_edgeName,
    ghostH_lineVisible,
    vLineSegments,
    hLineSegments,
  };
}

// ============================================================================
// 5. Q1-B Solver: Triangle ABC intersecting Vertical-Projecting Plane □DEFG (铅垂面)
// ============================================================================

export interface PlaneVerticalPlaneSolution {
  A: Point3D;
  B: Point3D;
  C: Point3D;
  D: Point3D;
  E: Point3D;
  F: Point3D;
  G: Point3D;
  planeABC: Plane3D;
  planeDEFG: Plane3D;
  M: Point3D;
  N: Point3D;
  mEdgeName: string;
  nEdgeName: string;
  ghostV_onQuad: Point3D;
  ghostV_onTri: Point3D;
  ghostV_quadVisible: boolean;
  triVSegments: Array<{ p0: Point2D; p1: Point2D; visible: boolean }>;
  quadVSegments: Array<{ p0: Point2D; p1: Point2D; visible: boolean }>;
}

export function solveTriangleVerticalPlaneIntersection(
  A: Point3D,
  B: Point3D,
  C: Point3D,
  D: Point3D,
  E: Point3D,
  F: Point3D,
  G: Point3D,
  origin: Point2D
): PlaneVerticalPlaneSolution {
  const planeABC = planeFrom3Points(A, B, C);
  const planeDEFG = planeFrom3Points(D, E, F);

  // H-view accumulation trace of vertical-projecting plane □DEFG: line from D_h to G_h
  const dh = projectH(D, origin);
  const gh = projectH(G, origin);

  const triEdges: Array<{ name: string; u: Point3D; v: Point3D }> = [
    { name: 'AB', u: A, v: B },
    { name: 'BC', u: B, v: C },
    { name: 'AC', u: A, v: C },
  ];

  const hits: Array<{ edgeName: string; p3: Point3D; tTrace: number }> = [];
  for (const edge of triEdges) {
    const uh = projectH(edge.u, origin);
    const vh = projectH(edge.v, origin);
    const hit = intersectSegments2D(dh, gh, uh, vh);
    if (hit) {
      hits.push({
        edgeName: edge.name,
        p3: lerp3(edge.u, edge.v, hit.u),
        tTrace: hit.t,
      });
    }
  }
  hits.sort((a, b) => a.tTrace - b.tTrace);
  if (hits.length < 2) {
    throw new Error('Vertical plane DEFG must intersect two edges of △ABC in H-view');
  }
  const M = hits[0].p3;
  const N = hits[hits.length - 1].p3;
  const mEdgeName = hits[0].edgeName;
  const nEdgeName = hits[hits.length - 1].edgeName;

  const triV = [projectV(A, origin), projectV(B, origin), projectV(C, origin)];
  const quadV = [
    projectV(D, origin),
    projectV(E, origin),
    projectV(F, origin),
    projectV(G, origin),
  ];

  const mv = projectV(M, origin);
  const nv = projectV(N, origin);

  // Visibility segmentation of △a'b'c' edges against □d'e'f'g'
  const triVSegments: Array<{ p0: Point2D; p1: Point2D; visible: boolean }> = [];
  for (const edge of triEdges) {
    const p0 = projectV(edge.u, origin);
    const p1 = projectV(edge.v, origin);
    // Also split at MN intersection if edge crosses MN
    const mnHit = intersectSegments2D(p0, p1, mv, nv);
    const extras = mnHit ? [mnHit.t] : [];
    const pieces = splitSegmentByPolygon2D(p0, p1, quadV, extras);
    for (const seg of pieces) {
      const tm = (seg.t0 + seg.t1) / 2;
      const p3 = lerp3(edge.u, edge.v, tm);
      let visible = true;
      if (seg.inside) {
        const yQuad = evalPlaneYAtXZ(planeDEFG, p3.x, p3.z);
        if (yQuad !== null) {
          visible = p3.y >= yQuad - 1e-4;
        }
      }
      triVSegments.push({
        p0: lerp2(p0, p1, seg.t0),
        p1: lerp2(p0, p1, seg.t1),
        visible,
      });
    }
  }

  // Visibility segmentation of □d'e'f'g' edges against △a'b'c'
  const quadEdges: Array<{ u: Point3D; v: Point3D }> = [
    { u: D, v: E },
    { u: E, v: F },
    { u: F, v: G },
    { u: G, v: D },
  ];
  const quadVSegments: Array<{ p0: Point2D; p1: Point2D; visible: boolean }> = [];
  let bestGhost: { onQuad: Point3D; onTri: Point3D; diffY: number } | null = null;

  for (const qEdge of quadEdges) {
    const p0 = projectV(qEdge.u, origin);
    const p1 = projectV(qEdge.v, origin);
    const mnHit = intersectSegments2D(p0, p1, mv, nv);
    const extras = mnHit ? [mnHit.t] : [];
    const pieces = splitSegmentByPolygon2D(p0, p1, triV, extras);
    for (const seg of pieces) {
      const tm = (seg.t0 + seg.t1) / 2;
      const p3 = lerp3(qEdge.u, qEdge.v, tm);
      let visible = true;
      if (seg.inside) {
        const yTri = evalPlaneYAtXZ(planeABC, p3.x, p3.z);
        if (yTri !== null) {
          visible = p3.y >= yTri - 1e-4;
        }
      }
      quadVSegments.push({
        p0: lerp2(p0, p1, seg.t0),
        p1: lerp2(p0, p1, seg.t1),
        visible,
      });
    }

    // Collect candidate ghost point where this quad edge crosses a triangle edge in V-view
    for (const tEdge of triEdges) {
      const t0 = projectV(tEdge.u, origin);
      const t1 = projectV(tEdge.v, origin);
      const hit = intersectSegments2D(p0, p1, t0, t1);
      if (hit && hit.t > 0.08 && hit.t < 0.92 && hit.u > 0.08 && hit.u < 0.92) {
        const onQuad = lerp3(qEdge.u, qEdge.v, hit.t);
        const onTri = lerp3(tEdge.u, tEdge.v, hit.u);
        const diffY = Math.abs(onQuad.y - onTri.y);
        if (!bestGhost || diffY > bestGhost.diffY) {
          bestGhost = { onQuad, onTri, diffY };
        }
      }
    }
  }

  if (!bestGhost) {
    throw new Error('Could not find a clear V-view ghost point crossing between △ABC and □DEFG');
  }

  return {
    A,
    B,
    C,
    D,
    E,
    F,
    G,
    planeABC,
    planeDEFG,
    M,
    N,
    mEdgeName,
    nEdgeName,
    ghostV_onQuad: bestGhost.onQuad,
    ghostV_onTri: bestGhost.onTri,
    ghostV_quadVisible: bestGhost.onQuad.y > bestGhost.onTri.y,
    triVSegments,
    quadVSegments,
  };
}

// ============================================================================
// 6. Q2-A Solver: Front-Projecting Plane Obliquely Cutting a Regular Hexagonal Prism
// ============================================================================

export interface HexPrismSectionSolution {
  cx: number;
  cy: number;
  radius: number;
  height: number;
  cutSlope: number; // m > 0: z = zc + m * (x - cx), higher on left (+x), lower on right (-x)
  cutZc: number;
  xTopCut: number;
  baseHex: Point3D[]; // 6 vertices at z = 0 (angles 0, 60, 120, 180, 240, 300 deg)
  topHex: Point3D[];  // 6 vertices at z = height (original intact)
  /** Cut section pentagon vertices: P1(top-front), P2(front-right), P3(rightmost), P4(back-right), P5(top-back) */
  sectionPoints: [Point3D, Point3D, Point3D, Point3D, Point3D];
}

export function solveHexPrismObliqueSection(
  cx: number,
  cy: number,
  radius: number,
  height: number,
  cutSlope: number,
  cutZc: number
): HexPrismSectionSolution {
  const zAtX = (x: number) => cutZc + cutSlope * (x - cx);
  const xTopCut = cx + (height - cutZc) / cutSlope;

  // Verify xTopCut lies cleanly on top front/back horizontal edges: [-0.5R, +0.5R] around cx
  if (xTopCut <= cx - 0.5 * radius + 1 || xTopCut >= cx + 0.5 * radius - 1) {
    throw new Error('Hex prism cutting plane must enter top base between front-left and front-right edges');
  }

  const baseHex: Point3D[] = [];
  const topHex: Point3D[] = [];
  for (let i = 0; i < 6; i++) {
    const rad = (i * Math.PI) / 3;
    const x = cx + radius * Math.cos(rad);
    const y = cy + radius * Math.sin(rad);
    baseHex.push({ x, y, z: 0 });
    topHex.push({ x, y, z: height });
  }

  const yFront = cy + (Math.sqrt(3) / 2) * radius;
  const yBack = cy - (Math.sqrt(3) / 2) * radius;
  const xRightMid = cx - 0.5 * radius;
  const xRightMost = cx - radius;

  const P1: Point3D = { x: xTopCut, y: yFront, z: height };
  const P2: Point3D = { x: xRightMid, y: yFront, z: zAtX(xRightMid) };
  const P3: Point3D = { x: xRightMost, y: cy, z: zAtX(xRightMost) };
  const P4: Point3D = { x: xRightMid, y: yBack, z: zAtX(xRightMid) };
  const P5: Point3D = { x: xTopCut, y: yBack, z: height };

  return {
    cx,
    cy,
    radius,
    height,
    cutSlope,
    cutZc,
    xTopCut,
    baseHex,
    topHex,
    sectionPoints: [P1, P2, P3, P4, P5],
  };
}

// ============================================================================
// 7. Q2-B Solver: Front-Projecting Plane Obliquely Cutting a Vertical Cylinder (Ellipse)
// ============================================================================

export interface CylinderSectionSolution {
  cx: number;
  cy: number;
  radius: number;
  height: number;
  cutSlope: number; // m > 0: z = zc + m * (x - cx)
  cutZc: number;
  // Special points:
  // P1: highest / leftmost (theta=0, x=cx+R, y=cy)
  // P2: lowest / rightmost (theta=pi, x=cx-R, y=cy)
  // P3: frontmost W-turning point (theta=+pi/2, x=cx, y=cy+R)
  // P4: backmost W-turning point (theta=-pi/2, x=cx, y=cy-R)
  P1: Point3D;
  P2: Point3D;
  P3: Point3D;
  P4: Point3D;
  // Symmetric general points:
  // P5, P6 on visible left half (theta = ±45°, x > cx)
  // P7, P8 on hidden right half (theta = ±135°, x < cx)
  P5: Point3D;
  P6: Point3D;
  P7: Point3D;
  P8: Point3D;
  visibleArc3D: Point3D[]; // x >= cx (theta from -pi/2 to +pi/2) -> visible in W-view
  hiddenArc3D: Point3D[];  // x <= cx (theta from +pi/2 to 3pi/2) -> hidden in W-view
}

export function solveCylinderObliqueSection(
  cx: number,
  cy: number,
  radius: number,
  height: number,
  cutSlope: number,
  cutZc: number,
  samples = 72
): CylinderSectionSolution {
  const ptAtTheta = (theta: number): Point3D => {
    const x = cx + radius * Math.cos(theta);
    const y = cy + radius * Math.sin(theta);
    const z = cutZc + cutSlope * (x - cx);
    return { x, y, z };
  };

  const P1 = ptAtTheta(0);
  const P2 = ptAtTheta(Math.PI);
  const P3 = ptAtTheta(Math.PI / 2);
  const P4 = ptAtTheta(-Math.PI / 2);

  const P5 = ptAtTheta(Math.PI / 4);
  const P6 = ptAtTheta(-Math.PI / 4);
  const P7 = ptAtTheta((3 * Math.PI) / 4);
  const P8 = ptAtTheta((-3 * Math.PI) / 4);

  const visibleArc3D: Point3D[] = [];
  const hiddenArc3D: Point3D[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    visibleArc3D.push(ptAtTheta(-Math.PI / 2 + t * Math.PI));
    hiddenArc3D.push(ptAtTheta(Math.PI / 2 + t * Math.PI));
  }

  return {
    cx,
    cy,
    radius,
    height,
    cutSlope,
    cutZc,
    P1,
    P2,
    P3,
    P4,
    P5,
    P6,
    P7,
    P8,
    visibleArc3D,
    hiddenArc3D,
  };
}

// ============================================================================
// 8. Q3-A Solver: Orthogonal Intersecting Cylinders (Axis-Orthogonal 柱柱相贯)
// ============================================================================

export interface CylinderIntersectionSolution {
  cx: number;
  cy: number;
  R: number;   // Vertical cylinder radius
  r: number;   // Horizontal cylinder radius (r < R)
  H: number;   // Vertical cylinder height
  z0: number;  // Horizontal cylinder axis elevation
  Lx: number;  // Half-length of horizontal cylinder along X
  // Special points on LEFT branch (+x side):
  // P1: highest (x = cx + R, y = cy, z = z0 + r)
  // P2: lowest  (x = cx + R, y = cy, z = z0 - r)
  // P3: frontmost / innermost (x = cx + sqrt(R^2 - r^2), y = cy + r, z = z0)
  // P4: backmost  / innermost (x = cx + sqrt(R^2 - r^2), y = cy - r, z = z0)
  // General points (front half, theta = ±45°):
  // P5: upper-front, P6: lower-front
  P1: Point3D;
  P2: Point3D;
  P3: Point3D;
  P4: Point3D;
  P5: Point3D;
  P6: Point3D;
  leftFrontCurve3D: Point3D[];  // theta in [-pi/2, +pi/2], y >= cy (visible front branch)
  rightFrontCurve3D: Point3D[]; // symmetric right branch (-x side)
  leftFullLoop3D: Point3D[];
}

export function solveOrthogonalCylinderIntersection(
  cx: number,
  cy: number,
  R: number,
  r: number,
  H: number,
  z0: number,
  Lx: number,
  samples = 64
): CylinderIntersectionSolution {
  if (r >= R) {
    throw new Error('Small horizontal cylinder radius r must be strictly smaller than vertical cylinder radius R');
  }

  const pt = (theta: number, branchSign: 1 | -1): Point3D => {
    const dy = r * Math.cos(theta);
    const dz = r * Math.sin(theta);
    const dx = Math.sqrt(Math.max(0, R * R - dy * dy));
    return {
      x: cx + branchSign * dx,
      y: cy + dy,
      z: z0 + dz,
    };
  };

  const P1 = pt(Math.PI / 2, 1);
  const P2 = pt(-Math.PI / 2, 1);
  const P3 = pt(0, 1);
  const P4 = pt(Math.PI, 1);
  const P5 = pt(Math.PI / 4, 1);
  const P6 = pt(-Math.PI / 4, 1);

  const leftFrontCurve3D: Point3D[] = [];
  const rightFrontCurve3D: Point3D[] = [];
  for (let i = 0; i <= samples; i++) {
    const theta = -Math.PI / 2 + (i / samples) * Math.PI;
    leftFrontCurve3D.push(pt(theta, 1));
    rightFrontCurve3D.push(pt(theta, -1));
  }

  const leftFullLoop3D: Point3D[] = [];
  for (let i = 0; i <= samples * 2; i++) {
    const theta = (i / (samples * 2)) * Math.PI * 2;
    leftFullLoop3D.push(pt(theta, 1));
  }

  return {
    cx,
    cy,
    R,
    r,
    H,
    z0,
    Lx,
    P1,
    P2,
    P3,
    P4,
    P5,
    P6,
    leftFrontCurve3D,
    rightFrontCurve3D,
    leftFullLoop3D,
  };
}
