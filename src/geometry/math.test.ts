import { describe, expect, it } from 'vitest';
import {
  planeSignedResidual,
  projectH,
  projectV,
  projectW,
  solveCylinderObliqueSection,
  solveHexPrismObliqueSection,
  solveLineTriangleIntersection,
  solveOrthogonalCylinderIntersection,
  solveTriangleVerticalPlaneIntersection,
} from './math';
import {
  buildSceneQ1A,
  buildSceneQ1B,
  buildSceneQ2A,
  buildSceneQ2B,
  buildSceneQ3A,
  runGeometrySelfCheck,
} from './scenes';
import { Point2D, Point3D } from '../types';

function expectOrthographicThreeLaws(p: Point3D, origin: Point2D) {
  const v = projectV(p, origin);
  const h = projectH(p, origin);
  const w = projectW(p, origin);
  // 长对正: V & H share X
  expect(v.x).toBeCloseTo(h.x, 9);
  // 高平齐: V & W share Y
  expect(v.y).toBeCloseTo(w.y, 9);
  // 宽相等: H distance below OX === W distance right of OZ
  expect(h.y - origin.y).toBeCloseTo(w.x - origin.x, 9);
}

describe('Descriptive Geometry Math Engine (GB First-Angle Projection)', () => {
  it('Q1-A: auxiliary plane method matches direct 3D ray-plane intersection & orthographic alignment', () => {
    const scene = buildSceneQ1A();
    const sol = scene.verificationMeta.solution as ReturnType<typeof solveLineTriangleIntersection>;

    // Piercing point K matches direct 3D intersection to machine precision
    expect(sol.K.x).toBeCloseTo(sol.K_direct3D.x, 7);
    expect(sol.K.y).toBeCloseTo(sol.K_direct3D.y, 7);
    expect(sol.K.z).toBeCloseTo(sol.K_direct3D.z, 7);
    expect(sol.tK).toBeGreaterThan(0.15);
    expect(sol.tK).toBeLessThan(0.85);

    // K, P1, P2 strictly lie on plane ABC
    expect(Math.abs(planeSignedResidual(sol.planeABC, sol.K))).toBeLessThan(1e-7);
    expect(Math.abs(planeSignedResidual(sol.planeABC, sol.P1))).toBeLessThan(1e-7);
    expect(Math.abs(planeSignedResidual(sol.planeABC, sol.P2))).toBeLessThan(1e-7);

    // Orthographic alignment for all points
    for (const pt of [sol.A, sol.B, sol.C, sol.D, sol.E, sol.P1, sol.P2, sol.K]) {
      expectOrthographicThreeLaws(pt, scene.origin);
    }

    // Ghost points truly share projection coordinates in their respective views
    expect(projectV(sol.ghostV_onTri, scene.origin).x).toBeCloseTo(
      projectV(sol.ghostV_onLine, scene.origin).x,
      7
    );
    expect(projectV(sol.ghostV_onTri, scene.origin).y).toBeCloseTo(
      projectV(sol.ghostV_onLine, scene.origin).y,
      7
    );
    expect(Math.abs(sol.ghostV_onLine.y - sol.ghostV_onTri.y)).toBeGreaterThan(20);

    expect(projectH(sol.ghostH_onLine, scene.origin).x).toBeCloseTo(
      projectH(sol.ghostH_onTri, scene.origin).x,
      7
    );
    expect(projectH(sol.ghostH_onLine, scene.origin).y).toBeCloseTo(
      projectH(sol.ghostH_onTri, scene.origin).y,
      7
    );
    expect(Math.abs(sol.ghostH_onLine.z - sol.ghostH_onTri.z)).toBeGreaterThan(20);

    // Both visible and hidden segments exist in V and H views
    expect(sol.vLineSegments.some((s) => !s.visible)).toBe(true);
    expect(sol.hLineSegments.some((s) => !s.visible)).toBe(true);
  });

  it('Q1-B: triangle & vertical-projecting plane intersection MN satisfies both plane equations', () => {
    const scene = buildSceneQ1B();
    const sol = scene.verificationMeta.solution as ReturnType<typeof solveTriangleVerticalPlaneIntersection>;

    for (const pt of [sol.M, sol.N]) {
      expect(Math.abs(planeSignedResidual(sol.planeABC, pt))).toBeLessThan(1e-7);
      expect(Math.abs(planeSignedResidual(sol.planeDEFG, pt))).toBeLessThan(1e-7);
      expectOrthographicThreeLaws(pt, scene.origin);
    }

    // Ghost points share V-view projection and have clear Y separation
    const qV = projectV(sol.ghostV_onQuad, scene.origin);
    const tV = projectV(sol.ghostV_onTri, scene.origin);
    expect(qV.x).toBeCloseTo(tV.x, 7);
    expect(qV.y).toBeCloseTo(tV.y, 7);
    expect(Math.abs(sol.ghostV_onQuad.y - sol.ghostV_onTri.y)).toBeGreaterThan(15);

    // Both planes have partial occlusion in V-view
    expect(sol.triVSegments.some((s) => !s.visible) || sol.quadVSegments.some((s) => !s.visible)).toBe(true);
  });

  it('Q2-A: hexagonal prism oblique cut satisfies prism boundary, cutting plane, and three laws', () => {
    const scene = buildSceneQ2A();
    const sol = scene.verificationMeta.solution as ReturnType<typeof solveHexPrismObliqueSection>;

    for (const p of sol.sectionPoints) {
      // Plane equation z = zc + m*(x - cx)
      expect(p.z).toBeCloseTo(sol.cutZc + sol.cutSlope * (p.x - sol.cx), 8);
      expect(p.z).toBeGreaterThan(0);
      expect(p.z).toBeLessThanOrEqual(sol.height + 1e-7);
      expectOrthographicThreeLaws(p, scene.origin);
    }
    // P2, P3, P4 lie on circumcircle of regular hexagon
    for (const idx of [1, 2, 3]) {
      const p = sol.sectionPoints[idx];
      expect(Math.hypot(p.x - sol.cx, p.y - sol.cy)).toBeCloseTo(sol.radius, 8);
    }
  });

  it('Q2-B: vertical cylinder oblique ellipse section satisfies cylinder + plane equations & W-ellipse', () => {
    const scene = buildSceneQ2B();
    const sol = scene.verificationMeta.solution as ReturnType<typeof solveCylinderObliqueSection>;

    const allPts = [
      sol.P1, sol.P2, sol.P3, sol.P4,
      sol.P5, sol.P6, sol.P7, sol.P8,
      ...sol.visibleArc3D,
      ...sol.hiddenArc3D,
    ];
    for (const p of allPts) {
      // Cylinder surface equation
      expect(Math.hypot(p.x - sol.cx, p.y - sol.cy)).toBeCloseTo(sol.radius, 8);
      // Cutting plane equation
      expect(p.z).toBeCloseTo(sol.cutZc + sol.cutSlope * (p.x - sol.cx), 8);
      // W-view analytical ellipse equation: ((y-cy)/R)^2 + ((z-zc)/(mR))^2 = 1
      const ell =
        Math.pow((p.y - sol.cy) / sol.radius, 2) +
        Math.pow((p.z - sol.cutZc) / (sol.cutSlope * sol.radius), 2);
      expect(ell).toBeCloseTo(1, 8);
      expectOrthographicThreeLaws(p, scene.origin);
    }
  });

  it('Q3-A: orthogonal cylinder intersection strictly satisfies both cylinder equations & bends toward large axis', () => {
    const scene = buildSceneQ3A('solid-solid');
    const sol = scene.verificationMeta.solution as ReturnType<typeof solveOrthogonalCylinderIntersection>;

    for (const p of [...sol.leftFrontCurve3D, ...sol.rightFrontCurve3D]) {
      // Vertical cylinder (radius R)
      expect(Math.hypot(p.x - sol.cx, p.y - sol.cy)).toBeCloseTo(sol.R, 8);
      // Horizontal cylinder (radius r)
      expect(Math.hypot(p.y - sol.cy, p.z - sol.z0)).toBeCloseTo(sol.r, 8);
      expectOrthographicThreeLaws(p, scene.origin);
    }

    // Curve bends toward large cylinder axis: |P3.x - cx| < |P1.x - cx| = R
    expect(Math.abs(sol.P1.x - sol.cx)).toBeCloseTo(sol.R, 8);
    expect(Math.abs(sol.P3.x - sol.cx)).toBeLessThan(sol.R);
    expect(Math.abs(sol.P3.x - sol.cx)).toBeCloseTo(Math.sqrt(sol.R * sol.R - sol.r * sol.r), 8);

    // All 3 variants build cleanly
    expect(buildSceneQ3A('hole-solid').steps.length).toBe(4);
    expect(buildSceneQ3A('hole-hole').steps.length).toBe(4);
  });

  it('Console self-check routine passes all built-in scenes', () => {
    const res = runGeometrySelfCheck();
    expect(res.ok).toBe(true);
    expect(res.report.length).toBeGreaterThanOrEqual(5);
  });
});
