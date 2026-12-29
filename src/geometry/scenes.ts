import { Point2D, Q3Variant, VectorPrimitive, VectorScene, VectorSceneId } from '../types';
import {
  miterPointForY,
  projectH,
  projectV,
  projectW,
  solveCylinderObliqueSection,
  solveHexPrismObliqueSection,
  solveLineTriangleIntersection,
  solveOrthogonalCylinderIntersection,
  solveTriangleVerticalPlaneIntersection,
} from './math';

export const WORLD_WIDTH = 1200;
export const WORLD_HEIGHT = 840;

// Helper to draw clean V/H two-view OX axis
function makeTwoViewAxes(origin: Point2D, leftX: number, rightX: number): VectorPrimitive[] {
  return [
    { kind: 'segment', p1: { x: leftX, y: origin.y }, p2: { x: rightX, y: origin.y }, role: 'axis' },
    { kind: 'label', p: { x: leftX - 18, y: origin.y + 5 }, text: 'X', color: '#475569', fontSize: 16 },
    { kind: 'label', p: { x: rightX + 14, y: origin.y + 5 }, text: 'O', color: '#475569', fontSize: 16 },
    { kind: 'label', p: { x: leftX + 22, y: origin.y - 16 }, text: 'V (主视图)', color: '#64748B', fontSize: 13 },
    { kind: 'label', p: { x: leftX + 22, y: origin.y + 24 }, text: 'H (俯视图)', color: '#64748B', fontSize: 13 },
  ];
}

// Helper to draw clean three-view OX/OZ/OY axes + 45° miter line
function makeThreeViewAxes(origin: Point2D): VectorPrimitive[] {
  const left = 80;
  const right = 1120;
  const top = 46;
  const bottom = 795;
  const miterLen = 335;
  return [
    { kind: 'segment', p1: { x: left, y: origin.y }, p2: { x: right, y: origin.y }, role: 'axis' },
    { kind: 'segment', p1: { x: origin.x, y: top }, p2: { x: origin.x, y: bottom }, role: 'axis' },
    {
      kind: 'segment',
      p1: origin,
      p2: { x: origin.x + miterLen, y: origin.y + miterLen },
      role: 'construction',
      color: '#94A3B8',
    },
    { kind: 'label', p: { x: left - 18, y: origin.y + 5 }, text: 'X', color: '#475569', fontSize: 15 },
    { kind: 'label', p: { x: origin.x - 16, y: top + 6 }, text: 'Z', color: '#475569', fontSize: 15 },
    { kind: 'label', p: { x: right - 26, y: origin.y - 10 }, text: 'Yw', color: '#475569', fontSize: 14 },
    { kind: 'label', p: { x: origin.x - 28, y: bottom - 4 }, text: 'Yh', color: '#475569', fontSize: 14 },
    { kind: 'label', p: { x: origin.x - 18, y: origin.y + 18 }, text: 'O', color: '#475569', fontSize: 14 },
    { kind: 'label', p: { x: origin.x + miterLen - 20, y: origin.y + miterLen + 18 }, text: '45°', color: '#94A3B8', fontSize: 12 },
    { kind: 'label', p: { x: left + 12, y: top + 14 }, text: 'V · 主视图', color: '#64748B', fontSize: 13 },
    { kind: 'label', p: { x: left + 12, y: origin.y + 26 }, text: 'H · 俯视图', color: '#64748B', fontSize: 13 },
    { kind: 'label', p: { x: origin.x + 18, y: top + 14 }, text: 'W · 左视图', color: '#64748B', fontSize: 13 },
  ];
}

// ============================================================================
// Scene Q1-A: Line DE intersecting Triangle ABC (Auxiliary Front-Projecting Plane)
// ============================================================================

export function buildSceneQ1A(): VectorScene {
  const origin: Point2D = { x: 1060, y: 420 };
  const A = { x: 820, y: 270, z: 105 };
  const B = { x: 510, y: 65, z: 335 };
  const C = { x: 210, y: 310, z: 140 };
  const D = { x: 760, y: 330, z: 325 };
  const E = { x: 250, y: 65, z: 72 };

  const sol = solveLineTriangleIntersection(A, B, C, D, E, origin);

  const av = projectV(A, origin), bv = projectV(B, origin), cv = projectV(C, origin);
  const ah = projectH(A, origin), bh = projectH(B, origin), ch = projectH(C, origin);
  const dv = projectV(D, origin), ev = projectV(E, origin);
  const dh = projectH(D, origin), eh = projectH(E, origin);
  const p1v = projectV(sol.P1, origin), p2v = projectV(sol.P2, origin);
  const p1h = projectH(sol.P1, origin), p2h = projectH(sol.P2, origin);
  const kv = projectV(sol.K, origin), kh = projectH(sol.K, origin);

  const gV_ptV = projectV(sol.ghostV_onTri, origin);
  const gV_triH = projectH(sol.ghostV_onTri, origin);
  const gV_lineH = projectH(sol.ghostV_onLine, origin);
  const gV_edgeName = sol.ghostV_onTri === sol.P1 ? sol.edge1Name : sol.edge2Name;
  const gH_lineV = projectV(sol.ghostH_onLine, origin);
  const gH_triV = projectV(sol.ghostH_onTri, origin);
  const gH_ptH = projectH(sol.ghostH_onLine, origin);

  const basePrimitives: VectorPrimitive[] = [
    ...makeTwoViewAxes(origin, 110, 1060),
    // Triangle △ABC (V & H)
    { kind: 'polyline', points: [av, bv, cv], closed: true, role: 'visible' },
    { kind: 'polyline', points: [ah, bh, ch], closed: true, role: 'visible' },
    // Given line DE as thin construction/initial line (student draws visibility & K)
    { kind: 'segment', p1: dv, p2: ev, role: 'visible', width: 2.0, color: '#334155' },
    { kind: 'segment', p1: dh, p2: eh, role: 'visible', width: 2.0, color: '#334155' },
    // Vertex labels
    { kind: 'point', p: av, label: "a'", labelOffset: { x: -20, y: 6 }, radius: 3 },
    { kind: 'point', p: bv, label: "b'", labelOffset: { x: 8, y: -10 }, radius: 3 },
    { kind: 'point', p: cv, label: "c'", labelOffset: { x: 10, y: 6 }, radius: 3 },
    { kind: 'point', p: ah, label: 'a', labelOffset: { x: -18, y: 6 }, radius: 3 },
    { kind: 'point', p: bh, label: 'b', labelOffset: { x: 8, y: -8 }, radius: 3 },
    { kind: 'point', p: ch, label: 'c', labelOffset: { x: 10, y: 6 }, radius: 3 },
    { kind: 'point', p: dv, label: "d'", labelOffset: { x: -18, y: -6 }, radius: 3 },
    { kind: 'point', p: ev, label: "e'", labelOffset: { x: 10, y: 6 }, radius: 3 },
    { kind: 'point', p: dh, label: 'd', labelOffset: { x: -18, y: -6 }, radius: 3 },
    { kind: 'point', p: eh, label: 'e', labelOffset: { x: 10, y: 6 }, radius: 3 },
  ];

  // Extend auxiliary plane trace slightly past d' and e'
  const auxDir = { x: ev.x - dv.x, y: ev.y - dv.y };
  const auxP1 = { x: dv.x - auxDir.x * 0.08, y: dv.y - auxDir.y * 0.08 };
  const auxP2 = { x: ev.x + auxDir.x * 0.08, y: ev.y + auxDir.y * 0.08 };

  const steps = [
    {
      id: 'q1a-s1',
      title: '过直线 DE 作辅助正垂面 Pv',
      theorem: '辅助平面法 · 第 1 步（积聚性）',
      explanation:
        "过直线 DE 作正垂面 P，其正面投影 Pv 积聚成直线并与 d'e' 重合。利用积聚性可直接读出辅助面与 △ABC 两条边（" +
        `${sol.edge1Name} 与 ${sol.edge2Name}）的交点正面投影 1'、2'。`,
      primitives: [
        { kind: 'segment', p1: auxP1, p2: auxP2, role: 'aux-plane' } as VectorPrimitive,
        { kind: 'label', p: { x: auxP1.x - 24, y: auxP1.y - 6 }, text: 'Pv', color: '#0284C7', fontSize: 15 } as VectorPrimitive,
        { kind: 'point', p: p1v, label: "1'", labelOffset: { x: -18, y: -10 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p2v, label: "2'", labelOffset: { x: 10, y: -10 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
    {
      id: 'q1a-s2',
      title: '长对正下引求交线 ⅠⅡ 的水平投影 1-2',
      theorem: '长对正 + 线上取点',
      explanation:
        `从 1'、2' 分别竖直向下引投影连线，对应交到俯视图 △abc 的 ${sol.edge1Name}、${sol.edge2Name} 边上得 1、2；连接 1-2 即为辅助面 P 与 △ABC 交线 ⅠⅡ 的水平投影。`,
      primitives: [
        { kind: 'segment', p1: p1v, p2: p1h, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p2v, p2: p2h, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'point', p: p1h, label: '1', labelOffset: { x: -18, y: 12 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p2h, label: '2', labelOffset: { x: 10, y: 14 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'segment', p1: p1h, p2: p2h, role: 'aux-plane' } as VectorPrimitive,
      ],
    },
    {
      id: 'q1a-s3',
      title: '求贯穿点 K 的水平投影 k 与正面投影 k\'',
      theorem: '三面共点（交线 ⅠⅡ ∩ 直线 DE = K）',
      explanation:
        "在俯视图中，交线 1-2 与 de 的交点即为贯穿点 k；由 k 竖直向上引“长对正”连线交 d'e' 于 k'。点 K 既是线面交点，也是可见性分界点！",
      primitives: [
        { kind: 'point', p: kh, label: 'k', labelOffset: { x: 10, y: -10 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'segment', p1: kh, p2: kv, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'point', p: kv, label: "k'", labelOffset: { x: 10, y: -10 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q1a-s4',
      title: "重影点判别主视图 (V) 可见性",
      theorem: 'V 面看前后（H 面 y 大者即靠下者可见）',
      explanation:
        `在 V 面交点处取重影点 3'(在 DE 上) 与 ${sol.ghostV_onTri === sol.P1 ? "1'" : "2'"}(在 ${gV_edgeName} 边上)。沿竖直线下看 H 面：y(3)=${sol.ghostV_onLine.y.toFixed(0)} ${
          sol.ghostV_lineVisible ? '>' : '<'
        } y(${sol.ghostV_onTri === sol.P1 ? '1' : '2'})=${sol.ghostV_onTri.y.toFixed(0)}，故该侧 ${
          sol.ghostV_lineVisible ? "DE 在 △ABC 前方可见（画粗实线），过 k' 后另一侧被遮挡画细虚线" : "DE 在 △ABC 后方被遮挡（画细虚线），过 k' 后另一侧可见画粗实线"
        }！`,
      primitives: [
        // Cover base DE in V-view cleanly, then render exact visible/hidden segments
        { kind: 'segment', p1: dv, p2: ev, role: 'erase-gap', width: 5 } as VectorPrimitive,
        ...sol.vLineSegments.map((s) => ({
          kind: 'segment' as const,
          p1: s.p0,
          p2: s.p1,
          role: s.visible ? ('answer-visible' as const) : ('answer-hidden' as const),
        })),
        { kind: 'point', p: kv, label: "k'", labelOffset: { x: 10, y: -10 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
      transientPrimitives: [
        { kind: 'point', p: gV_ptV, label: `${sol.ghostV_onTri === sol.P1 ? "1'" : "2'"}(3')`, labelOffset: { x: -46, y: -14 }, color: '#D97706', radius: 5.5, hollow: true } as VectorPrimitive,
        { kind: 'segment', p1: gV_ptV, p2: gV_lineH.y > gV_triH.y ? gV_lineH : gV_triH, role: 'ghost-highlight' } as VectorPrimitive,
        { kind: 'point', p: gV_lineH, label: '3(DE)', labelOffset: { x: 8, y: 4 }, color: '#D97706', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: gV_triH, label: `${sol.ghostV_onTri === sol.P1 ? '1' : '2'}(${gV_edgeName})`, labelOffset: { x: 8, y: 14 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
    {
      id: 'q1a-s5',
      title: '重影点判别俯视图 (H) 可见性并完成作图',
      theorem: 'H 面看上下（V 面 z 大者即靠上者可见）',
      explanation:
        `在 H 面 de 与 ${sol.ghostH_edgeName} 交点 4(5) 处，沿竖直线向上看 V 面：z(4)=${sol.ghostH_onLine.z.toFixed(0)} ${
          sol.ghostH_lineVisible ? '>' : '<'
        } z(5)=${sol.ghostH_onTri.z.toFixed(0)}，故 ${
          sol.ghostH_lineVisible ? '该侧直线在平面上方可见，过 k 点后被遮挡画细虚线' : '该侧直线在平面下方被遮挡画细虚线，过 k 点后可见画粗实线'
        }。注意露出 △abc 边界外始终画粗实线！`,
      primitives: [
        { kind: 'segment', p1: dh, p2: eh, role: 'erase-gap', width: 5 } as VectorPrimitive,
        ...sol.hLineSegments.map((s) => ({
          kind: 'segment' as const,
          p1: s.p0,
          p2: s.p1,
          role: s.visible ? ('answer-visible' as const) : ('answer-hidden' as const),
        })),
        { kind: 'point', p: kh, label: 'k', labelOffset: { x: 10, y: -10 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
      transientPrimitives: [
        { kind: 'point', p: gH_ptH, label: '4(5)', labelOffset: { x: 10, y: 16 }, color: '#D97706', radius: 5.5, hollow: true } as VectorPrimitive,
        { kind: 'segment', p1: gH_ptH, p2: gH_lineV.y < gH_triV.y ? gH_lineV : gH_triV, role: 'ghost-highlight' } as VectorPrimitive,
        { kind: 'point', p: gH_lineV, label: "4'(DE)", labelOffset: { x: 8, y: -6 }, color: '#D97706', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: gH_triV, label: `5'(${sol.ghostH_edgeName})`, labelOffset: { x: 8, y: 12 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
  ];

  return {
    id: 'q1-a',
    title: 'Q1-A · 直线 DE 与 △ABC 相交（辅助平面法）',
    subtitle: '求贯穿点 K 并用重影点法判别 V、H 两面可见性',
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    origin,
    basePrimitives,
    steps,
    verificationMeta: { solution: sol },
  };
}

// ============================================================================
// Scene Q1-B: Triangle ABC intersecting Vertical-Projecting Plane □DEFG (铅垂面)
// ============================================================================

export function buildSceneQ1B(): VectorScene {
  const origin: Point2D = { x: 1060, y: 420 };
  const A = { x: 810, y: 270, z: 115 };
  const B = { x: 520, y: 65, z: 345 };
  const C = { x: 205, y: 295, z: 150 };
  // Vertical-projecting rectangle □DEFG (perpendicular to H: D&E share x,y; G&F share x,y)
  const D = { x: 750, y: 120, z: 75 };
  const E = { x: 750, y: 120, z: 310 };
  const F = { x: 310, y: 340, z: 310 };
  const G = { x: 310, y: 340, z: 75 };

  const sol = solveTriangleVerticalPlaneIntersection(A, B, C, D, E, F, G, origin);

  const av = projectV(A, origin), bv = projectV(B, origin), cv = projectV(C, origin);
  const ah = projectH(A, origin), bh = projectH(B, origin), ch = projectH(C, origin);
  const dv = projectV(D, origin), ev = projectV(E, origin), fv = projectV(F, origin), gv = projectV(G, origin);
  const dh = projectH(D, origin), gh = projectH(G, origin);
  const mv = projectV(sol.M, origin), nv = projectV(sol.N, origin);
  const mh = projectH(sol.M, origin), nh = projectH(sol.N, origin);

  const gV_ptV = projectV(sol.ghostV_onQuad, origin);
  const gV_quadH = projectH(sol.ghostV_onQuad, origin);
  const gV_triH = projectH(sol.ghostV_onTri, origin);

  const basePrimitives: VectorPrimitive[] = [
    ...makeTwoViewAxes(origin, 110, 1060),
    // Base initial outlines (thin/medium neutral until visibility is resolved)
    { kind: 'polyline', points: [av, bv, cv], closed: true, role: 'visible', width: 2.0, color: '#334155' },
    { kind: 'polyline', points: [dv, ev, fv, gv], closed: true, role: 'visible', width: 2.0, color: '#334155' },
    { kind: 'polyline', points: [ah, bh, ch], closed: true, role: 'visible' },
    { kind: 'segment', p1: dh, p2: gh, role: 'visible', width: 2.8, color: '#111827' },
    // Labels
    { kind: 'point', p: av, label: "a'", labelOffset: { x: -20, y: 8 }, radius: 3 },
    { kind: 'point', p: bv, label: "b'", labelOffset: { x: 8, y: -8 }, radius: 3 },
    { kind: 'point', p: cv, label: "c'", labelOffset: { x: 10, y: 6 }, radius: 3 },
    { kind: 'point', p: dv, label: "d'", labelOffset: { x: -20, y: 8 }, radius: 3 },
    { kind: 'point', p: ev, label: "e'", labelOffset: { x: -20, y: -8 }, radius: 3 },
    { kind: 'point', p: fv, label: "f'", labelOffset: { x: 10, y: -8 }, radius: 3 },
    { kind: 'point', p: gv, label: "g'", labelOffset: { x: 10, y: 8 }, radius: 3 },
    { kind: 'point', p: ah, label: 'a', labelOffset: { x: -18, y: 8 }, radius: 3 },
    { kind: 'point', p: bh, label: 'b', labelOffset: { x: 8, y: -8 }, radius: 3 },
    { kind: 'point', p: ch, label: 'c', labelOffset: { x: 10, y: 6 }, radius: 3 },
    { kind: 'point', p: dh, label: 'd(e)', labelOffset: { x: -34, y: -8 }, radius: 3 },
    { kind: 'point', p: gh, label: 'g(f)', labelOffset: { x: 8, y: 12 }, radius: 3 },
  ];

  const steps = [
    {
      id: 'q1b-s1',
      title: '识别铅垂面 □DEFG 的水平积聚性',
      theorem: '特殊位置平面积聚性',
      explanation:
        '在俯视图 (H) 中，□DEFG 积聚为一条直线段 d(e)-g(f)，说明 □DEFG 是铅垂面（⊥ H 面）。因此两平面交线 MN 的水平投影 mn 必积聚在该直线上！',
      primitives: [
        { kind: 'segment', p1: dh, p2: gh, role: 'aux-plane' } as VectorPrimitive,
        { kind: 'label', p: { x: (dh.x + gh.x) / 2 + 12, y: (dh.y + gh.y) / 2 - 12 }, text: '□DEFG (积聚)', color: '#0284C7', fontSize: 13 } as VectorPrimitive,
      ],
    },
    {
      id: 'q1b-s2',
      title: '直接在 H 面读取交线端点 m、n',
      theorem: '积聚性求共有点',
      explanation:
        `俯视图中 d(e)-g(f) 与 △abc 的 ${sol.mEdgeName}、${sol.nEdgeName} 边相交，直接得到交线两端点的水平投影 m 与 n（mn 即为交线在 H 面的实交段）。`,
      primitives: [
        { kind: 'segment', p1: mh, p2: nh, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'point', p: mh, label: 'm', labelOffset: { x: -18, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: nh, label: 'n', labelOffset: { x: 8, y: 16 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q1b-s3',
      title: "长对正上引求交线正面投影 m'n'",
      theorem: '长对正 + 线上取点',
      explanation:
        `由 m、n 竖直向上引投影连线，分别交 △a'b'c' 对应的 ${sol.mEdgeName}、${sol.nEdgeName} 边于 m'、n'；连接 m'n' 即为两平面交线的正面投影！`,
      primitives: [
        { kind: 'segment', p1: mh, p2: mv, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'segment', p1: nh, p2: nv, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'segment', p1: mv, p2: nv, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'point', p: mv, label: "m'", labelOffset: { x: -22, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: nv, label: "n'", labelOffset: { x: 10, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q1b-s4',
      title: "利用重影点判别主视图 (V) 遮挡关系",
      theorem: '交线 MN 为唯一分界线 · V 面看前后（y 大者可见）',
      explanation:
        `选取 V 面边交叉重影点 1'(2')，竖直下引到 H 面得 1(在 □DEFG 上) 与 2(在 △ABC 上)：y(1)=${sol.ghostV_onQuad.y.toFixed(0)} ${
          sol.ghostV_quadVisible ? '>' : '<'
        } y(2)=${sol.ghostV_onTri.y.toFixed(0)}，故该侧 ${
          sol.ghostV_quadVisible ? '□DEFG 在前可见、△ABC 在后被遮挡' : '△ABC 在前可见、□DEFG 在后被遮挡'
        }；越过交线 m'n' 另一侧前后关系正好互换！`,
      primitives: [
        // Erase neutral base overlaps in V-view, redraw exact resolved visible/hidden contours
        { kind: 'polyline', points: [av, bv, cv], closed: true, role: 'erase-gap', width: 5 } as VectorPrimitive,
        { kind: 'polyline', points: [dv, ev, fv, gv], closed: true, role: 'erase-gap', width: 5 } as VectorPrimitive,
        ...sol.triVSegments.map((s) => ({
          kind: 'segment' as const,
          p1: s.p0,
          p2: s.p1,
          role: s.visible ? ('visible' as const) : ('answer-hidden' as const),
          color: s.visible ? '#111827' : '#DC2626',
        })),
        ...sol.quadVSegments.map((s) => ({
          kind: 'segment' as const,
          p1: s.p0,
          p2: s.p1,
          role: s.visible ? ('visible' as const) : ('answer-hidden' as const),
          color: s.visible ? '#0F4C81' : '#DC2626',
        })),
        { kind: 'segment', p1: mv, p2: nv, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'point', p: mv, label: "m'", labelOffset: { x: -22, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: nv, label: "n'", labelOffset: { x: 10, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
      transientPrimitives: [
        { kind: 'point', p: gV_ptV, label: "1'(2')", labelOffset: { x: 10, y: -12 }, color: '#D97706', radius: 5.5, hollow: true } as VectorPrimitive,
        { kind: 'segment', p1: gV_ptV, p2: gV_quadH.y > gV_triH.y ? gV_quadH : gV_triH, role: 'ghost-highlight' } as VectorPrimitive,
        { kind: 'point', p: gV_quadH, label: '1(□)', labelOffset: { x: 8, y: 4 }, color: '#D97706', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: gV_triH, label: '2(△)', labelOffset: { x: 8, y: 14 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
  ];

  return {
    id: 'q1-b',
    title: 'Q1-B · △ABC 与铅垂面 □DEFG 相交',
    subtitle: '利用铅垂面积聚性求交线 MN，并判别主视图完整虚实',
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    origin,
    basePrimitives,
    steps,
    verificationMeta: { solution: sol },
  };
}

// ============================================================================
// Scene Q2-A: Front-Projecting Plane Obliquely Cutting a Regular Hexagonal Prism
// ============================================================================

export function buildSceneQ2A(): VectorScene {
  const origin: Point2D = { x: 640, y: 430 };
  const cx = 270;
  const cy = 185;
  const radius = 110;
  const height = 270;
  const cutSlope = 1.25;
  const cutZc = 250; // xTopCut = 270 + (270 - 250)/1.25 = 286 (strictly inside [215, 325])

  const sol = solveHexPrismObliqueSection(cx, cy, radius, height, cutSlope, cutZc);
  const [P1, P2, P3, P4, P5] = sol.sectionPoints;

  // Centerlines
  const vAxisBot = projectV({ x: cx, y: cy, z: -18 }, origin);
  const vAxisTop = projectV({ x: cx, y: cy, z: height + 22 }, origin);
  const hAxisLeft = projectH({ x: cx + radius + 24, y: cy, z: 0 }, origin);
  const hAxisRight = projectH({ x: cx - radius - 24, y: cy, z: 0 }, origin);
  const hAxisBack = projectH({ x: cx, y: cy - radius - 14, z: 0 }, origin);
  const hAxisFront = projectH({ x: cx, y: cy + radius + 14, z: 0 }, origin);
  const wAxisBot = projectW({ x: cx, y: cy, z: -18 }, origin);
  const wAxisTop = projectW({ x: cx, y: cy, z: height + 22 }, origin);

  // V-view remaining cut prism vertices (given in problem statement!)
  const vBaseLeft = projectV(sol.baseHex[0], origin);
  const vBaseFL = projectV(sol.baseHex[1], origin);
  const vBaseFR = projectV(sol.baseHex[2], origin);
  const vBaseRight = projectV(sol.baseHex[3], origin);
  const vTopLeft = projectV(sol.topHex[0], origin);
  const vTopFL = projectV(sol.topHex[1], origin);

  const p1v = projectV(P1, origin), p2v = projectV(P2, origin), p3v = projectV(P3, origin);
  const p1h = projectH(P1, origin), p2h = projectH(P2, origin), p3h = projectH(P3, origin), p4h = projectH(P4, origin), p5h = projectH(P5, origin);
  const p1w = projectW(P1, origin), p2w = projectW(P2, origin), p3w = projectW(P3, origin), p4w = projectW(P4, origin), p5w = projectW(P5, origin);

  const hHexPts = sol.baseHex.map((p) => projectH(p, origin));
  const wBackBot = projectW({ x: cx, y: P4.y, z: 0 }, origin);
  const wFrontBot = projectW({ x: cx, y: P2.y, z: 0 }, origin);
  const wBackTop = projectW({ x: cx, y: P5.y, z: height }, origin);
  const wFrontTop = projectW({ x: cx, y: P1.y, z: height }, origin);
  const wMidBot = projectW({ x: cx, y: cy, z: 0 }, origin);
  const wMidTop = projectW({ x: cx, y: cy, z: height }, origin);

  // Miter helpers for W-view construction
  const mYFront = miterPointForY(P1.y, origin);
  const mYMid = miterPointForY(cy, origin);
  const mYBack = miterPointForY(P5.y, origin);

  const basePrimitives: VectorPrimitive[] = [
    ...makeThreeViewAxes(origin),
    // Centerlines
    { kind: 'segment', p1: vAxisBot, p2: vAxisTop, role: 'centerline' },
    { kind: 'segment', p1: hAxisLeft, p2: hAxisRight, role: 'centerline' },
    { kind: 'segment', p1: hAxisBack, p2: hAxisFront, role: 'centerline' },
    { kind: 'segment', p1: wAxisBot, p2: wAxisTop, role: 'centerline' },
    // V-view: Complete cut front view (given!)
    { kind: 'polyline', points: [vBaseLeft, vTopLeft, p1v, p3v, vBaseRight], closed: true, role: 'visible' },
    { kind: 'segment', p1: vBaseFL, p2: vTopFL, role: 'visible' },
    { kind: 'segment', p1: vBaseFR, p2: p2v, role: 'visible' },
    // H-view: Uncut base regular hexagon outer boundary (given; student adds top cut line!)
    { kind: 'polyline', points: hHexPts, closed: true, role: 'visible' },
    // W-view: Outer uncut prism silhouette (given; student completes cut intersection lines!)
    { kind: 'polyline', points: [wBackBot, wBackTop, wFrontTop, wFrontBot], closed: true, role: 'visible' },
    { kind: 'segment', p1: wMidBot, p2: wMidTop, role: 'visible' },
  ];

  const steps = [
    {
      id: 'q2a-s1',
      title: '标注主视图积聚性截交线上的共有点',
      theorem: '正垂面积聚性 + 棱柱表面性',
      explanation:
        "截平面为正垂面，在主视图积聚为斜直线 1'(5')-2'(4')-3'。依次标出：顶面前后棱交点 1'(5')、右前后竖棱交点 2'(4')、最右竖棱交点 3'。",
      primitives: [
        { kind: 'segment', p1: p1v, p2: p3v, role: 'aux-plane' } as VectorPrimitive,
        { kind: 'point', p: p1v, label: "1'(5')", labelOffset: { x: -4, y: -14 }, color: '#0284C7', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p2v, label: "2'(4')", labelOffset: { x: 10, y: -8 }, color: '#0284C7', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p3v, label: "3'", labelOffset: { x: 10, y: -4 }, color: '#0284C7', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q2a-s2',
      title: '长对正下引求俯视图 (H) 截交线',
      theorem: '长对正（V → H）',
      explanation:
        "因正六棱柱各侧面垂直于 H 面，点 2、3、4 分别积聚在六边形右侧三顶点上；由 1'(5') 竖直下引交六边形前后水平顶边得 1、5，连接 1-5（粗实线，顶面截口可见）即完成俯视图！",
      primitives: [
        { kind: 'segment', p1: p1v, p2: p1h, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p2v, p2: p2h, role: 'construction', color: '#94A3B8' } as VectorPrimitive,
        { kind: 'segment', p1: p3v, p2: p3h, role: 'construction', color: '#94A3B8' } as VectorPrimitive,
        { kind: 'segment', p1: p1h, p2: p5h, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'point', p: p1h, label: '1', labelOffset: { x: -4, y: 18 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p5h, label: '5', labelOffset: { x: -4, y: -12 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p2h, label: '2', labelOffset: { x: 8, y: 14 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p3h, label: '3', labelOffset: { x: 10, y: 5 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p4h, label: '4', labelOffset: { x: 8, y: -10 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
    {
      id: 'q2a-s3',
      title: '高平齐 + 宽相等求左视图 (W) 各共有点',
      theorem: '高平齐（V → W）+ 45°折线宽相等（H → W）',
      explanation:
        "从 V 面 2'(4')、3' 水平向右引线（高平齐），同时从 H 面 1/2、3、4/5 向右碰 45° 折线后竖直上引（宽相等），交得左视图 1''、2''、3''、4''、5''！",
      primitives: [
        // Horizontal alignment rays from V to W
        { kind: 'segment', p1: p1v, p2: p1w, role: 'construction', color: '#94A3B8' } as VectorPrimitive,
        { kind: 'segment', p1: p2v, p2: p2w, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p3v, p2: p3w, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        // 45° miter relays from H to W
        { kind: 'polyline', points: [p2h, mYFront, p2w], role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'polyline', points: [p3h, mYMid, p3w], role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'polyline', points: [p4h, mYBack, p4w], role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'point', p: p1w, label: "1''", labelOffset: { x: 8, y: -10 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p5w, label: "5''", labelOffset: { x: -24, y: -10 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p2w, label: "2''", labelOffset: { x: 10, y: 4 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p3w, label: "3''", labelOffset: { x: 10, y: 12 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p4w, label: "4''", labelOffset: { x: -26, y: 4 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q2a-s4',
      title: '判别左视图虚实并依次连线',
      theorem: '左视图从左向右看（x 大者在前可见）+ 重合画粗实线',
      explanation:
        "左视图从左(+X)向右看：完整未切开的左半棱柱遮挡了右侧斜切口！因此 2''-3'' 与 4''-3'' 位于棱柱后方，必须画【细虚线】；1''-2''、5''-4'' 及 1''-5'' 与可见外轮廓重合，按“重合画粗实线”原则保持粗实线！",
      primitives: [
        { kind: 'segment', p1: p2w, p2: p3w, role: 'answer-hidden' } as VectorPrimitive,
        { kind: 'segment', p1: p4w, p2: p3w, role: 'answer-hidden' } as VectorPrimitive,
        { kind: 'segment', p1: p1w, p2: p2w, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'segment', p1: p5w, p2: p4w, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'segment', p1: p1w, p2: p5w, role: 'answer-visible' } as VectorPrimitive,
      ],
    },
  ];

  return {
    id: 'q2-a',
    title: 'Q2-A · 正垂面斜切正六棱柱（三视图补画）',
    subtitle: '由主视图积聚性截口求俯、左视图截交线，区分左视图不可见虚线',
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    origin,
    basePrimitives,
    steps,
    verificationMeta: { solution: sol },
  };
}

// ============================================================================
// Scene Q2-B: Front-Projecting Plane Obliquely Cutting a Vertical Cylinder (Ellipse)
// ============================================================================

export function buildSceneQ2B(): VectorScene {
  const origin: Point2D = { x: 640, y: 430 };
  const cx = 270;
  const cy = 185;
  const radius = 104;
  const height = 285;
  const cutSlope = 0.85; // z(cx+R) = 175 + 88.4 = 263.4 < 285; z(cx-R) = 175 - 88.4 = 86.6 > 0
  const cutZc = 175;

  const sol = solveCylinderObliqueSection(cx, cy, radius, height, cutSlope, cutZc);

  const vLeftBot = projectV({ x: cx + radius, y: cy, z: 0 }, origin);
  const vRightBot = projectV({ x: cx - radius, y: cy, z: 0 }, origin);
  const p1v = projectV(sol.P1, origin);
  const p2v = projectV(sol.P2, origin);
  const p3v = projectV(sol.P3, origin);
  const p5v = projectV(sol.P5, origin);
  const p7v = projectV(sol.P7, origin);

  const hCenter = projectH({ x: cx, y: cy, z: 0 }, origin);
  const p1h = projectH(sol.P1, origin), p2h = projectH(sol.P2, origin);
  const p3h = projectH(sol.P3, origin), p4h = projectH(sol.P4, origin);
  const p5h = projectH(sol.P5, origin), p6h = projectH(sol.P6, origin);
  const p7h = projectH(sol.P7, origin), p8h = projectH(sol.P8, origin);

  const p1w = projectW(sol.P1, origin), p2w = projectW(sol.P2, origin);
  const p3w = projectW(sol.P3, origin), p4w = projectW(sol.P4, origin);
  const p5w = projectW(sol.P5, origin), p6w = projectW(sol.P6, origin);
  const p7w = projectW(sol.P7, origin), p8w = projectW(sol.P8, origin);

  const wBackBot = projectW({ x: cx, y: cy - radius, z: 0 }, origin);
  const wFrontBot = projectW({ x: cx, y: cy + radius, z: 0 }, origin);

  const visArcW = sol.visibleArc3D.map((p) => projectW(p, origin));
  const hidArcW = sol.hiddenArc3D.map((p) => projectW(p, origin));

  const basePrimitives: VectorPrimitive[] = [
    ...makeThreeViewAxes(origin),
    // Centerlines
    { kind: 'segment', p1: projectV({ x: cx, y: cy, z: -16 }, origin), p2: projectV({ x: cx, y: cy, z: height + 10 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectH({ x: cx + radius + 22, y: cy, z: 0 }, origin), p2: projectH({ x: cx - radius - 22, y: cy, z: 0 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectH({ x: cx, y: cy - radius - 18, z: 0 }, origin), p2: projectH({ x: cx, y: cy + radius + 18, z: 0 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectW({ x: cx, y: cy, z: -16 }, origin), p2: projectW({ x: cx, y: cy, z: height + 10 }, origin), role: 'centerline' },
    // V-view: Cut vertical cylinder (given!)
    { kind: 'polyline', points: [vLeftBot, p1v, p2v, vRightBot], closed: true, role: 'visible' },
    // H-view: Cylinder circle (given — ellipse accumulates onto the full circle!)
    { kind: 'circle', center: hCenter, radius, role: 'visible' },
    // W-view: Base line & lower front/back silhouette lines up to turning points 3'', 4''
    { kind: 'segment', p1: wBackBot, p2: wFrontBot, role: 'visible' },
    { kind: 'segment', p1: wBackBot, p2: p4w, role: 'visible' },
    { kind: 'segment', p1: wFrontBot, p2: p3w, role: 'visible' },
  ];

  const steps = [
    {
      id: 'q2b-s1',
      title: '定性判断并标出 4 个特殊点（极限点 + 转向轮廓点）',
      theorem: '斜切圆柱出椭圆 · 先求特殊点',
      explanation:
        "正垂面斜切全圆柱面，截交线空间为椭圆：H 面因圆柱面积聚为整圆；W 面投影仍为椭圆。先标 4 个特殊点：最高/最左点 1'、最低/最右点 2'、最前/最后点 3'(4')（同时是左视图左右转向轮廓分界点！）。",
      primitives: [
        { kind: 'segment', p1: p1v, p2: p2v, role: 'aux-plane' } as VectorPrimitive,
        { kind: 'point', p: p1v, label: "1'", labelOffset: { x: -18, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p2v, label: "2'", labelOffset: { x: 10, y: 2 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p3v, label: "3'(4')", labelOffset: { x: 10, y: -12 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p1h, label: '1', labelOffset: { x: -18, y: 5 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p2h, label: '2', labelOffset: { x: 10, y: 5 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p3h, label: '3', labelOffset: { x: 8, y: 16 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p4h, label: '4', labelOffset: { x: 8, y: -10 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
      ],
    },
    {
      id: 'q2b-s2',
      title: '求 4 个特殊点的左视图投影 1\'\'、2\'\'、3\'\'、4\'\'',
      theorem: '高平齐（V → W）+ 45°折线宽相等（H → W）',
      explanation:
        "引高平齐线与 45° 宽相等折线：1'' 落在中心线最高处，2'' 落在中心线最低处，3''(前)、4''(后) 精确落在左视图前后转向轮廓线上。",
      primitives: [
        { kind: 'segment', p1: p1v, p2: p1w, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'segment', p1: p2v, p2: p2w, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'segment', p1: p3v, p2: p3w, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'polyline', points: [p3h, miterPointForY(sol.P3.y, origin), p3w], role: 'construction', color: '#94A3B8' } as VectorPrimitive,
        { kind: 'polyline', points: [p4h, miterPointForY(sol.P4.y, origin), p4w], role: 'construction', color: '#94A3B8' } as VectorPrimitive,
        { kind: 'point', p: p1w, label: "1''", labelOffset: { x: 8, y: -10 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p2w, label: "2''", labelOffset: { x: 8, y: 16 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p3w, label: "3''", labelOffset: { x: 10, y: 4 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p4w, label: "4''", labelOffset: { x: -24, y: 4 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q2b-s3',
      title: '补求对称一般点 5、6（前半可见）与 7、8（后半隐藏）',
      theorem: '对称取点法（θ = ±45°, ±135°）',
      explanation:
        "在斜截面上左右对称各取一对一般点 5'(6') 与 7'(8')：先下引到俯视图圆周定 y 值（5、6、7、8），再经 45° 折线与高平齐线交出左视图 5''、6''、7''、8''，确保椭圆弧曲率准确。",
      primitives: [
        { kind: 'point', p: p5v, label: "5'(6')", labelOffset: { x: 8, y: -12 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p7v, label: "7'(8')", labelOffset: { x: 10, y: -8 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'segment', p1: p5v, p2: p5h, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p7v, p2: p7h, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p5v, p2: p5w, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p7v, p2: p7w, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'polyline', points: [p5h, miterPointForY(sol.P5.y, origin), p5w], role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'polyline', points: [p6h, miterPointForY(sol.P6.y, origin), p6w], role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'point', p: p5h, label: '5', labelOffset: { x: -16, y: 12 }, color: '#0284C7', radius: 3.5 } as VectorPrimitive,
        { kind: 'point', p: p6h, label: '6', labelOffset: { x: -16, y: -8 }, color: '#0284C7', radius: 3.5 } as VectorPrimitive,
        { kind: 'point', p: p7h, label: '7', labelOffset: { x: 8, y: 12 }, color: '#0284C7', radius: 3.5 } as VectorPrimitive,
        { kind: 'point', p: p8h, label: '8', labelOffset: { x: 8, y: -8 }, color: '#0284C7', radius: 3.5 } as VectorPrimitive,
        { kind: 'point', p: p5w, label: "5''", labelOffset: { x: 8, y: -8 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p6w, label: "6''", labelOffset: { x: -24, y: -8 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p7w, label: "7''", labelOffset: { x: 8, y: 12 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p8w, label: "8''", labelOffset: { x: -24, y: 12 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
    {
      id: 'q2b-s4',
      title: '判别虚实并光滑连出左视图椭圆（上半粗实、下半细虚）',
      theorem: '转向轮廓点 3\'\'、4\'\' 为虚实分界点',
      explanation:
        "左视图从左(+X)向右看：椭圆左半弧 4''-6''-1''-5''-3'' 位于圆柱左侧可见表面（x ≥ cx），光滑连接画【粗实线】；右半弧 4''-8''-2''-7''-3'' 位于圆柱右侧被左半柱体遮挡（x < cx），光滑连接画【细虚线】！",
      primitives: [
        { kind: 'polyline', points: visArcW, role: 'answer-visible' } as VectorPrimitive,
        { kind: 'polyline', points: hidArcW, role: 'answer-hidden' } as VectorPrimitive,
      ],
    },
  ];

  return {
    id: 'q2-b',
    title: 'Q2-B · 正垂面斜切竖直圆柱（椭圆截交线）',
    subtitle: '求极限点、转向轮廓点与对称一般点，光滑连线并区分可见/不可见半弧',
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    origin,
    basePrimitives,
    steps,
    verificationMeta: { solution: sol },
  };
}

// ============================================================================
// Scene Q3-A: Orthogonal Intersecting Cylinders (Supports 3 Exam Variants)
// ============================================================================

export function buildSceneQ3A(variant: Q3Variant = 'solid-solid'): VectorScene {
  const origin: Point2D = { x: 640, y: 430 };
  const cx = 275;
  const cy = 185;
  const R = 98;
  const r = 58;
  const H = 265;
  const z0 = 134;
  const Lx = 158;
  const blockHalf = 134; // Outer solid block half-width for hole-hole variant

  const sol = solveOrthogonalCylinderIntersection(cx, cy, R, r, H, z0, Lx);

  const p1v = projectV(sol.P1, origin), p2v = projectV(sol.P2, origin), p3v = projectV(sol.P3, origin);
  const p5v = projectV(sol.P5, origin), p6v = projectV(sol.P6, origin);
  const p1h = projectH(sol.P1, origin), p3h = projectH(sol.P3, origin), p4h = projectH(sol.P4, origin), p5h = projectH(sol.P5, origin);
  const p1w = projectW(sol.P1, origin), p2w = projectW(sol.P2, origin), p3w = projectW(sol.P3, origin), p4w = projectW(sol.P4, origin);
  const p5w = projectW(sol.P5, origin), p6w = projectW(sol.P6, origin);

  const leftCurveV = sol.leftFrontCurve3D.map((p) => projectV(p, origin));
  const rightCurveV = sol.rightFrontCurve3D.map((p) => projectV(p, origin));

  const hCenter = projectH({ x: cx, y: cy, z: 0 }, origin);
  const wHoleCenter = projectW({ x: cx, y: cy, z: z0 }, origin);

  const basePrimitives: VectorPrimitive[] = [
    ...makeThreeViewAxes(origin),
    // Centerlines across V, H, W
    { kind: 'segment', p1: projectV({ x: cx, y: cy, z: -16 }, origin), p2: projectV({ x: cx, y: cy, z: H + 18 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectV({ x: cx + Lx + 18, y: cy, z: z0 }, origin), p2: projectV({ x: cx - Lx - 18, y: cy, z: z0 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectH({ x: cx + Lx + 18, y: cy, z: 0 }, origin), p2: projectH({ x: cx - Lx - 18, y: cy, z: 0 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectH({ x: cx, y: cy - blockHalf - 16, z: 0 }, origin), p2: projectH({ x: cx, y: cy + blockHalf + 16, z: 0 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectW({ x: cx, y: cy, z: -16 }, origin), p2: projectW({ x: cx, y: cy, z: H + 18 }, origin), role: 'centerline' },
    { kind: 'segment', p1: projectW({ x: cx, y: cy - blockHalf - 16, z: z0 }, origin), p2: projectW({ x: cx, y: cy + blockHalf + 16, z: z0 }, origin), role: 'centerline' },
  ];

  // Add variant-specific base contours (shared exact coordinates!)
  if (variant === 'solid-solid') {
    // V-view vertical cylinder + protruding horizontal cylinder outer ends
    basePrimitives.push(
      // The horizontal solid interrupts both silhouette generators. End each
      // visible portion precisely where the projected intersection begins.
      ...[1, -1].map((sign): VectorPrimitive => {
        const z = sign === 1 ? H : 0;
        const rim = z0 + sign * r;
        const at = (x: number, level: number) => projectV({ x, y: cy, z: level }, origin);
        return {
          kind: 'polyline', role: 'visible',
          points: [at(cx + R, rim), at(cx + R, z), at(cx - R, z), at(cx - R, rim)],
        };
      }),
      // Left protruding horizontal cylinder
      { kind: 'polyline', points: [projectV({ x: cx + R, y: cy, z: z0 + r }, origin), projectV({ x: cx + Lx, y: cy, z: z0 + r }, origin), projectV({ x: cx + Lx, y: cy, z: z0 - r }, origin), projectV({ x: cx + R, y: cy, z: z0 - r }, origin)], role: 'visible' },
      // Right protruding horizontal cylinder
      { kind: 'polyline', points: [projectV({ x: cx - R, y: cy, z: z0 + r }, origin), projectV({ x: cx - Lx, y: cy, z: z0 + r }, origin), projectV({ x: cx - Lx, y: cy, z: z0 - r }, origin), projectV({ x: cx - R, y: cy, z: z0 - r }, origin)], role: 'visible' },
      // H-view vertical cylinder circle + horizontal cylinder protruding walls
      { kind: 'circle', center: hCenter, radius: R, role: 'visible' },
      { kind: 'polyline', points: [projectH(sol.P3, origin), projectH({ x: cx + Lx, y: cy + r, z: 0 }, origin), projectH({ x: cx + Lx, y: cy - r, z: 0 }, origin), projectH(sol.P4, origin)], role: 'visible' },
      { kind: 'polyline', points: [projectH({ x: cx - (sol.P3.x - cx), y: cy + r, z: 0 }, origin), projectH({ x: cx - Lx, y: cy + r, z: 0 }, origin), projectH({ x: cx - Lx, y: cy - r, z: 0 }, origin), projectH({ x: cx - (sol.P4.x - cx), y: cy - r, z: 0 }, origin)], role: 'visible' },
      // W-view vertical cylinder silhouette + horizontal cylinder circle
      { kind: 'polyline', points: [projectW({ x: cx, y: cy - R, z: 0 }, origin), projectW({ x: cx, y: cy - R, z: H }, origin), projectW({ x: cx, y: cy + R, z: H }, origin), projectW({ x: cx, y: cy + R, z: 0 }, origin)], closed: true, role: 'visible' },
      { kind: 'circle', center: wHoleCenter, radius: r, role: 'visible' }
    );
  } else if (variant === 'hole-solid') {
    // Vertical solid cylinder (R) drilled by horizontal through-hole (r)
    basePrimitives.push(
      // V-view outer vertical cylinder (student must break outer contour at hole opening!)
      { kind: 'polyline', points: [projectV({ x: cx + R, y: cy, z: 0 }, origin), projectV({ x: cx + R, y: cy, z: H }, origin), projectV({ x: cx - R, y: cy, z: H }, origin), projectV({ x: cx - R, y: cy, z: 0 }, origin)], closed: true, role: 'visible' },
      // H-view outer cylinder circle + internal horizontal hole walls (dashed!)
      { kind: 'circle', center: hCenter, radius: R, role: 'visible' },
      { kind: 'segment', p1: projectH(sol.P3, origin), p2: projectH({ x: cx - (sol.P3.x - cx), y: cy + r, z: 0 }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectH(sol.P4, origin), p2: projectH({ x: cx - (sol.P4.x - cx), y: cy - r, z: 0 }, origin), role: 'hidden' },
      // W-view outer vertical cylinder + visible circular hole opening
      { kind: 'polyline', points: [projectW({ x: cx, y: cy - R, z: 0 }, origin), projectW({ x: cx, y: cy - R, z: H }, origin), projectW({ x: cx, y: cy + R, z: H }, origin), projectW({ x: cx, y: cy + R, z: 0 }, origin)], closed: true, role: 'visible' },
      { kind: 'circle', center: wHoleCenter, radius: r, role: 'visible' }
    );
  } else {
    // 'hole-hole': Square solid block housing with vertical bore (R) + horizontal bore (r)
    basePrimitives.push(
      // V-view outer block + vertical bore dashed lines + horizontal bore entry dashed lines
      { kind: 'polyline', points: [projectV({ x: cx + blockHalf, y: cy, z: 0 }, origin), projectV({ x: cx + blockHalf, y: cy, z: H }, origin), projectV({ x: cx - blockHalf, y: cy, z: H }, origin), projectV({ x: cx - blockHalf, y: cy, z: 0 }, origin)], closed: true, role: 'visible' },
      { kind: 'segment', p1: projectV({ x: cx + R, y: cy, z: 0 }, origin), p2: projectV({ x: cx + R, y: cy, z: z0 - r }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx + R, y: cy, z: z0 + r }, origin), p2: projectV({ x: cx + R, y: cy, z: H }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx - R, y: cy, z: 0 }, origin), p2: projectV({ x: cx - R, y: cy, z: z0 - r }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx - R, y: cy, z: z0 + r }, origin), p2: projectV({ x: cx - R, y: cy, z: H }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx + blockHalf, y: cy, z: z0 + r }, origin), p2: projectV({ x: cx + R, y: cy, z: z0 + r }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx + blockHalf, y: cy, z: z0 - r }, origin), p2: projectV({ x: cx + R, y: cy, z: z0 - r }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx - blockHalf, y: cy, z: z0 + r }, origin), p2: projectV({ x: cx - R, y: cy, z: z0 + r }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectV({ x: cx - blockHalf, y: cy, z: z0 - r }, origin), p2: projectV({ x: cx - R, y: cy, z: z0 - r }, origin), role: 'hidden' },
      // H-view outer square + vertical bore (visible circle from top!) + horizontal bore walls (dashed!)
      { kind: 'polyline', points: [projectH({ x: cx + blockHalf, y: cy - blockHalf, z: 0 }, origin), projectH({ x: cx + blockHalf, y: cy + blockHalf, z: 0 }, origin), projectH({ x: cx - blockHalf, y: cy + blockHalf, z: 0 }, origin), projectH({ x: cx - blockHalf, y: cy - blockHalf, z: 0 }, origin)], closed: true, role: 'visible' },
      { kind: 'circle', center: hCenter, radius: R, role: 'visible' },
      { kind: 'segment', p1: projectH({ x: cx + blockHalf, y: cy + r, z: 0 }, origin), p2: projectH(sol.P3, origin), role: 'hidden' },
      { kind: 'segment', p1: projectH({ x: cx + blockHalf, y: cy - r, z: 0 }, origin), p2: projectH(sol.P4, origin), role: 'hidden' },
      { kind: 'segment', p1: projectH({ x: cx - blockHalf, y: cy + r, z: 0 }, origin), p2: projectH({ x: cx - (sol.P3.x - cx), y: cy + r, z: 0 }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectH({ x: cx - blockHalf, y: cy - r, z: 0 }, origin), p2: projectH({ x: cx - (sol.P4.x - cx), y: cy - r, z: 0 }, origin), role: 'hidden' },
      // W-view outer square + visible horizontal bore circle + hidden vertical bore walls
      { kind: 'polyline', points: [projectW({ x: cx, y: cy - blockHalf, z: 0 }, origin), projectW({ x: cx, y: cy - blockHalf, z: H }, origin), projectW({ x: cx, y: cy + blockHalf, z: H }, origin), projectW({ x: cx, y: cy + blockHalf, z: 0 }, origin)], closed: true, role: 'visible' },
      { kind: 'circle', center: wHoleCenter, radius: r, role: 'visible' },
      { kind: 'segment', p1: projectW({ x: cx, y: cy - R, z: 0 }, origin), p2: projectW({ x: cx, y: cy - R, z: H }, origin), role: 'hidden' },
      { kind: 'segment', p1: projectW({ x: cx, y: cy + R, z: 0 }, origin), p2: projectW({ x: cx, y: cy + R, z: H }, origin), role: 'hidden' }
    );
  }

  const finalCurveRole = variant === 'hole-hole' ? 'answer-hidden' : 'answer-visible';

  const variantTitleSuffix =
    variant === 'solid-solid'
      ? '【两实心圆柱】'
      : variant === 'hole-solid'
      ? '【圆柱通孔穿实心柱】'
      : '【方体内两圆柱孔正交】';

  const step4Explanation =
    variant === 'solid-solid'
      ? '两实心柱相交：前表面同时可见，光滑连接 1\'-5\'-3\'-6\'-2\' 画【粗实线】并左右对称画出右支；曲线明显朝大圆柱轴线弯曲（后半支与前半支重合被遮挡）。'
      : variant === 'hole-solid'
      ? '通孔穿实心柱（高频易错！）：① 孔口在实心柱外表面，前表面相贯线仍画【粗实线】；② 大圆柱左右最外转向轮廓线在孔口段 (1\'-2\') 已被钻通，必须擦除断开！③ 内部上下两孔壁水平转向线画【细虚线】连接左右孔口！'
      : '两内部圆柱孔相交：两圆柱面均为实体内部的不可见孔壁，不满足“双可见”原则，因此主视图左右两条相贯线全部画【细虚线】，弯曲方向仍朝向大孔轴线！';

  const step4Primitives: VectorPrimitive[] = [];
  if (variant === 'hole-solid') {
    // Erase the drilled-away outer vertical contour segments at x = cx ± R between z0-r and z0+r!
    step4Primitives.push(
      { kind: 'segment', p1: p1v, p2: p2v, role: 'erase-gap', width: 5.5 },
      {
        kind: 'segment',
        p1: projectV({ x: cx - R, y: cy, z: z0 + r }, origin),
        p2: projectV({ x: cx - R, y: cy, z: z0 - r }, origin),
        role: 'erase-gap',
        width: 5.5,
      },
      // Internal top & bottom horizontal hole walls (dashed!)
      {
        kind: 'segment',
        p1: p1v,
        p2: projectV({ x: cx - R, y: cy, z: z0 + r }, origin),
        role: 'answer-hidden',
      },
      {
        kind: 'segment',
        p1: p2v,
        p2: projectV({ x: cx - R, y: cy, z: z0 - r }, origin),
        role: 'answer-hidden',
      }
    );
  }
  step4Primitives.push(
    { kind: 'polyline', points: leftCurveV, role: finalCurveRole },
    { kind: 'polyline', points: rightCurveV, role: finalCurveRole }
  );

  const steps = [
    {
      id: 'q3a-s1',
      title: '利用双积聚性定位相贯线在 H、W 面的已知投影',
      theorem: '正交两圆柱双积聚性',
      explanation:
        '竖直大圆柱在 H 面蓄积成圆（半径 R），水平小圆柱在 W 面蓄积成圆（半径 r）。因此相贯线的 H 投影必落在大圆弧上，W 投影必落在小圆上，只需按三等关系反求主视图 (V)！',
      primitives: [
        { kind: 'circle', center: wHoleCenter, radius: r, role: 'aux-plane' } as VectorPrimitive,
        { kind: 'point', p: p1w, label: "1''", labelOffset: { x: 8, y: -10 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p2w, label: "2''", labelOffset: { x: 8, y: 14 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p3w, label: "3''", labelOffset: { x: 10, y: 4 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p4w, label: "4''", labelOffset: { x: -24, y: 4 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
      ],
    },
    {
      id: 'q3a-s2',
      title: '求 4 个特殊点（最高/最低点 1、2 与最前/最后点 3、4）',
      theorem: '特殊点法（极限点 + 转向轮廓点）',
      explanation:
        "最高点 1、最低点 2 位于水平柱最上/最下素线与大圆柱最外转向轮廓的交点（x = cx+R）；最前/最后点 3(4) 由 H 面小柱前后轮廓与大圆交点 3、4 竖直上引，与水平轴线交得 3'(4')（最向内凹入处，x = cx+√(R²-r²)）。",
      primitives: [
        // 1, 2 alignment from W -> V
        { kind: 'segment', p1: p1w, p2: p1v, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'segment', p1: p2w, p2: p2v, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        // 3, 4 alignment from H -> V and H -> 45° -> W
        { kind: 'segment', p1: p3h, p2: p3v, role: 'construction', color: '#DC2626' } as VectorPrimitive,
        { kind: 'polyline', points: [p3h, miterPointForY(sol.P3.y, origin), p3w], role: 'construction', color: '#94A3B8' } as VectorPrimitive,
        { kind: 'point', p: p1h, label: '1(2)', labelOffset: { x: -34, y: 5 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p3h, label: '3', labelOffset: { x: -16, y: 14 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p4h, label: '4', labelOffset: { x: -16, y: -8 }, color: '#DC2626', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p1v, label: "1'", labelOffset: { x: -18, y: -8 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p2v, label: "2'", labelOffset: { x: -18, y: 14 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p3v, label: "3'(4')", labelOffset: { x: 8, y: -10 }, color: '#DC2626', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q3a-s3',
      title: '利用宽相等补求对称一般点 5\'、6\'',
      theorem: '45° 折线反求一般点（θ = ±45°）',
      explanation:
        "在左视图小圆上取一般点 5''、6'' → 竖直下引至 45° 折线水平左引交大圆得 5(6) → 由 5(6) 竖直上引与 5''、6'' 水平高平齐线相交，精确锁定 V 面一般点 5'、6'！",
      primitives: [
        { kind: 'point', p: p5w, label: "5''", labelOffset: { x: 8, y: -6 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p6w, label: "6''", labelOffset: { x: 8, y: 12 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'polyline', points: [p5w, miterPointForY(sol.P5.y, origin), p5h, p5v], role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p5w, p2: p5v, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'segment', p1: p6w, p2: p6v, role: 'construction', color: '#0284C7' } as VectorPrimitive,
        { kind: 'point', p: p5h, label: '5(6)', labelOffset: { x: -34, y: 14 }, color: '#0284C7', radius: 4 } as VectorPrimitive,
        { kind: 'point', p: p5v, label: "5'", labelOffset: { x: -16, y: -6 }, color: '#0284C7', radius: 4.5 } as VectorPrimitive,
        { kind: 'point', p: p6v, label: "6'", labelOffset: { x: -16, y: 14 }, color: '#0284C7', radius: 4.5 } as VectorPrimitive,
      ],
    },
    {
      id: 'q3a-s4',
      title: `光滑连线并核查虚实与轮廓断开 ${variantTitleSuffix}`,
      theorem: '双可见原则 + 向大圆柱轴线弯曲',
      explanation: step4Explanation,
      primitives: step4Primitives,
    },
  ];

  return {
    id: 'q3-a',
    title: `Q3-A · 轴线正交两圆柱相贯 ${variantTitleSuffix}`,
    subtitle: '支持一键切换对比“两实心柱 / 孔穿实心柱 / 两圆柱孔”三种必考虚实差异',
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    origin,
    basePrimitives,
    steps,
    verificationMeta: { solution: sol, variant },
  };
}

export function getVectorScene(id: VectorSceneId, q3Variant: Q3Variant = 'solid-solid'): VectorScene {
  switch (id) {
    case 'q1-a':
      return buildSceneQ1A();
    case 'q1-b':
      return buildSceneQ1B();
    case 'q2-a':
      return buildSceneQ2A();
    case 'q2-b':
      return buildSceneQ2B();
    case 'q3-a':
      return buildSceneQ3A(q3Variant);
  }
}

/**
 * Built-in console self-check routine verifying every Mode A vector scene satisfies
 * orthographic laws (长对正, 高平齐, 宽相等) and exact 3D geometric equations.
 */
export function runGeometrySelfCheck(): { ok: boolean; report: string[] } {
  const report: string[] = [];
  let ok = true;
  const check = (name: string, cond: boolean, detail: string) => {
    report.push(`${cond ? '[PASS]' : '[FAIL]'} ${name}: ${detail}`);
    if (!cond) ok = false;
  };

  // Q1-A
  const s1a = buildSceneQ1A();
  const sol1a = s1a.verificationMeta.solution as ReturnType<typeof solveLineTriangleIntersection>;
  const errK = Math.hypot(
    sol1a.K.x - sol1a.K_direct3D.x,
    sol1a.K.y - sol1a.K_direct3D.y,
    sol1a.K.z - sol1a.K_direct3D.z
  );
  const kV = projectV(sol1a.K, s1a.origin);
  const kH = projectH(sol1a.K, s1a.origin);
  check('Q1-A K 交点方程', errK < 1e-6, `辅助面法与3D直接求交误差 = ${errK.toExponential(2)}`);
  check('Q1-A 长对正', Math.abs(kV.x - kH.x) < 1e-9, `|x(k') - x(k)| = ${Math.abs(kV.x - kH.x)}`);

  // Q1-B
  const s1b = buildSceneQ1B();
  const sol1b = s1b.verificationMeta.solution as ReturnType<typeof solveTriangleVerticalPlaneIntersection>;
  const mV = projectV(sol1b.M, s1b.origin);
  const mH = projectH(sol1b.M, s1b.origin);
  check('Q1-B 长对正 (M)', Math.abs(mV.x - mH.x) < 1e-9, `|x(m') - x(m)| = ${Math.abs(mV.x - mH.x)}`);

  // Q2-A
  const s2a = buildSceneQ2A();
  const sol2a = s2a.verificationMeta.solution as ReturnType<typeof solveHexPrismObliqueSection>;
  const p2 = sol2a.sectionPoints[1];
  const p2v = projectV(p2, s2a.origin), p2h = projectH(p2, s2a.origin), p2w = projectW(p2, s2a.origin);
  check(
    'Q2-A 三等关系 (点2)',
    Math.abs(p2v.x - p2h.x) < 1e-9 &&
      Math.abs(p2v.y - p2w.y) < 1e-9 &&
      Math.abs((p2h.y - s2a.origin.y) - (p2w.x - s2a.origin.x)) < 1e-9,
    '长对正/高平齐/宽相等误差 < 1e-9'
  );

  // Q2-B
  const s2b = buildSceneQ2B();
  const sol2b = s2b.verificationMeta.solution as ReturnType<typeof solveCylinderObliqueSection>;
  const maxCylErr = Math.max(
    ...[sol2b.P1, sol2b.P2, sol2b.P3, sol2b.P4, sol2b.P5, sol2b.P6, sol2b.P7, sol2b.P8].map((p) =>
      Math.abs(Math.hypot(p.x - sol2b.cx, p.y - sol2b.cy) - sol2b.radius)
    )
  );
  check('Q2-B 圆柱面方程', maxCylErr < 1e-9, `8点最大半径误差 = ${maxCylErr.toExponential(2)}`);

  // Q3-A
  const s3a = buildSceneQ3A('solid-solid');
  const sol3a = s3a.verificationMeta.solution as ReturnType<typeof solveOrthogonalCylinderIntersection>;
  const maxInterErr = Math.max(
    ...sol3a.leftFrontCurve3D.map((p) =>
      Math.max(
        Math.abs(Math.hypot(p.x - sol3a.cx, p.y - sol3a.cy) - sol3a.R),
        Math.abs(Math.hypot(p.y - sol3a.cy, p.z - sol3a.z0) - sol3a.r)
      )
    )
  );
  check('Q3-A 双圆柱面相贯方程', maxInterErr < 1e-9, `65采样点最大双曲面误差 = ${maxInterErr.toExponential(2)}`);

  return { ok, report };
}
