import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CompassState,
  GridStyle,
  ImageAlignment,
  LayerConfig,
  LinePresetId,
  MaskRect,
  PaperStyle,
  Point2D,
  ProblemRecord,
  RulerState,
  StrokeEntity,
  ToolMode,
  VectorScene,
} from '../types';
import { drawAnswer, fitScale } from '../utils/pageGeometry';
import { dist2, pointInPolygon2D } from '../geometry/math';
import {
  drawDraftingCompass,
  hitTestCompassForHand,
  hitTestCompassForPen,
  MAX_COMPASS_RADIUS,
  MIN_COMPASS_RADIUS,
} from '../utils/compassGeometry';
import {
  constrainRulerSlideAlongRail,
  drawDraftingRuler,
  findNearestRulerEdge,
  getRulerWorldGeometry,
  hitTestRulerForHand,
  RulerEdge,
  snapRulerAngle,
  WORLD_UNITS_PER_MM,
} from '../utils/rulerGeometry';
import {
  collectSnapTargets,
  findNearestSnapTarget,
  snapPointAlongRulerEdge,
  snapRulerToNearbyPoint,
  SnapTarget,
} from '../utils/snapGeometry';
import {
  drawDraftingPaper,
  drawUserStroke,
  drawVectorPrimitive,
  getPaperBackgroundColor,
  getPresetStyle,
} from '../utils/vectorRenderer';

export interface DraftingCanvasHandle {
  fitToScreen: () => void;
  zoomBy: (factor: number) => void;
  setZoom: (zoom: number) => void;
  getViewportCenterWorld: () => Point2D;
}

interface DraftingCanvasProps {
  problem: ProblemRecord;
  vectorScene: VectorScene | null;
  activeStepIndex: number;
  stepProgress: number;
  baseImage: HTMLImageElement | null;
  answerImage: HTMLImageElement | null;
  strokes: StrokeEntity[];
  masks: MaskRect[];
  layerConfig: LayerConfig;
  holdCompareActive: boolean;
  toolMode: ToolMode;
  linePreset: LinePresetId;
  baseLineWidth: number;
  waveColor: string;
  eraserPixelRadius: number;
  examSimMode: boolean;
  pencilOnly: boolean;
  angleSnap: boolean;
  ruler: RulerState;
  rulerAngleSnap: boolean;
  pointSnap: boolean;
  compass: CompassState;
  showCrosshair: boolean;
  paperStyle: PaperStyle;
  gridStyle: GridStyle;
  alignmentMode: boolean;
  onCommitStroke: (stroke: StrokeEntity) => void;
  onUpdateStroke: (stroke: StrokeEntity) => void;
  onRemoveStrokes: (ids: string[]) => void;
  onChangeMasks: (masks: MaskRect[]) => void;
  onChangeAlignment: (align: ImageAlignment) => void;
  onChangeRuler: (ruler: RulerState) => void;
  onChangeCompass: (compass: CompassState) => void;
  onZoomChange?: (zoom: number) => void;
}

interface Camera {
  panX: number;
  panY: number;
  zoom: number;
}

const SNAP_ANGLES_DEG = [
  0, 30, 45, 60, 90, 120, 135, 150, 180, -150, -135, -120, -90, -60, -45, -30,
];
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4.0;

function snapLineEndpoint(
  start: Point2D,
  end: Point2D,
  enabled: boolean
): { point: Point2D; snappedDeg: number | null; angleDeg: number } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return { point: end, snappedDeg: null, angleDeg: 0 };

  const rawDeg = (Math.atan2(-dy, dx) * 180) / Math.PI;
  if (!enabled) {
    return { point: end, snappedDeg: null, angleDeg: Math.round(rawDeg) };
  }

  let bestDeg: number | null = null;
  let bestDiff = 6.5;
  for (const target of SNAP_ANGLES_DEG) {
    let diff = Math.abs(rawDeg - target);
    if (diff > 180) diff = 360 - diff;
    if (diff <= bestDiff) {
      bestDiff = diff;
      bestDeg = target;
    }
  }

  if (bestDeg !== null) {
    const rad = (bestDeg * Math.PI) / 180;
    return {
      point: {
        x: start.x + Math.cos(rad) * len,
        y: start.y - Math.sin(rad) * len,
      },
      snappedDeg: bestDeg === -180 ? 180 : bestDeg,
      angleDeg: bestDeg === -180 ? 180 : bestDeg,
    };
  }
  return { point: end, snappedDeg: null, angleDeg: Math.round(rawDeg) };
}

function pointToSegmentDist(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return dist2(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function hitTestStroke(stroke: StrokeEntity, p: Point2D, tol: number): boolean {
  if (stroke.kind === 'eraser-pixel') return false;
  const effectiveTol = tol + stroke.width * 0.5;

  if (stroke.kind === 'point' && stroke.points.length >= 1) {
    return dist2(p, stroke.points[0]) <= Math.max(effectiveTol, tol + 4);
  }

  if (stroke.kind === 'freehand') {
    if (stroke.points.length === 1) return dist2(p, stroke.points[0]) <= effectiveTol;
    for (let i = 0; i < stroke.points.length - 1; i++) {
      if (pointToSegmentDist(p, stroke.points[i], stroke.points[i + 1]) <= effectiveTol) {
        return true;
      }
    }
    return false;
  }

  if (stroke.kind === 'line' && stroke.points.length >= 2) {
    return pointToSegmentDist(p, stroke.points[0], stroke.points[1]) <= effectiveTol;
  }

  if (stroke.kind === 'circle' && stroke.points.length >= 2) {
    const c = stroke.points[0];
    const r = stroke.radius ?? dist2(c, stroke.points[1]);
    return Math.abs(dist2(p, c) - r) <= effectiveTol;
  }

  if (stroke.kind === 'arc' && stroke.points.length >= 2) {
    const c = stroke.points[0];
    const r = stroke.radius ?? dist2(c, stroke.points[1]);
    if (Math.abs(dist2(p, c) - r) > effectiveTol) return false;
    const ang = Math.atan2(p.y - c.y, p.x - c.x);
    const sa = stroke.startAngle ?? 0;
    const ea = stroke.endAngle ?? Math.PI * 2;
    const norm = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const nAng = norm(ang);
    const nSa = norm(sa);
    const nEa = norm(ea);
    if (!stroke.counterclockwise) {
      return nSa <= nEa ? nAng >= nSa - 0.12 && nAng <= nEa + 0.12 : nAng >= nSa - 0.12 || nAng <= nEa + 0.12;
    } else {
      return nEa <= nSa ? nAng >= nEa - 0.12 && nAng <= nSa + 0.12 : nAng >= nEa - 0.12 || nAng <= nSa + 0.12;
    }
  }
  return false;
}

type RulerGesture =
  | {
      mode: 'drag';
      pointerId: number;
      startWorld: Point2D;
      startRuler: RulerState;
    }
  | {
      mode: 'rotate-handle';
      pointerId: number;
      startPointerAngleDeg: number;
      startRulerAngleDeg: number;
    }
  | {
      mode: 'two-finger';
      idA: number;
      idB: number;
      startMidWorld: Point2D;
      startVecAngleDeg: number;
      startRuler: RulerState;
      startOffset: Point2D;
    };

type CompassGesture = {
  part: 'handle' | 'needle' | 'tip';
  pointerId: number;
  startWorld: Point2D;
  startCompass: CompassState;
};

interface CompassSweepTracker {
  startAngleRad: number;
  lastAngleRad: number;
  totalSweepRad: number;
}

export const DraftingCanvas = forwardRef<DraftingCanvasHandle, DraftingCanvasProps>(
  function DraftingCanvas(props, ref) {
    const {
      problem,
      vectorScene,
      activeStepIndex,
      stepProgress,
      baseImage,
      answerImage,
      strokes,
      masks,
      layerConfig,
      holdCompareActive,
      toolMode,
      linePreset,
      baseLineWidth,
      waveColor,
      eraserPixelRadius,
      examSimMode,
      pencilOnly,
      angleSnap,
      ruler,
      rulerAngleSnap,
      pointSnap,
      compass,
      showCrosshair,
      paperStyle,
      gridStyle,
      alignmentMode,
      onCommitStroke,
      onUpdateStroke,
      onRemoveStrokes,
      onChangeMasks,
      onChangeAlignment,
      onChangeRuler,
      onChangeCompass,
      onZoomChange,
    } = props;

    // Gentle tactile rotation detent even in Exam-Sim Mode when pointSnap is ON (prevents 1° glass wobble!),
    // stronger snap in Assist Mode.
    const rulerSnapThresholdDeg = examSimMode
      ? pointSnap
        ? 2.4
        : 0
      : rulerAngleSnap
      ? 3.8
      : pointSnap
      ? 2.4
      : 0;
    const effectiveRulerSnap = rulerSnapThresholdDeg > 0;
    const effectiveLineAngleSnap = angleSnap && !examSimMode;
    const effectiveCrosshair = showCrosshair && !examSimMode;

    const snapTargets = useMemo(
      () => (pointSnap ? collectSnapTargets(strokes, vectorScene, compass) : []),
      [pointSnap, strokes, vectorScene, compass]
    );
    const snapTargetsRef = useRef<SnapTarget[]>(snapTargets);
    snapTargetsRef.current = snapTargets;
    const snapIndicatorRef = useRef<Point2D | null>(null);

    const containerRef = useRef<HTMLDivElement>(null);
    const baseCanvasRef = useRef<HTMLCanvasElement>(null);
    const inkCanvasRef = useRef<HTMLCanvasElement>(null);
    const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

    const [viewport, setViewport] = useState({ width: 1000, height: 700, dpr: 1 });
    const [camera, setCamera] = useState<Camera>({ panX: 40, panY: 20, zoom: 1 });
    const cameraRef = useRef<Camera>(camera);
    cameraRef.current = camera;

    // Live mutable refs for silky 120Hz hand control of ruler & compass while Apple Pencil draws simultaneously
    const rulerRef = useRef<RulerState>(ruler);
    const rulerSnappedDegRef = useRef<number | null>(
      snapRulerAngle(ruler.angleDeg, effectiveRulerSnap, 0.2).snappedDeg
    );
    const compassRef = useRef<CompassState>(compass);

    const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
    const [arcStage, setArcStage] = useState<{ center: Point2D; radius: number; startAngle: number } | null>(null);
    const [palmHint, setPalmHint] = useState<string | null>(null);

    const handPointersRef = useRef<Map<number, { x: number; y: number; type: string }>>(new Map());
    const rulerGestureRef = useRef<RulerGesture | null>(null);
    const compassGestureRef = useRef<CompassGesture | null>(null);
    const pinchRef = useRef<{
      startDist: number;
      startMid: Point2D;
      startCam: Camera;
    } | null>(null);
    const panRef = useRef<{
      pointerId: number;
      startX: number;
      startY: number;
      startCam: Camera;
    } | null>(null);
    const alignDragRef = useRef<{
      pointerId: number;
      startWorld: Point2D;
      startAlign: ImageAlignment;
    } | null>(null);
    const spaceDownRef = useRef(false);

    const activeStrokeRef = useRef<{
      pointerId: number;
      pointerType: string;
      stroke: StrokeEntity;
      snappedDeg: number | null;
      angleDeg: number;
      lockedRulerEdge: RulerEdge | null;
      compassSweep: CompassSweepTracker | null;
      movingPointId: string | null;
      movingPointOrigPos: Point2D | null;
    } | null>(null);
    const erasedIdsSessionRef = useRef<Set<string>>(new Set());

    const maskDragRef = useRef<
      | {
          pointerId: number;
          mode: 'create' | 'move' | 'resize';
          maskId: string;
          startWorld: Point2D;
          origRect: MaskRect;
          currentRect: MaskRect;
        }
      | null
    >(null);

    const hoverWorldRef = useRef<Point2D | null>(null);
    const hoverRulerEdgeIdxRef = useRef<number | null>(null);

    const screenToWorld = useCallback((sx: number, sy: number, cam = cameraRef.current): Point2D => {
      return {
        x: (sx - cam.panX) / cam.zoom,
        y: (sy - cam.panY) / cam.zoom,
      };
    }, []);

    const getViewportCenterWorld = useCallback((): Point2D => {
      const el = containerRef.current;
      const w = el ? el.clientWidth : viewport.width;
      const h = el ? el.clientHeight : viewport.height;
      return screenToWorld(w / 2, h / 2);
    }, [screenToWorld, viewport.width, viewport.height]);
    const fitted = useRef(true);
    const fitZoom = fitScale(viewport.width, viewport.height, problem.worldWidth, problem.worldHeight);
    const clampZoom = useCallback((value: number) =>
      Math.max(MIN_ZOOM * fitZoom, Math.min(MAX_ZOOM * fitZoom, value)), [fitZoom]);

    const fitToScreen = useCallback(() => {
      fitted.current = true;
      setCamera({
        panX: (viewport.width - problem.worldWidth * fitZoom) / 2,
        panY: (viewport.height - problem.worldHeight * fitZoom) / 2,
        zoom: fitZoom,
      });
    }, [viewport.width, viewport.height, problem.worldWidth, problem.worldHeight, fitZoom]);

    useEffect(() => {
      onZoomChange?.(camera.zoom / fitZoom);
    }, [camera.zoom, fitZoom, onZoomChange]);

    const zoomBy = useCallback(
      (factor: number) => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        fitted.current = false;
        setCamera((prev) => {
          const nextZoom = clampZoom(prev.zoom * factor);
          const ratio = nextZoom / prev.zoom;
          const nextCam = {
            zoom: nextZoom,
            panX: cx - (cx - prev.panX) * ratio,
            panY: cy - (cy - prev.panY) * ratio,
          };
          return nextCam;
        });
      },
      [clampZoom]
    );

    const setZoomExact = useCallback(
      (targetZoom: number) => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const cx = rect.width / 2;
        const cy = rect.height / 2;
        fitted.current = false;
        setCamera((prev) => {
          const nextZoom = clampZoom(targetZoom * fitZoom);
          const ratio = nextZoom / prev.zoom;
          const nextCam = {
            zoom: nextZoom,
            panX: cx - (cx - prev.panX) * ratio,
            panY: cy - (cy - prev.panY) * ratio,
          };
          return nextCam;
        });
      },
      [clampZoom, fitZoom]
    );

    useImperativeHandle(
      ref,
      () => ({
        fitToScreen,
        zoomBy,
        setZoom: setZoomExact,
        getViewportCenterWorld,
      }),
      [fitToScreen, zoomBy, setZoomExact, getViewportCenterWorld]
    );

    useEffect(() => {
      rulerRef.current = ruler;
      rulerSnappedDegRef.current = snapRulerAngle(ruler.angleDeg, effectiveRulerSnap, 0.25).snappedDeg;
    }, [ruler, effectiveRulerSnap]);

    useEffect(() => {
      compassRef.current = compass;
    }, [compass]);

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const rect = el.getBoundingClientRect();
        setViewport({
          width: Math.max(1, Math.floor(rect.width)),
          height: Math.max(1, Math.floor(rect.height)),
          dpr: Math.min(window.devicePixelRatio || 1, 3),
        });
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      window.addEventListener('resize', update);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', update);
      };
    }, []);

    useEffect(() => {
      fitted.current = true;
      setArcStage(null);
      setSelectedMaskId(null);
    }, [problem.id]);

    useEffect(() => {
      if (fitted.current) fitToScreen();
    }, [problem.id, fitToScreen]);

    useEffect(() => {
      if (toolMode !== 'arc') setArcStage(null);
      if (toolMode !== 'mask') setSelectedMaskId(null);
    }, [toolMode]);

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
          spaceDownRef.current = true;
        }
        if (e.key === 'Escape') {
          setArcStage(null);
          activeStrokeRef.current = null;
          setSelectedMaskId(null);
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code === 'Space') spaceDownRef.current = false;
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, []);

    // ========================================================================
    // Render Pass 1: Base + Masks + Answer/Step-Animation Canvas
    // ========================================================================
    useEffect(() => {
      const canvas = baseCanvasRef.current;
      if (!canvas) return;
      const { width, height, dpr } = viewport;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(0, 0, width, height);

      ctx.save();
      ctx.setTransform(
        dpr * camera.zoom,
        0,
        0,
        dpr * camera.zoom,
        dpr * camera.panX,
        dpr * camera.panY
      );

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = getPaperBackgroundColor(paperStyle);
      ctx.fillRect(0, 0, problem.worldWidth, problem.worldHeight);
      ctx.restore();

      drawDraftingPaper(ctx, problem.worldWidth, problem.worldHeight, paperStyle, gridStyle);

      const paperBg = getPaperBackgroundColor(paperStyle);
      const effectiveShowAnswer =
        holdCompareActive || (layerConfig.showAnswer && layerConfig.answerOpacity > 0.01);
      const effectiveAnswerOpacity = holdCompareActive ? 0.96 : layerConfig.answerOpacity;

      if (layerConfig.showBase && layerConfig.baseOpacity > 0.01) {
        ctx.save();
        ctx.globalAlpha = layerConfig.baseOpacity;
        if (problem.mode === 'vector' && vectorScene) {
          for (const prim of vectorScene.basePrimitives) {
            drawVectorPrimitive(ctx, prim, paperBg, 1);
          }
        } else if (problem.mode === 'image' && baseImage) {
          ctx.drawImage(baseImage, 0, 0, problem.worldWidth, problem.worldHeight);
        }
        ctx.restore();
      }

      if (layerConfig.showMasks && !holdCompareActive && masks.length > 0) {
        ctx.save();
        ctx.fillStyle = paperBg;
        for (const m of masks) {
          ctx.fillRect(m.x, m.y, m.width, m.height);
        }
        ctx.restore();
      }

      if (effectiveShowAnswer) {
        ctx.save();
        ctx.globalAlpha = effectiveAnswerOpacity;
        if (problem.mode === 'vector' && vectorScene) {
          const fullAnswer = holdCompareActive || activeStepIndex < 0;
          const maxIdx = fullAnswer
            ? vectorScene.steps.length - 1
            : Math.min(activeStepIndex, vectorScene.steps.length - 1);
          for (let i = 0; i <= maxIdx; i++) {
            const step = vectorScene.steps[i];
            const isCurrent = !fullAnswer && i === maxIdx;
            const prog = isCurrent ? stepProgress : 1;
            const totalPrims = step.primitives.length;
            for (let j = 0; j < totalPrims; j++) {
              const prim = step.primitives[j];
              let pPrim = 1;
              if (isCurrent && prog < 0.999) {
                const startSlice = j / Math.max(1, totalPrims);
                const endSlice = (j + 1) / Math.max(1, totalPrims);
                pPrim = Math.max(
                  0,
                  Math.min(1, (prog - startSlice) / Math.max(0.01, endSlice - startSlice))
                );
              }
              drawVectorPrimitive(ctx, prim, paperBg, pPrim);
            }
            if (isCurrent && step.transientPrimitives) {
              for (const tPrim of step.transientPrimitives) {
                drawVectorPrimitive(ctx, tPrim, paperBg, Math.min(1, prog * 1.4));
              }
            }
          }
        } else if (problem.mode === 'image' && answerImage) {
          const align = problem.answerAlignment;
          ctx.save();
          ctx.translate(
            problem.worldWidth / 2 + align.offsetX,
            problem.worldHeight / 2 + align.offsetY
          );
          ctx.rotate((align.rotationDeg * Math.PI) / 180);
          ctx.scale(align.scale, align.scale);
          drawAnswer(
            ctx,
            answerImage,
            problem.worldWidth,
            problem.worldHeight,
            Boolean(problem.originalImageKey || problem.isBuiltin)
          );
          ctx.restore();
        }
        ctx.restore();
      }

      ctx.restore();
    }, [
      viewport,
      camera,
      paperStyle,
      gridStyle,
      problem,
      vectorScene,
      activeStepIndex,
      stepProgress,
      baseImage,
      answerImage,
      masks,
      layerConfig,
      holdCompareActive,
    ]);

    // ========================================================================
    // Render Pass 2: Isolated User Ink Canvas
    // ========================================================================
    const redrawInkCanvas = useCallback(() => {
      const canvas = inkCanvasRef.current;
      if (!canvas) return;
      const { width, height, dpr } = viewport;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      ctx.setTransform(
        dpr * camera.zoom,
        0,
        0,
        dpr * camera.zoom,
        dpr * camera.panX,
        dpr * camera.panY
      );
      ctx.beginPath();
      ctx.rect(0, 0, problem.worldWidth, problem.worldHeight);
      ctx.clip();

      const hiddenMovingId = activeStrokeRef.current?.movingPointId || null;
      for (const stroke of strokes) {
        if (hiddenMovingId && stroke.id === hiddenMovingId) continue;
        drawUserStroke(ctx, stroke);
      }
      if (activeStrokeRef.current && activeStrokeRef.current.stroke.kind === 'eraser-pixel') {
        drawUserStroke(ctx, activeStrokeRef.current.stroke);
      }
    }, [viewport, camera, strokes, problem.worldWidth, problem.worldHeight]);

    useEffect(() => {
      redrawInkCanvas();
    }, [redrawInkCanvas]);

    // ========================================================================
    // Render Pass 3: Overlay Canvas (Crosshairs, Frosted Ruler + Rail, Physical Compass, Live Preview)
    // ========================================================================
    const redrawOverlay = useCallback(() => {
      const canvas = overlayCanvasRef.current;
      if (!canvas) return;
      const { width, height, dpr } = viewport;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(height * dpr);
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const cam = cameraRef.current;

      ctx.save();
      ctx.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * cam.panX, dpr * cam.panY);

      // 1. Digital Laser Crosshairs (ONLY in Assist Mode — disabled in Exam-Sim Mode!)
      const hp = hoverWorldRef.current;
      if (
        effectiveCrosshair &&
        hp &&
        toolMode !== 'pan' &&
        !alignmentMode &&
        hp.x >= 0 &&
        hp.x <= problem.worldWidth &&
        hp.y >= 0 &&
        hp.y <= problem.worldHeight
      ) {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 76, 129, 0.30)';
        ctx.lineWidth = 1 / cam.zoom;
        ctx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
        ctx.beginPath();
        ctx.moveTo(hp.x, 0);
        ctx.lineTo(hp.x, problem.worldHeight);
        ctx.moveTo(0, hp.y);
        ctx.lineTo(problem.worldWidth, hp.y);
        ctx.stroke();
        ctx.restore();
      }

      // 2. Mask outlines & handles
      if (toolMode === 'mask') {
        const displayMasks = maskDragRef.current
          ? [
              ...masks.filter((m) => m.id !== maskDragRef.current!.maskId),
              maskDragRef.current.currentRect,
            ]
          : masks;
        for (const m of displayMasks) {
          const isSel = m.id === selectedMaskId || m.id === maskDragRef.current?.maskId;
          ctx.save();
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.fillRect(m.x, m.y, m.width, m.height);
          ctx.strokeStyle = isSel ? '#0F4C81' : '#64748B';
          ctx.lineWidth = (isSel ? 2 : 1.2) / cam.zoom;
          ctx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
          ctx.strokeRect(m.x, m.y, m.width, m.height);
          const hs = 10 / cam.zoom;
          ctx.setLineDash([]);
          ctx.fillStyle = '#0F4C81';
          ctx.fillRect(m.x + m.width - hs / 2, m.y + m.height - hs / 2, hs, hs);
          ctx.restore();
        }
      }

      // 3. Pending digital Arc stage 1 guide
      if (arcStage && toolMode === 'arc') {
        ctx.save();
        ctx.strokeStyle = 'rgba(15, 76, 129, 0.45)';
        ctx.lineWidth = 1.2 / cam.zoom;
        ctx.setLineDash([5 / cam.zoom, 4 / cam.zoom]);
        ctx.beginPath();
        ctx.arc(arcStage.center.x, arcStage.center.y, arcStage.radius, 0, Math.PI * 2);
        ctx.stroke();
        if (hp) {
          const endAng = Math.atan2(hp.y - arcStage.center.y, hp.x - arcStage.center.x);
          const style = getPresetStyle(linePreset, baseLineWidth, waveColor);
          ctx.setLineDash([]);
          ctx.strokeStyle = style.color;
          ctx.lineWidth = style.width;
          ctx.beginPath();
          ctx.arc(arcStage.center.x, arcStage.center.y, arcStage.radius, arcStage.startAngle, endAng);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Physical Translucent Drafting Ruler + Backing Rail (Real 0..20 cm Ticks!)
      const curRuler = rulerRef.current;
      if (curRuler.visible) {
        const activeEdgeIdx =
          activeStrokeRef.current?.lockedRulerEdge?.index ?? hoverRulerEdgeIdxRef.current;
        drawDraftingRuler(
          ctx,
          curRuler,
          cam.zoom,
          activeEdgeIdx,
          rulerSnappedDegRef.current,
          examSimMode
        );
      }

      // 5. Active drawing stroke preview (with crystal-clear live visibility along ruler & compass!)
      if (activeStrokeRef.current && activeStrokeRef.current.stroke.kind !== 'eraser-pixel') {
        const { stroke, snappedDeg, angleDeg, lockedRulerEdge, compassSweep } = activeStrokeRef.current;

        // 5a. Active Point Placement / Slide-Along-Ruler Micro-Adjust Preview
        if (stroke.kind === 'point' && stroke.points.length >= 1) {
          const p = stroke.points[0];
          const isAdjusting = Boolean(activeStrokeRef.current.movingPointId);
          ctx.save();
          if (lockedRulerEdge) {
            const n = lockedRulerEdge.outwardNormal;
            // Precision sighting needle aiming straight into the ruler mm ticks!
            ctx.strokeStyle = isAdjusting ? '#D97706' : '#DC2626';
            ctx.lineWidth = 1.9 / cam.zoom;
            ctx.beginPath();
            ctx.moveTo(p.x - n.x * (12 / cam.zoom), p.y - n.y * (12 / cam.zoom));
            ctx.lineTo(p.x + n.x * (10 / cam.zoom), p.y + n.y * (10 / cam.zoom));
            ctx.stroke();
          }
          ctx.fillStyle = isAdjusting ? 'rgba(245, 158, 11, 0.22)' : 'rgba(220, 38, 38, 0.16)';
          ctx.strokeStyle = isAdjusting ? '#D97706' : 'rgba(220, 38, 38, 0.72)';
          ctx.lineWidth = 1.7 / cam.zoom;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 8 / cam.zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        } else if (lockedRulerEdge && stroke.kind === 'line' && stroke.points.length >= 2) {
          const [p0, p1] = stroke.points;
          const n = lockedRulerEdge.outwardNormal;

          ctx.save();
          // Soft warm highlighter ribbon behind ONLY the drawn segment [p0 -> p1]
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.36)';
          ctx.lineWidth = stroke.width + 6 / cam.zoom;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();

          // Start point (p0) precision bracket: short blue tick pointing into scale & outward
          ctx.strokeStyle = '#0F4C81';
          ctx.lineWidth = 1.6 / cam.zoom;
          ctx.beginPath();
          ctx.moveTo(p0.x - n.x * (6 / cam.zoom), p0.y - n.y * (6 / cam.zoom));
          ctx.lineTo(p0.x + n.x * (7 / cam.zoom), p0.y + n.y * (7 / cam.zoom));
          ctx.stroke();
          ctx.fillStyle = '#0F4C81';
          ctx.beginPath();
          ctx.arc(p0.x, p0.y, 2.8 / cam.zoom, 0, Math.PI * 2);
          ctx.fill();

          // Current pencil tip (p1) precision sighting needle: crimson pointer aiming straight at the ruler mm tick!
          ctx.strokeStyle = '#DC2626';
          ctx.lineWidth = 1.8 / cam.zoom;
          ctx.beginPath();
          ctx.moveTo(p1.x - n.x * (9 / cam.zoom), p1.y - n.y * (9 / cam.zoom));
          ctx.lineTo(p1.x + n.x * (9 / cam.zoom), p1.y + n.y * (9 / cam.zoom));
          ctx.stroke();
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.arc(p1.x, p1.y, 3.4 / cam.zoom, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (compassSweep && (stroke.kind === 'arc' || stroke.kind === 'circle') && stroke.radius) {
          // Soft warm under-glow while sweeping a compass arc so thin 2H arcs are unmistakably visible!
          const c = stroke.points[0];
          ctx.save();
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.32)';
          ctx.lineWidth = stroke.width + 5 / cam.zoom;
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (stroke.kind === 'circle') {
            ctx.arc(c.x, c.y, stroke.radius, 0, Math.PI * 2);
          } else {
            ctx.arc(
              c.x,
              c.y,
              stroke.radius,
              stroke.startAngle ?? 0,
              stroke.endAngle ?? 0,
              Boolean(stroke.counterclockwise)
            );
          }
          ctx.stroke();
          ctx.restore();
        }

        // Draw actual crisp GB stroke on top of the under-glow
        drawUserStroke(ctx, stroke);

        // Digital length/angle HUD pills ONLY in Assist Mode (never in Exam-Sim Mode — read real ruler ticks!)
        if (!examSimMode) {
          if (stroke.kind === 'line' && stroke.points.length >= 2) {
            const [p0, p1] = stroke.points;
            const len = dist2(p0, p1);
            if (len > 4) {
              ctx.save();
              ctx.fillStyle = lockedRulerEdge || snappedDeg !== null ? '#0F4C81' : '#64748B';
              ctx.beginPath();
              ctx.arc(p0.x, p0.y, 3.5 / cam.zoom, 0, Math.PI * 2);
              ctx.arc(p1.x, p1.y, 3.5 / cam.zoom, 0, Math.PI * 2);
              ctx.fill();
              ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              const sx = p1.x * cam.zoom + cam.panX + 14;
              const sy = p1.y * cam.zoom + cam.panY - 14;
              const mm = (len / WORLD_UNITS_PER_MM).toFixed(1);
              const text = lockedRulerEdge
                ? `贴尺绘制 · ${mm} mm`
                : `${snappedDeg !== null ? '锁定 ' : ''}${angleDeg}° · ${mm} mm`;
              ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
              const tw = ctx.measureText(text).width + 14;
              ctx.fillStyle = lockedRulerEdge || snappedDeg !== null ? '#0F4C81' : 'rgba(15, 23, 42, 0.85)';
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(sx, sy - 18, tw, 22, 6);
              } else {
                ctx.rect(sx, sy - 18, tw, 22);
              }
              ctx.fill();
              ctx.fillStyle = '#FFFFFF';
              ctx.fillText(text, sx + 7, sy - 3);
              ctx.restore();
            }
          } else if (stroke.kind === 'circle' && stroke.points.length >= 2 && !activeStrokeRef.current.compassSweep) {
            const [c, edge] = stroke.points;
            const r = dist2(c, edge);
            if (r > 3) {
              ctx.save();
              ctx.strokeStyle = 'rgba(15, 76, 129, 0.5)';
              ctx.lineWidth = 1.2 / cam.zoom;
              ctx.setLineDash([4 / cam.zoom, 3 / cam.zoom]);
              ctx.beginPath();
              ctx.moveTo(c.x, c.y);
              ctx.lineTo(edge.x, edge.y);
              ctx.stroke();
              ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
              const sx = edge.x * cam.zoom + cam.panX + 12;
              const sy = edge.y * cam.zoom + cam.panY - 12;
              const rMm = (r / WORLD_UNITS_PER_MM).toFixed(1);
              const dMm = ((r * 2) / WORLD_UNITS_PER_MM).toFixed(1);
              const text = `R=${rMm} · Φ=${dMm} mm`;
              ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
              const tw = ctx.measureText(text).width + 14;
              ctx.fillStyle = '#0F4C81';
              ctx.beginPath();
              if (typeof ctx.roundRect === 'function') {
                ctx.roundRect(sx, sy - 18, tw, 22, 6);
              } else {
                ctx.rect(sx, sy - 18, tw, 22);
              }
              ctx.fill();
              ctx.fillStyle = '#FFFFFF';
              ctx.fillText(text, sx + 7, sy - 3);
              ctx.restore();
            }
          }
        }
      }

      // 6. Physical Drafting Compass / Divider (drawn above stroke so steel legs sit naturally over ink!)
      if (compassRef.current.visible) {
        drawDraftingCompass(
          ctx,
          compassRef.current,
          cam.zoom,
          Boolean(activeStrokeRef.current?.compassSweep),
          examSimMode
        );
      }

      // 6b. Subtle emerald precision snap indicator when ruler edge / pencil / point / compass catches a target
      if (snapIndicatorRef.current) {
        const sp = snapIndicatorRef.current;
        ctx.save();
        ctx.strokeStyle = '#059669';
        ctx.fillStyle = 'rgba(16, 185, 129, 0.18)';
        ctx.lineWidth = 1.8 / cam.zoom;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 6.5 / cam.zoom, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 7. Eraser cursor ring
      if (hp && (toolMode === 'eraser-pixel' || toolMode === 'eraser-stroke')) {
        ctx.save();
        const r = toolMode === 'eraser-pixel' ? eraserPixelRadius : Math.max(10, 14 / cam.zoom);
        ctx.strokeStyle = toolMode === 'eraser-pixel' ? '#DC2626' : '#D97706';
        ctx.lineWidth = 1.5 / cam.zoom;
        ctx.setLineDash([4 / cam.zoom, 3 / cam.zoom]);
        ctx.beginPath();
        ctx.arc(hp.x, hp.y, r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      ctx.restore();
    }, [
      viewport,
      effectiveCrosshair,
      examSimMode,
      toolMode,
      alignmentMode,
      problem.worldWidth,
      problem.worldHeight,
      masks,
      selectedMaskId,
      arcStage,
      linePreset,
      baseLineWidth,
      waveColor,
      eraserPixelRadius,
    ]);

    useEffect(() => {
      redrawOverlay();
    }, [redrawOverlay, camera, ruler, compass, effectiveRulerSnap, examSimMode]);

    // ========================================================================
    // Two-Handed Physical Drafting Pointer Engine
    // ========================================================================

    const getLocalPos = (e: React.PointerEvent<HTMLDivElement>): Point2D => {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const showBriefHint = (msg: string) => {
      setPalmHint(msg);
      window.setTimeout(() => {
        setPalmHint((cur) => (cur === msg ? null : cur));
      }, 2200);
    };

    const startTwoFingerRulerGesture = (idA: number, idB: number) => {
      const pA = handPointersRef.current.get(idA);
      const pB = handPointersRef.current.get(idB);
      if (!pA || !pB) return;
      const wA = screenToWorld(pA.x, pA.y);
      const wB = screenToWorld(pB.x, pB.y);
      const midWorld = { x: (wA.x + wB.x) / 2, y: (wA.y + wB.y) / 2 };
      const vecAngleDeg = (Math.atan2(wB.y - wA.y, wB.x - wA.x) * 180) / Math.PI;
      const curR = { ...rulerRef.current };
      rulerGestureRef.current = {
        mode: 'two-finger',
        idA,
        idB,
        startMidWorld: midWorld,
        startVecAngleDeg: vecAngleDeg,
        startRuler: curR,
        startOffset: { x: curR.x - midWorld.x, y: curR.y - midWorld.y },
      };
      pinchRef.current = null;
      panRef.current = null;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if unsupported
      }

      const pos = getLocalPos(e);
      const worldPt = screenToWorld(pos.x, pos.y);
      hoverWorldRef.current = worldPt;

      const isPen = e.pointerType === 'pen';
      const isTouch = e.pointerType === 'touch';

      // A palm can already be touching the page when the pencil lands.
      // Keep instrument grips, but release all in-progress viewport gestures.
      if (isPen) {
        pinchRef.current = null;
        panRef.current = null;
        if (!rulerGestureRef.current && !compassGestureRef.current) {
          handPointersRef.current.clear();
        }
      }

      // ----------------------------------------------------------------------
      // BRANCH A: HAND TOUCH ONLY -> COMPASS, RULER (WITH RAIL), AND VIEWPORT
      // ----------------------------------------------------------------------
      if (!isPen) {
        // A0: Check physical Compass/Divider grips first (top handle sits above ruler)
        if (compassRef.current.visible && !alignmentMode) {
          const cHit = hitTestCompassForHand(compassRef.current, worldPt, cameraRef.current.zoom);
          if (cHit) {
            handPointersRef.current.set(e.pointerId, { x: pos.x, y: pos.y, type: e.pointerType });
            compassGestureRef.current = {
              part: cHit,
              pointerId: e.pointerId,
              startWorld: worldPt,
              startCompass: { ...compassRef.current },
            };
            redrawOverlay();
            return;
          }
        }

        // A1/A2: Check physical Ruler (1-finger slide / 2-finger rotate / backing-rail parallel slide)
        const curRuler = rulerRef.current;
        if (curRuler.visible && !alignmentMode) {
          const hit = hitTestRulerForHand(curRuler, worldPt, cameraRef.current.zoom);

          if (
            isTouch &&
            rulerGestureRef.current &&
            (rulerGestureRef.current.mode === 'drag' || rulerGestureRef.current.mode === 'rotate-handle')
          ) {
            handPointersRef.current.set(e.pointerId, { x: pos.x, y: pos.y, type: e.pointerType });
            const existingId = rulerGestureRef.current.pointerId;
            if (existingId !== e.pointerId && handPointersRef.current.has(existingId)) {
              startTwoFingerRulerGesture(existingId, e.pointerId);
              redrawOverlay();
              return;
            }
          }

          if (hit) {
            handPointersRef.current.set(e.pointerId, { x: pos.x, y: pos.y, type: e.pointerType });

            if (isTouch && handPointersRef.current.size >= 2 && !pinchRef.current && !compassGestureRef.current) {
              const ids = Array.from(handPointersRef.current.keys());
              startTwoFingerRulerGesture(ids[0], ids[1]);
              redrawOverlay();
              return;
            }

            if ((hit === 'rotate-0' || hit === 'rotate-1') && !curRuler.railLocked) {
              const startAngle = (Math.atan2(worldPt.y - curRuler.y, worldPt.x - curRuler.x) * 180) / Math.PI;
              rulerGestureRef.current = {
                mode: 'rotate-handle',
                pointerId: e.pointerId,
                startPointerAngleDeg: startAngle,
                startRulerAngleDeg: curRuler.angleDeg,
              };
            } else {
              rulerGestureRef.current = {
                mode: 'drag',
                pointerId: e.pointerId,
                startWorld: worldPt,
                startRuler: { ...curRuler },
              };
            }
            redrawOverlay();
            return;
          }
        }

        // Explicit ruler/compass grips above remain usable with the other hand.
        if (activeStrokeRef.current?.pointerType === 'pen') return;
        if (isTouch) {
          handPointersRef.current.set(e.pointerId, { x: pos.x, y: pos.y, type: e.pointerType });

          if (handPointersRef.current.size >= 2 && !rulerGestureRef.current && !compassGestureRef.current) {
            if (activeStrokeRef.current && activeStrokeRef.current.pointerType !== 'pen') {
              const wasPixelErase = activeStrokeRef.current.stroke.kind === 'eraser-pixel';
              activeStrokeRef.current = null;
              if (wasPixelErase) redrawInkCanvas();
            }
            panRef.current = null;
            maskDragRef.current = null;
            alignDragRef.current = null;
            const pts = Array.from(handPointersRef.current.values());
            const d = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
            const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
            pinchRef.current = {
              startDist: Math.max(10, d),
              startMid: mid,
              startCam: { ...cameraRef.current },
            };
            redrawOverlay();
            return;
          }
        }
      }

      // ----------------------------------------------------------------------
      // BRANCH B: ALIGNMENT & CANVAS PAN
      // ----------------------------------------------------------------------
      if (alignmentMode && problem.mode === 'image') {
        alignDragRef.current = {
          pointerId: e.pointerId,
          startWorld: worldPt,
          startAlign: { ...problem.answerAlignment },
        };
        return;
      }

      const isNonPenBlocked = pencilOnly && !isPen;
      if (toolMode === 'pan' || e.button === 1 || spaceDownRef.current || isNonPenBlocked) {
        if (isNonPenBlocked && e.pointerType === 'mouse') {
          showBriefHint('Pencil 专用模式：手/鼠标移动尺子、圆规或画布，Apple Pencil 专管画线');
        }
        panRef.current = {
          pointerId: e.pointerId,
          startX: pos.x,
          startY: pos.y,
          startCam: { ...cameraRef.current },
        };
        return;
      }

      // ----------------------------------------------------------------------
      // BRANCH C: MASK TOOL
      // ----------------------------------------------------------------------
      if (toolMode === 'mask') {
        const handleTol = 14 / cameraRef.current.zoom;
        for (let i = masks.length - 1; i >= 0; i--) {
          const m = masks[i];
          const nearHandle =
            Math.abs(worldPt.x - (m.x + m.width)) <= handleTol &&
            Math.abs(worldPt.y - (m.y + m.height)) <= handleTol;
          if (nearHandle) {
            setSelectedMaskId(m.id);
            maskDragRef.current = {
              pointerId: e.pointerId,
              mode: 'resize',
              maskId: m.id,
              startWorld: worldPt,
              origRect: { ...m },
              currentRect: { ...m },
            };
            redrawOverlay();
            return;
          }
          if (
            worldPt.x >= m.x &&
            worldPt.x <= m.x + m.width &&
            worldPt.y >= m.y &&
            worldPt.y <= m.y + m.height
          ) {
            setSelectedMaskId(m.id);
            maskDragRef.current = {
              pointerId: e.pointerId,
              mode: 'move',
              maskId: m.id,
              startWorld: worldPt,
              origRect: { ...m },
              currentRect: { ...m },
            };
            redrawOverlay();
            return;
          }
        }
        const newId = `mask-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const newRect: MaskRect = { id: newId, x: worldPt.x, y: worldPt.y, width: 2, height: 2 };
        setSelectedMaskId(newId);
        maskDragRef.current = {
          pointerId: e.pointerId,
          mode: 'create',
          maskId: newId,
          startWorld: worldPt,
          origRect: newRect,
          currentRect: newRect,
        };
        redrawOverlay();
        return;
      }

      // ----------------------------------------------------------------------
      // BRANCH D: ERASERS
      // ----------------------------------------------------------------------
      if (toolMode === 'eraser-stroke') {
        erasedIdsSessionRef.current = new Set();
        const tol = Math.max(10, 14 / cameraRef.current.zoom);
        const hits = strokes.filter((s) => hitTestStroke(s, worldPt, tol)).map((s) => s.id);
        if (hits.length > 0) {
          hits.forEach((id) => erasedIdsSessionRef.current.add(id));
          onRemoveStrokes(hits);
        }
        activeStrokeRef.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          stroke: {
            id: 'eraser-stroke-session',
            kind: 'freehand',
            preset: 'red-note',
            color: 'transparent',
            width: 1,
            points: [worldPt],
          },
          snappedDeg: null,
          angleDeg: 0,
          lockedRulerEdge: null,
          compassSweep: null,
          movingPointId: null,
          movingPointOrigPos: null,
        };
        return;
      }

      if (toolMode === 'eraser-pixel') {
        const eraseStroke: StrokeEntity = {
          id: `erase-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'eraser-pixel',
          preset: 'eraser-pixel',
          color: '#000000',
          width: eraserPixelRadius * 2,
          points: [worldPt],
        };
        activeStrokeRef.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          stroke: eraseStroke,
          snappedDeg: null,
          angleDeg: 0,
          lockedRulerEdge: null,
          compassSweep: null,
          movingPointId: null,
          movingPointOrigPos: null,
        };
        redrawInkCanvas();
        return;
      }

      // ----------------------------------------------------------------------
      // BRANCH E: DIGITAL ARC STAGE 2 (Assist Mode)
      // ----------------------------------------------------------------------
      if (toolMode === 'arc' && arcStage) {
        const endAngle = Math.atan2(worldPt.y - arcStage.center.y, worldPt.x - arcStage.center.x);
        const style = getPresetStyle(linePreset, baseLineWidth, waveColor);
        const committed: StrokeEntity = {
          id: `arc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'arc',
          preset: linePreset,
          color: style.color,
          width: style.width,
          points: [arcStage.center, worldPt],
          radius: arcStage.radius,
          startAngle: arcStage.startAngle,
          endAngle,
          counterclockwise: false,
        };
        onCommitStroke(committed);
        setArcStage(null);
        redrawOverlay();
        return;
      }

      // ----------------------------------------------------------------------
      // BRANCH F: APPLE PENCIL DRAWING (POINT MARKING, COMPASS SWEEP & RULER EDGE GLIDE)
      // ----------------------------------------------------------------------
      const style = getPresetStyle(linePreset, baseLineWidth, waveColor);
      const snapTol = 10 / cameraRef.current.zoom;
      snapIndicatorRef.current = null;

      // F0: Dedicated Point Marking & Slide-Along-Ruler Micro-Adjust Tool ("打点")
      if (toolMode === 'point') {
        // First check if Apple Pencil pressed on an EXISTING marked point -> grab & slide it along the ruler!
        const pickupTol = Math.max(12, 16 / cameraRef.current.zoom);
        let existingPoint: StrokeEntity | null = null;
        let bestPickupDist = pickupTol;
        for (let i = strokes.length - 1; i >= 0; i--) {
          const s = strokes[i];
          if (s.kind !== 'point' || s.points.length === 0) continue;
          const d = dist2(worldPt, s.points[0]);
          if (d <= bestPickupDist) {
            bestPickupDist = d;
            existingPoint = s;
          }
        }

        if (existingPoint) {
          let lockedEdge: RulerEdge | null = null;
          const origPos = { ...existingPoint.points[0] };
          if (rulerRef.current.visible) {
            // Check if the grabbed point lies along (or near) a visible ruler edge -> lock sliding strictly along that edge!
            const edgeHit = findNearestRulerEdge(
              rulerRef.current,
              origPos,
              cameraRef.current.zoom,
              true
            );
            if (edgeHit) {
              lockedEdge = edgeHit.edge;
            }
          }
          activeStrokeRef.current = {
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            stroke: {
              ...existingPoint,
              points: [lockedEdge ? findNearestRulerEdge(rulerRef.current, origPos, cameraRef.current.zoom, true)!.projectedPoint : origPos],
            },
            snappedDeg: null,
            angleDeg: 0,
            lockedRulerEdge: lockedEdge,
            compassSweep: null,
            movingPointId: existingPoint.id,
            movingPointOrigPos: origPos,
          };
          redrawInkCanvas();
          redrawOverlay();
          return;
        }

        // Otherwise drop a brand-new point (press & slide along ruler to aim before lifting!)
        let lockedEdge: RulerEdge | null = null;
        let pt = worldPt;

        if (rulerRef.current.visible) {
          const edgeHit = findNearestRulerEdge(
            rulerRef.current,
            worldPt,
            cameraRef.current.zoom,
            isPen
          );
          if (edgeHit) {
            lockedEdge = edgeHit.edge;
            if (pointSnap) {
              const s = snapPointAlongRulerEdge(edgeHit.edge, worldPt, snapTargetsRef.current, snapTol);
              pt = s.point;
              snapIndicatorRef.current = s.snappedTarget ? { x: s.snappedTarget.x, y: s.snappedTarget.y } : null;
            } else {
              pt = edgeHit.projectedPoint;
            }
          }
        }

        if (!lockedEdge && pointSnap) {
          const near = findNearestSnapTarget(worldPt, snapTargetsRef.current, snapTol);
          if (near) {
            pt = { x: near.x, y: near.y };
            snapIndicatorRef.current = pt;
          }
        }

        const dotStroke: StrokeEntity = {
          id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'point',
          preset: linePreset,
          color: style.color,
          width: Math.max(2.2, style.width),
          points: [pt],
        };
        activeStrokeRef.current = {
          pointerId: e.pointerId,
          pointerType: e.pointerType,
          stroke: dotStroke,
          snappedDeg: null,
          angleDeg: 0,
          lockedRulerEdge: lockedEdge,
          compassSweep: null,
          movingPointId: null,
          movingPointOrigPos: null,
        };
        redrawOverlay();
        return;
      }

      // F1: Check Physical Compass/Divider sweep first (when compass is open & not wave line)
      if (compassRef.current.visible && linePreset !== 'wave') {
        const compHit = hitTestCompassForPen(compassRef.current, worldPt, cameraRef.current.zoom);
        if (compHit) {
          const c = compassRef.current;
          compassRef.current = {
            ...c,
            legAngleDeg: (compHit.startAngleRad * 180) / Math.PI,
          };
          const arcStroke: StrokeEntity = {
            id: `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'arc',
            preset: linePreset,
            color: style.color,
            width: style.width,
            points: [{ x: c.cx, y: c.cy }, compHit.startPoint],
            radius: c.radius,
            startAngle: compHit.startAngleRad,
            endAngle: compHit.startAngleRad,
            counterclockwise: false,
          };
          activeStrokeRef.current = {
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            stroke: arcStroke,
            snappedDeg: null,
            angleDeg: 0,
            lockedRulerEdge: null,
            compassSweep: {
              startAngleRad: compHit.startAngleRad,
              lastAngleRad: compHit.startAngleRad,
              totalSweepRad: 0,
            },
            movingPointId: null,
            movingPointOrigPos: null,
          };
          redrawOverlay();
          return;
        }
      }

      // F2: Check Physical Ruler / Set-Square edge glide (tap commits a dot; drag draws a crisp line!)
      const canUseRulerEdge =
        rulerRef.current.visible &&
        (toolMode === 'freehand' || toolMode === 'line') &&
        linePreset !== 'wave';

      if (canUseRulerEdge) {
        const edgeHit = findNearestRulerEdge(
          rulerRef.current,
          worldPt,
          cameraRef.current.zoom,
          isPen
        );
        if (edgeHit) {
          let startPt = edgeHit.projectedPoint;
          if (pointSnap) {
            const s = snapPointAlongRulerEdge(edgeHit.edge, worldPt, snapTargetsRef.current, snapTol);
            startPt = s.point;
            snapIndicatorRef.current = s.snappedTarget ? { x: s.snappedTarget.x, y: s.snappedTarget.y } : null;
          }
          const guidedStroke: StrokeEntity = {
            id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            kind: 'line',
            preset: linePreset,
            color: style.color,
            width: style.width,
            points: [startPt, startPt],
          };
          activeStrokeRef.current = {
            pointerId: e.pointerId,
            pointerType: e.pointerType,
            stroke: guidedStroke,
            snappedDeg: null,
            angleDeg: Math.round(rulerRef.current.angleDeg),
            lockedRulerEdge: edgeHit.edge,
            compassSweep: null,
            movingPointId: null,
            movingPointOrigPos: null,
          };
          redrawOverlay();
          return;
        }

        if (isPen) {
          const geom = getRulerWorldGeometry(rulerRef.current);
          const inOuter = pointInPolygon2D(worldPt, geom.outerPoly);
          const inCutout = geom.innerCutout ? pointInPolygon2D(worldPt, geom.innerCutout) : false;
          if (inOuter && !inCutout) {
            showBriefHint('笔尖落在尺身内：请贴着尺边画线或轻点打点，尺子仅能用手指移转');
            return;
          }
        }
      }

      // F3: Standard freehand / assist-mode geometric tool (with gentle start-point micro-snap!)
      let startPt = worldPt;
      if (pointSnap && linePreset !== 'wave') {
        const near = findNearestSnapTarget(worldPt, snapTargetsRef.current, 9 / cameraRef.current.zoom);
        if (near) {
          startPt = { x: near.x, y: near.y };
          snapIndicatorRef.current = startPt;
        }
      }

      const kind =
        toolMode === 'line'
          ? 'line'
          : toolMode === 'circle' || toolMode === 'arc'
          ? 'circle'
          : 'freehand';

      const newStroke: StrokeEntity = {
        id: `stk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        preset: linePreset,
        color: style.color,
        width: style.width,
        points: kind === 'freehand' ? [startPt] : [startPt, startPt],
      };

      activeStrokeRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        stroke: newStroke,
        snappedDeg: null,
        angleDeg: 0,
        lockedRulerEdge: null,
        compassSweep: null,
        movingPointId: null,
        movingPointOrigPos: null,
      };
      redrawOverlay();
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const pos = getLocalPos(e);
      const isPen = e.pointerType === 'pen';

      if (handPointersRef.current.has(e.pointerId)) {
        handPointersRef.current.set(e.pointerId, { x: pos.x, y: pos.y, type: e.pointerType });
      }

      const worldPt = screenToWorld(pos.x, pos.y);
      if (isPen || (!rulerGestureRef.current && !compassGestureRef.current)) {
        hoverWorldRef.current = worldPt;
      }

      // 1. Active Physical Compass Hand Gesture (with gentle point micro-snap on needle & tip!)
      if (!isPen && compassGestureRef.current && compassGestureRef.current.pointerId === e.pointerId) {
        if (activeStrokeRef.current?.compassSweep) return;
        const cg = compassGestureRef.current;
        const dx = worldPt.x - cg.startWorld.x;
        const dy = worldPt.y - cg.startWorld.y;
        const snapTol = 9.5 / cameraRef.current.zoom;
        snapIndicatorRef.current = null;

        if (cg.part === 'handle' || cg.part === 'needle') {
          let nextCx = cg.startCompass.cx + dx;
          let nextCy = cg.startCompass.cy + dy;
          if (pointSnap) {
            const near = findNearestSnapTarget({ x: nextCx, y: nextCy }, snapTargetsRef.current, snapTol);
            if (near) {
              nextCx = near.x;
              nextCy = near.y;
              snapIndicatorRef.current = { x: near.x, y: near.y };
            }
          }
          compassRef.current = {
            ...cg.startCompass,
            cx: nextCx,
            cy: nextCy,
          };
        } else {
          let targetPt = worldPt;
          if (pointSnap && !cg.startCompass.radiusLocked) {
            const near = findNearestSnapTarget(worldPt, snapTargetsRef.current, snapTol);
            if (near) {
              targetPt = { x: near.x, y: near.y };
              snapIndicatorRef.current = targetPt;
            }
          }
          const newAngDeg = (Math.atan2(targetPt.y - cg.startCompass.cy, targetPt.x - cg.startCompass.cx) * 180) / Math.PI;
          if (cg.startCompass.radiusLocked) {
            compassRef.current = { ...cg.startCompass, legAngleDeg: newAngDeg };
          } else {
            const rawR = Math.hypot(targetPt.x - cg.startCompass.cx, targetPt.y - cg.startCompass.cy);
            const clampedR = Math.max(MIN_COMPASS_RADIUS, Math.min(MAX_COMPASS_RADIUS, rawR));
            compassRef.current = {
              ...cg.startCompass,
              radius: clampedR,
              legAngleDeg: newAngDeg,
            };
          }
        }
        redrawOverlay();
        return;
      }

      // 2. Active Physical Ruler Hand Gesture (gentle rotation detent + gentle edge-kiss snap to marked points!)
      if (!isPen && rulerGestureRef.current) {
        if (activeStrokeRef.current?.lockedRulerEdge) return;
        const rg = rulerGestureRef.current;
        snapIndicatorRef.current = null;

        if (rg.mode === 'drag' && rg.pointerId === e.pointerId) {
          const dx = worldPt.x - rg.startWorld.x;
          const dy = worldPt.y - rg.startWorld.y;
          let nextRuler = constrainRulerSlideAlongRail(rg.startRuler, dx, dy);
          if (pointSnap) {
            const kissed = snapRulerToNearbyPoint(nextRuler, snapTargetsRef.current, 6.5 / cameraRef.current.zoom);
            nextRuler = kissed.ruler;
            if (kissed.kissedTarget) {
              snapIndicatorRef.current = { x: kissed.kissedTarget.x, y: kissed.kissedTarget.y };
            }
          }
          rulerRef.current = nextRuler;
          redrawOverlay();
          return;
        }
        if (rg.mode === 'rotate-handle' && rg.pointerId === e.pointerId) {
          const curR = rulerRef.current;
          const curAngle = (Math.atan2(worldPt.y - curR.y, worldPt.x - curR.x) * 180) / Math.PI;
          const rawDeg = rg.startRulerAngleDeg + (curAngle - rg.startPointerAngleDeg);
          const snapped = snapRulerAngle(rawDeg, effectiveRulerSnap, rulerSnapThresholdDeg);
          rulerSnappedDegRef.current = snapped.snappedDeg;
          rulerRef.current = { ...curR, angleDeg: snapped.angleDeg };
          redrawOverlay();
          return;
        }
        if (rg.mode === 'two-finger' && (rg.idA === e.pointerId || rg.idB === e.pointerId)) {
          const pA = handPointersRef.current.get(rg.idA);
          const pB = handPointersRef.current.get(rg.idB);
          if (pA && pB) {
            const wA = screenToWorld(pA.x, pA.y);
            const wB = screenToWorld(pB.x, pB.y);
            const curMid = { x: (wA.x + wB.x) / 2, y: (wA.y + wB.y) / 2 };

            if (rg.startRuler.railLocked) {
              const dx = curMid.x - rg.startMidWorld.x;
              const dy = curMid.y - rg.startMidWorld.y;
              let nextRuler = constrainRulerSlideAlongRail(rg.startRuler, dx, dy);
              if (pointSnap) {
                const kissed = snapRulerToNearbyPoint(nextRuler, snapTargetsRef.current, 6.5 / cameraRef.current.zoom);
                nextRuler = kissed.ruler;
                if (kissed.kissedTarget) {
                  snapIndicatorRef.current = { x: kissed.kissedTarget.x, y: kissed.kissedTarget.y };
                }
              }
              rulerRef.current = nextRuler;
              redrawOverlay();
              return;
            }

            const curVecAngleDeg = (Math.atan2(wB.y - wA.y, wB.x - wA.x) * 180) / Math.PI;
            const rawAngle = rg.startRuler.angleDeg + (curVecAngleDeg - rg.startVecAngleDeg);
            const snapped = snapRulerAngle(rawAngle, effectiveRulerSnap, rulerSnapThresholdDeg);
            rulerSnappedDegRef.current = snapped.snappedDeg;

            const deltaRad = ((snapped.angleDeg - rg.startRuler.angleDeg) * Math.PI) / 180;
            const cos = Math.cos(deltaRad);
            const sin = Math.sin(deltaRad);
            const nextX = curMid.x + rg.startOffset.x * cos - rg.startOffset.y * sin;
            const nextY = curMid.y + rg.startOffset.x * sin + rg.startOffset.y * cos;
            rulerRef.current = {
              ...rg.startRuler,
              x: nextX,
              y: nextY,
              angleDeg: snapped.angleDeg,
            };
            redrawOverlay();
            return;
          }
        }
      }

      // Ignore stray viewport motion while keeping the pen's world transform stable.
      if (!isPen && activeStrokeRef.current?.pointerType === 'pen') return;
      if (!isPen && pinchRef.current && handPointersRef.current.size >= 2) {
        const pts = Array.from(handPointersRef.current.values());
        const curDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const curMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        const { startDist, startMid, startCam } = pinchRef.current;
        fitted.current = false;
        const nextZoom = clampZoom(startCam.zoom * (curDist / startDist));
        const worldMidX = (startMid.x - startCam.panX) / startCam.zoom;
        const worldMidY = (startMid.y - startCam.panY) / startCam.zoom;
        const nextCam = {
          zoom: nextZoom,
          panX: curMid.x - worldMidX * nextZoom,
          panY: curMid.y - worldMidY * nextZoom,
        };
        setCamera(nextCam);
        return;
      }

      // 4. Alignment Drag
      if (alignDragRef.current && alignDragRef.current.pointerId === e.pointerId) {
        const dx = worldPt.x - alignDragRef.current.startWorld.x;
        const dy = worldPt.y - alignDragRef.current.startWorld.y;
        onChangeAlignment({
          ...alignDragRef.current.startAlign,
          offsetX: Math.round((alignDragRef.current.startAlign.offsetX + dx) * 10) / 10,
          offsetY: Math.round((alignDragRef.current.startAlign.offsetY + dy) * 10) / 10,
        });
        return;
      }

      // 5. Canvas Pan
      if (panRef.current && panRef.current.pointerId === e.pointerId) {
        fitted.current = false;
        const dx = pos.x - panRef.current.startX;
        const dy = pos.y - panRef.current.startY;
        setCamera({
          ...panRef.current.startCam,
          panX: panRef.current.startCam.panX + dx,
          panY: panRef.current.startCam.panY + dy,
        });
        return;
      }

      // 6. Mask Drag
      if (maskDragRef.current && maskDragRef.current.pointerId === e.pointerId) {
        const drag = maskDragRef.current;
        if (drag.mode === 'create') {
          const x = Math.min(drag.startWorld.x, worldPt.x);
          const y = Math.min(drag.startWorld.y, worldPt.y);
          const width = Math.max(8, Math.abs(worldPt.x - drag.startWorld.x));
          const height = Math.max(8, Math.abs(worldPt.y - drag.startWorld.y));
          drag.currentRect = { ...drag.origRect, x, y, width, height };
        } else if (drag.mode === 'move') {
          drag.currentRect = {
            ...drag.origRect,
            x: drag.origRect.x + (worldPt.x - drag.startWorld.x),
            y: drag.origRect.y + (worldPt.y - drag.startWorld.y),
          };
        } else if (drag.mode === 'resize') {
          drag.currentRect = {
            ...drag.origRect,
            width: Math.max(16, drag.origRect.width + (worldPt.x - drag.startWorld.x)),
            height: Math.max(16, drag.origRect.height + (worldPt.y - drag.startWorld.y)),
          };
        }
        redrawOverlay();
        return;
      }

      // 7. Active Apple Pencil / Drawing Stroke
      if (activeStrokeRef.current && activeStrokeRef.current.pointerId === e.pointerId) {
        if (toolMode === 'eraser-stroke') {
          const tol = Math.max(10, 14 / cameraRef.current.zoom);
          const hits = strokes
            .filter((s) => !erasedIdsSessionRef.current.has(s.id) && hitTestStroke(s, worldPt, tol))
            .map((s) => s.id);
          if (hits.length > 0) {
            hits.forEach((id) => erasedIdsSessionRef.current.add(id));
            onRemoveStrokes(hits);
          }
          redrawOverlay();
          return;
        }

        const active = activeStrokeRef.current;
        const st = active.stroke;

        // 7a0. Active Point Tool ("打点") — smooth slide along ruler edge to dial in exact mm tick!
        //      Excludes the dragged point's own original coordinate from snapTargets so 0.5mm micro-adjusts never fight you!
        if (st.kind === 'point') {
          const snapTol = 10 / cameraRef.current.zoom;
          snapIndicatorRef.current = null;
          const activeTargets = !pointSnap
            ? []
            : active.movingPointOrigPos
            ? snapTargetsRef.current.filter(
                (t) => dist2(t, active.movingPointOrigPos!) > 0.5
              )
            : snapTargetsRef.current;

          // If dragging freely and moving onto a visible ruler edge, softly catch onto that ruler edge!
          if (!active.lockedRulerEdge && rulerRef.current.visible) {
            const dynEdge = findNearestRulerEdge(
              rulerRef.current,
              worldPt,
              cameraRef.current.zoom,
              isPen
            );
            if (dynEdge) {
              active.lockedRulerEdge = dynEdge.edge;
            }
          }

          if (active.lockedRulerEdge) {
            const proj = snapPointAlongRulerEdge(
              active.lockedRulerEdge,
              worldPt,
              activeTargets,
              snapTol
            );
            st.points[0] = proj.point;
            snapIndicatorRef.current = proj.snappedTarget
              ? { x: proj.snappedTarget.x, y: proj.snappedTarget.y }
              : null;
          } else if (pointSnap) {
            const near = findNearestSnapTarget(worldPt, activeTargets, snapTol);
            st.points[0] = near ? { x: near.x, y: near.y } : worldPt;
            snapIndicatorRef.current = near ? { x: near.x, y: near.y } : null;
          } else {
            st.points[0] = worldPt;
          }
          redrawOverlay();
          return;
        }

        // 7a. Physical Compass Sweep (tracks continuous CW or CCW angle & upgrades full turn to circle!)
        if (active.compassSweep) {
          const c = compassRef.current;
          const curAng = Math.atan2(worldPt.y - c.cy, worldPt.x - c.cx);
          let delta = curAng - active.compassSweep.lastAngleRad;
          if (delta > Math.PI) delta -= Math.PI * 2;
          if (delta < -Math.PI) delta += Math.PI * 2;
          active.compassSweep.totalSweepRad += delta;
          active.compassSweep.lastAngleRad = curAng;

          // Rotate visual compass pencil leg smoothly right along with Apple Pencil!
          compassRef.current = { ...c, legAngleDeg: (curAng * 180) / Math.PI };

          const sweep = active.compassSweep.totalSweepRad;
          if (Math.abs(sweep) >= Math.PI * 1.92) {
            st.kind = 'circle';
            st.radius = c.radius;
            st.points[1] = {
              x: c.cx + Math.cos(curAng) * c.radius,
              y: c.cy + Math.sin(curAng) * c.radius,
            };
          } else {
            st.kind = 'arc';
            st.radius = c.radius;
            st.startAngle = active.compassSweep.startAngleRad;
            st.endAngle = active.compassSweep.startAngleRad + sweep;
            st.counterclockwise = sweep < 0;
            st.points[1] = {
              x: c.cx + Math.cos(curAng) * c.radius,
              y: c.cy + Math.sin(curAng) * c.radius,
            };
          }
          redrawOverlay();
          return;
        }

        // 7b. Physical Ruler Edge Glide (with gentle endpoint snap to marked dots/intersections on edge!)
        if (active.lockedRulerEdge) {
          const proj = snapPointAlongRulerEdge(
            active.lockedRulerEdge,
            worldPt,
            pointSnap ? snapTargetsRef.current : [],
            10 / cameraRef.current.zoom
          );
          st.points[1] = proj.point;
          snapIndicatorRef.current = proj.snappedTarget
            ? { x: proj.snappedTarget.x, y: proj.snappedTarget.y }
            : null;
          redrawOverlay();
          return;
        }

        // 7c. Freehand / Eraser / Assist Tools
        if (st.kind === 'freehand' || st.kind === 'eraser-pixel') {
          const last = st.points[st.points.length - 1];
          if (!last || dist2(last, worldPt) >= 1.2) {
            st.points.push(worldPt);
            if (st.kind === 'eraser-pixel') {
              redrawInkCanvas();
            } else {
              redrawOverlay();
            }
          }
        } else if (st.kind === 'line') {
          let endPt = worldPt;
          snapIndicatorRef.current = null;
          if (pointSnap) {
            const near = findNearestSnapTarget(worldPt, snapTargetsRef.current, 10 / cameraRef.current.zoom);
            if (near) {
              endPt = { x: near.x, y: near.y };
              snapIndicatorRef.current = endPt;
              st.points[1] = endPt;
              active.snappedDeg = null;
              redrawOverlay();
              return;
            }
          }
          const snapped = snapLineEndpoint(st.points[0], endPt, effectiveLineAngleSnap);
          st.points[1] = snapped.point;
          active.snappedDeg = snapped.snappedDeg;
          active.angleDeg = snapped.angleDeg;
          redrawOverlay();
        } else if (st.kind === 'circle') {
          st.points[1] = worldPt;
          st.radius = dist2(st.points[0], worldPt);
          redrawOverlay();
        }
        return;
      }

      // 8. Hover feedback
      let needsOverlay =
        effectiveCrosshair ||
        Boolean(arcStage) ||
        toolMode === 'eraser-pixel' ||
        toolMode === 'eraser-stroke';

      if (
        rulerRef.current.visible &&
        (toolMode === 'freehand' || toolMode === 'line' || toolMode === 'point') &&
        linePreset !== 'wave'
      ) {
        const hit = findNearestRulerEdge(rulerRef.current, worldPt, cameraRef.current.zoom, isPen);
        const nextIdx = hit ? hit.edge.index : null;
        if (nextIdx !== hoverRulerEdgeIdxRef.current) {
          hoverRulerEdgeIdxRef.current = nextIdx;
          needsOverlay = true;
        }
      } else if (hoverRulerEdgeIdxRef.current !== null) {
        hoverRulerEdgeIdxRef.current = null;
        needsOverlay = true;
      }

      if (needsOverlay) {
        redrawOverlay();
      }
    };

    const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
      handPointersRef.current.delete(e.pointerId);
      snapIndicatorRef.current = null;

      // End Compass hand gesture
      if (compassGestureRef.current && compassGestureRef.current.pointerId === e.pointerId) {
        compassGestureRef.current = null;
        onChangeCompass({ ...compassRef.current });
        redrawOverlay();
        return;
      }

      // End / step-down Ruler hand gesture cleanly without jumps
      if (rulerGestureRef.current) {
        const rg = rulerGestureRef.current;
        if (rg.mode === 'two-finger' && (rg.idA === e.pointerId || rg.idB === e.pointerId)) {
          const remainingId = rg.idA === e.pointerId ? rg.idB : rg.idA;
          const remaining = handPointersRef.current.get(remainingId);
          onChangeRuler({ ...rulerRef.current });
          if (remaining) {
            rulerGestureRef.current = {
              mode: 'drag',
              pointerId: remainingId,
              startWorld: screenToWorld(remaining.x, remaining.y),
              startRuler: { ...rulerRef.current },
            };
          } else {
            rulerGestureRef.current = null;
          }
          redrawOverlay();
          return;
        }
        if ((rg.mode === 'drag' || rg.mode === 'rotate-handle') && rg.pointerId === e.pointerId) {
          rulerGestureRef.current = null;
          onChangeRuler({ ...rulerRef.current });
          redrawOverlay();
          return;
        }
      }

      if (handPointersRef.current.size < 2) {
        pinchRef.current = null;
      }
      if (panRef.current?.pointerId === e.pointerId) {
        panRef.current = null;
      }
      if (alignDragRef.current?.pointerId === e.pointerId) {
        alignDragRef.current = null;
      }

      if (maskDragRef.current?.pointerId === e.pointerId) {
        const drag = maskDragRef.current;
        maskDragRef.current = null;
        if (drag.currentRect.width >= 10 && drag.currentRect.height >= 10) {
          const nextMasks =
            drag.mode === 'create'
              ? [...masks, drag.currentRect]
              : masks.map((m) => (m.id === drag.maskId ? drag.currentRect : m));
          onChangeMasks(nextMasks);
        }
        redrawOverlay();
        return;
      }

      if (activeStrokeRef.current?.pointerId === e.pointerId) {
        const wasLockedToRuler = Boolean(activeStrokeRef.current.lockedRulerEdge);
        const wasCompassSweep = activeStrokeRef.current.compassSweep;
        const movingPointId = activeStrokeRef.current.movingPointId;
        const movingOrig = activeStrokeRef.current.movingPointOrigPos;
        const finished = activeStrokeRef.current.stroke;
        activeStrokeRef.current = null;

        // Re-anchor any held left-hand finger on ruler or compass so resuming move has zero jump
        if (wasLockedToRuler && rulerGestureRef.current) {
          const rg = rulerGestureRef.current;
          if (rg.mode === 'drag') {
            const p = handPointersRef.current.get(rg.pointerId);
            if (p) {
              rulerGestureRef.current = {
                mode: 'drag',
                pointerId: rg.pointerId,
                startWorld: screenToWorld(p.x, p.y),
                startRuler: { ...rulerRef.current },
              };
            }
          } else if (rg.mode === 'two-finger') {
            startTwoFingerRulerGesture(rg.idA, rg.idB);
          }
        }

        if (wasCompassSweep) {
          onChangeCompass({ ...compassRef.current });
          if (compassGestureRef.current) {
            const p = handPointersRef.current.get(compassGestureRef.current.pointerId);
            if (p) {
              compassGestureRef.current = {
                ...compassGestureRef.current,
                startWorld: screenToWorld(p.x, p.y),
                startCompass: { ...compassRef.current },
              };
            }
          }
          if (Math.abs(wasCompassSweep.totalSweepRad) < 0.03) {
            redrawOverlay();
            return;
          }
          onCommitStroke(finished);
          redrawOverlay();
          return;
        }

        if (toolMode === 'eraser-stroke') {
          erasedIdsSessionRef.current.clear();
          redrawOverlay();
          return;
        }

        if (toolMode === 'arc' && finished.kind === 'circle') {
          const r = dist2(finished.points[0], finished.points[1]);
          if (r >= 6) {
            const startAngle = Math.atan2(
              finished.points[1].y - finished.points[0].y,
              finished.points[1].x - finished.points[0].x
            );
            setArcStage({ center: finished.points[0], radius: r, startAngle });
          }
          redrawOverlay();
          return;
        }

        // Tap-to-dot along ruler! If user simply tapped on the ruler edge (without dragging a line),
        // convert it into a crisp precision drafting point right on the ruler scale instead of discarding!
        if (finished.kind === 'line' && dist2(finished.points[0], finished.points[1]) < 3.5 / cameraRef.current.zoom) {
          if (wasLockedToRuler) {
            onCommitStroke({
              ...finished,
              kind: 'point',
              width: Math.max(2.2, finished.width),
              points: [finished.points[0]],
            });
          }
          redrawOverlay();
          return;
        }
        if (finished.kind === 'circle' && (finished.radius ?? 0) < 3) {
          redrawOverlay();
          return;
        }

        if (movingPointId) {
          if (!movingOrig || dist2(movingOrig, finished.points[0]) > 0.25) {
            onUpdateStroke(finished);
          } else {
            redrawInkCanvas();
          }
          redrawOverlay();
          return;
        }

        onCommitStroke(finished);
        redrawOverlay();
      }
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      if (activeStrokeRef.current?.pointerType === 'pen') return;
      fitted.current = false;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setCamera((prev) => {
        const nextZoom = clampZoom(prev.zoom * factor);
        const ratio = nextZoom / prev.zoom;
        const nextCam = {
          zoom: nextZoom,
          panX: mx - (mx - prev.panX) * ratio,
          panY: my - (my - prev.panY) * ratio,
        };
        return nextCam;
      });
    };

    const deleteSelectedMask = () => {
      if (!selectedMaskId) return;
      onChangeMasks(masks.filter((m) => m.id !== selectedMaskId));
      setSelectedMaskId(null);
    };

    const cursorClass = alignmentMode
      ? 'cursor-move'
      : toolMode === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : 'cursor-crosshair';

    return (
      <div
        ref={containerRef}
        className={`drafting-canvas-container relative w-full h-full overflow-hidden ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={() => {
          hoverWorldRef.current = null;
          hoverRulerEdgeIdxRef.current = null;
          redrawOverlay();
        }}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas
          ref={baseCanvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />
        <canvas
          ref={inkCanvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ opacity: layerConfig.showUser ? layerConfig.userOpacity : 0 }}
        />
        <canvas
          ref={overlayCanvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {arcStage && toolMode === 'arc' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-slate-900/90 text-white text-xs px-3.5 py-2 rounded-full shadow-lg flex items-center gap-3 pointer-events-auto">
            <span>圆弧第 2 步：移动并轻点确定终点角度</span>
            <button
              type="button"
              onClick={() => setArcStage(null)}
              className="px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-100"
            >
              取消
            </button>
          </div>
        )}

        {alignmentMode && problem.mode === 'image' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-amber-600 text-white text-xs font-medium px-4 py-2 rounded-full shadow-lg pointer-events-none">
            对齐微调模式：直接拖动画布微调答案图位置（右侧图层面板可调缩放与旋转）
          </div>
        )}

        {toolMode === 'point' && (
          <div
            className={`absolute left-1/2 -translate-x-1/2 z-20 bg-slate-900/90 text-white text-xs px-4 py-1.5 rounded-full shadow-lg pointer-events-none whitespace-nowrap ${
              ruler.visible || compass.visible ? 'top-16' : 'top-3'
            }`}
          >
            打点模式：按住贴尺滑动对准刻度抬笔落点；按住已打的点可沿尺精细微调
          </div>
        )}

        {toolMode === 'mask' && (
          <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-slate-900/90 text-white text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-3 pointer-events-auto">
            <span>白框遮罩模式：拖拽新建白框，拖右下角缩放</span>
            {selectedMaskId && (
              <button
                type="button"
                onClick={deleteSelectedMask}
                className="px-2.5 py-1 rounded-full bg-red-600 hover:bg-red-500 text-white font-medium"
              >
                删除选中白框
              </button>
            )}
          </div>
        )}

        {palmHint && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-30 bg-slate-900/90 text-white text-xs px-4 py-2 rounded-full shadow-lg pointer-events-none">
            {palmHint}
          </div>
        )}

        {holdCompareActive && (
          <div className="absolute top-3 right-1/2 translate-x-1/2 z-20 bg-red-600/95 text-white text-xs font-semibold px-3.5 py-1.5 rounded-full shadow pointer-events-none">
            正在对比标准答案 · 松开恢复
          </div>
        )}
      </div>
    );
  }
);
