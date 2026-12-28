import { LinePresetId, PaperStyle, Point2D, StrokeEntity, VectorLineRole, VectorPrimitive } from '../types';
import { dist2, lerp2 } from '../geometry/math';

// ============================================================================
// GB/T §1-1 Line Style Definitions
// ============================================================================

export function getPresetStyle(
  preset: LinePresetId,
  baseD: number,
  waveColor: string
): { color: string; width: number; dash: number[] } {
  switch (preset) {
    case 'thick-solid':
      return { color: '#111827', width: baseD, dash: [] };
    case 'thin-solid':
      return { color: '#334155', width: baseD * 0.5, dash: [] };
    case 'thin-dashed':
      return { color: '#1E293B', width: baseD * 0.5, dash: [9, 4.5] };
    case 'thin-chain':
      return { color: '#1E293B', width: baseD * 0.5, dash: [18, 4, 2.5, 4] };
    case 'wave':
      return { color: waveColor, width: baseD * 0.5, dash: [] };
    case 'red-note':
      return { color: '#DC2626', width: baseD * 0.85, dash: [] };
  }
}

export function getPaperBackgroundColor(paperStyle: PaperStyle): string {
  return paperStyle === 'cream' ? '#FAF8F2' : '#FFFFFF';
}

// ============================================================================
// Vector Scene Primitive Renderer (Supports Smooth Progressive Path Drawing!)
// ============================================================================

function getRoleStyle(
  role: VectorLineRole,
  paperBg: string,
  overrideColor?: string,
  overrideWidth?: number
): { color: string; width: number; dash: number[] } {
  switch (role) {
    case 'axis':
      return { color: overrideColor || '#64748B', width: overrideWidth || 1.3, dash: [] };
    case 'centerline':
      return { color: overrideColor || '#64748B', width: overrideWidth || 1.25, dash: [18, 4.5, 2.5, 4.5] };
    case 'visible':
      return { color: overrideColor || '#111827', width: overrideWidth || 2.6, dash: [] };
    case 'hidden':
      return { color: overrideColor || '#1E293B', width: overrideWidth || 1.4, dash: [9, 4.5] };
    case 'construction':
      return { color: overrideColor || '#0284C7', width: overrideWidth || 1.25, dash: [5, 4] };
    case 'aux-plane':
      return { color: overrideColor || '#0284C7', width: overrideWidth || 2.2, dash: [14, 5, 3, 5] };
    case 'answer-visible':
      return { color: overrideColor || '#DC2626', width: overrideWidth || 3.0, dash: [] };
    case 'answer-hidden':
      return { color: overrideColor || '#DC2626', width: overrideWidth || 1.7, dash: [9, 4.5] };
    case 'ghost-highlight':
      return { color: overrideColor || '#D97706', width: overrideWidth || 1.8, dash: [4, 3] };
    case 'erase-gap':
      return { color: paperBg, width: overrideWidth || 5.2, dash: [] };
  }
}

function drawPartialPolyline(ctx: CanvasRenderingContext2D, pts: Point2D[], closed: boolean, progress: number) {
  if (pts.length < 2) return;
  const fullPts = closed ? [...pts, pts[0]] : pts;
  if (progress >= 0.999) {
    ctx.beginPath();
    ctx.moveTo(fullPts[0].x, fullPts[0].y);
    for (let i = 1; i < fullPts.length; i++) {
      ctx.lineTo(fullPts[i].x, fullPts[i].y);
    }
    ctx.stroke();
    return;
  }

  let totalLen = 0;
  const segLens: number[] = [];
  for (let i = 0; i < fullPts.length - 1; i++) {
    const l = dist2(fullPts[i], fullPts[i + 1]);
    segLens.push(l);
    totalLen += l;
  }
  const targetLen = totalLen * Math.max(0, Math.min(1, progress));
  let acc = 0;
  ctx.beginPath();
  ctx.moveTo(fullPts[0].x, fullPts[0].y);
  for (let i = 0; i < segLens.length; i++) {
    const l = segLens[i];
    if (acc + l <= targetLen) {
      ctx.lineTo(fullPts[i + 1].x, fullPts[i + 1].y);
      acc += l;
    } else {
      const rem = l > 1e-6 ? (targetLen - acc) / l : 0;
      const p = lerp2(fullPts[i], fullPts[i + 1], rem);
      ctx.lineTo(p.x, p.y);
      break;
    }
  }
  ctx.stroke();
}

/**
 * Renders a single Mode A vector primitive with normalized animation progress `p in [0, 1]`.
 */
export function drawVectorPrimitive(
  ctx: CanvasRenderingContext2D,
  prim: VectorPrimitive,
  paperBg: string,
  progress = 1
): void {
  if (progress <= 0.001) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  switch (prim.kind) {
    case 'segment': {
      const st = getRoleStyle(prim.role, paperBg, prim.color, prim.width);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.setLineDash(st.dash);
      const end = progress >= 0.999 ? prim.p2 : lerp2(prim.p1, prim.p2, progress);
      ctx.beginPath();
      ctx.moveTo(prim.p1.x, prim.p1.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      break;
    }
    case 'polyline': {
      const st = getRoleStyle(prim.role, paperBg, prim.color, prim.width);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.setLineDash(st.dash);
      drawPartialPolyline(ctx, prim.points, Boolean(prim.closed), progress);
      break;
    }
    case 'circle': {
      const st = getRoleStyle(prim.role, paperBg, prim.color, prim.width);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = st.width;
      ctx.setLineDash(st.dash);
      const start = prim.startAngle ?? 0;
      const fullEnd = prim.endAngle ?? Math.PI * 2;
      const curEnd = start + (fullEnd - start) * Math.min(1, progress);
      ctx.beginPath();
      ctx.arc(prim.center.x, prim.center.y, prim.radius, start, curEnd);
      ctx.stroke();
      break;
    }
    case 'point': {
      const alpha = Math.min(1, progress * 2);
      ctx.globalAlpha *= alpha;
      const color = prim.color || '#111827';
      const r = prim.radius ?? 3.5;
      ctx.beginPath();
      ctx.arc(prim.p.x, prim.p.y, r, 0, Math.PI * 2);
      if (prim.hollow) {
        ctx.fillStyle = paperBg;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.fill();
      }
      if (prim.label) {
        const ox = prim.labelOffset?.x ?? 8;
        const oy = prim.labelOffset?.y ?? -6;
        ctx.font = '600 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
        ctx.fillStyle = color;
        ctx.fillText(prim.label, prim.p.x + ox, prim.p.y + oy);
      }
      break;
    }
    case 'label': {
      ctx.globalAlpha *= Math.min(1, progress * 2);
      ctx.font = `600 ${prim.fontSize ?? 14}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
      ctx.fillStyle = prim.color || '#334155';
      ctx.textAlign = prim.align || 'left';
      ctx.fillText(prim.text, prim.p.x, prim.p.y);
      break;
    }
    case 'arrow': {
      const end = progress >= 0.999 ? prim.to : lerp2(prim.from, prim.to, progress);
      const color = prim.color || '#D97706';
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(prim.from.x, prim.from.y);
      ctx.lineTo(end.x, end.y);
      ctx.stroke();
      if (progress > 0.85) {
        const angle = Math.atan2(prim.to.y - prim.from.y, prim.to.x - prim.from.x);
        const head = 8;
        ctx.beginPath();
        ctx.moveTo(prim.to.x, prim.to.y);
        ctx.lineTo(prim.to.x - head * Math.cos(angle - 0.4), prim.to.y - head * Math.sin(angle - 0.4));
        ctx.lineTo(prim.to.x - head * Math.cos(angle + 0.4), prim.to.y - head * Math.sin(angle + 0.4));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
  }
  ctx.restore();
}

// ============================================================================
// User Stroke Renderer (Handles Freehand Smoothing, GB Dashes, Wave Lines & Eraser)
// ============================================================================

function drawWaveSegment(ctx: CanvasRenderingContext2D, p0: Point2D, p1: Point2D) {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const wavelength = 18;
  const amp = 2.6;
  const steps = Math.max(8, Math.ceil(len / 3));

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const dist = t * len;
    // Smoothly taper amplitude at endpoints for clean drafting look
    const env = Math.sin(Math.PI * Math.min(1, Math.max(0, t)));
    const wave = Math.sin((dist / wavelength) * Math.PI * 2) * amp * Math.min(1, env * 4);
    const x = p0.x + ux * dist + nx * wave;
    const y = p0.y + uy * dist + ny * wave;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
}

function getDashForStrokePreset(preset: StrokeEntity['preset']): number[] {
  switch (preset) {
    case 'thin-dashed':
      return [9, 4.5];
    case 'thin-chain':
      return [18, 4, 2.5, 4];
    default:
      return [];
  }
}

export function drawUserStroke(ctx: CanvasRenderingContext2D, stroke: StrokeEntity): void {
  if (stroke.points.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (stroke.kind === 'eraser-pixel') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = stroke.width;
    ctx.setLineDash([]);
    drawSmoothPath(ctx, stroke.points);
    ctx.restore();
    return;
  }

  ctx.strokeStyle = stroke.color;
  ctx.lineWidth = stroke.width;
  ctx.setLineDash(getDashForStrokePreset(stroke.preset));

  if (stroke.kind === 'point') {
    const p = stroke.points[0];
    const r = Math.max(3.0, Math.min(4.6, stroke.width * 1.35));
    const arm = r + 3.2;
    ctx.setLineDash([]);
    // Subtle white halo keeps marked drafting points legible even right on top of thick lines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(p.x, p.y, r + 1.4, 0, Math.PI * 2);
    ctx.fill();

    // Precision drafting crosshair ticks
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(p.x - arm, p.y);
    ctx.lineTo(p.x + arm, p.y);
    ctx.moveTo(p.x, p.y - arm);
    ctx.lineTo(p.x, p.y + arm);
    ctx.stroke();

    // Crisp solid core dot
    ctx.fillStyle = stroke.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (stroke.kind === 'freehand') {
    drawSmoothPath(ctx, stroke.points);
  } else if (stroke.kind === 'line' && stroke.points.length >= 2) {
    if (stroke.preset === 'wave') {
      ctx.setLineDash([]);
      drawWaveSegment(ctx, stroke.points[0], stroke.points[1]);
    } else {
      ctx.beginPath();
      ctx.moveTo(stroke.points[0].x, stroke.points[0].y);
      ctx.lineTo(stroke.points[1].x, stroke.points[1].y);
      ctx.stroke();
    }
  } else if (stroke.kind === 'circle' && stroke.points.length >= 2) {
    const c = stroke.points[0];
    const r = stroke.radius ?? dist2(c, stroke.points[1]);
    if (r > 0.5) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (stroke.kind === 'arc' && stroke.points.length >= 2) {
    const c = stroke.points[0];
    const r = stroke.radius ?? dist2(c, stroke.points[1]);
    const sa = stroke.startAngle ?? 0;
    const ea = stroke.endAngle ?? Math.PI * 2;
    if (r > 0.5) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, sa, ea, Boolean(stroke.counterclockwise));
      ctx.stroke();
    }
  }

  ctx.restore();
}

function drawSmoothPath(ctx: CanvasRenderingContext2D, pts: Point2D[]) {
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle as string;
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const midX = (pts[i].x + pts[i + 1].x) / 2;
      const midY = (pts[i].y + pts[i + 1].y) / 2;
      ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    const last = pts[pts.length - 1];
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
}

/**
 * Draws the engineering drafting paper background + optional 5mm grid or dot matrix.
 */
export function drawDraftingPaper(
  ctx: CanvasRenderingContext2D,
  worldW: number,
  worldH: number,
  paperStyle: PaperStyle,
  gridStyle: 'grid5mm' | 'dots' | 'blank'
): void {
  const bg = getPaperBackgroundColor(paperStyle);
  ctx.save();
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, worldW, worldH);

  // Clean outer drafting frame border
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(0.75, 0.75, worldW - 1.5, worldH - 1.5);

  if (gridStyle === 'grid5mm') {
    const minorStep = 20; // 5mm equivalent
    const majorStep = 100; // 25mm major line
    ctx.beginPath();
    ctx.strokeStyle = paperStyle === 'cream' ? 'rgba(148, 138, 118, 0.16)' : 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 0.75;
    for (let x = minorStep; x < worldW; x += minorStep) {
      if (x % majorStep === 0) continue;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldH);
    }
    for (let y = minorStep; y < worldH; y += minorStep) {
      if (y % majorStep === 0) continue;
      ctx.moveTo(0, y);
      ctx.lineTo(worldW, y);
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.strokeStyle = paperStyle === 'cream' ? 'rgba(148, 138, 118, 0.28)' : 'rgba(148, 163, 184, 0.32)';
    ctx.lineWidth = 1;
    for (let x = majorStep; x < worldW; x += majorStep) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, worldH);
    }
    for (let y = majorStep; y < worldH; y += majorStep) {
      ctx.moveTo(0, y);
      ctx.lineTo(worldW, y);
    }
    ctx.stroke();
  } else if (gridStyle === 'dots') {
    const step = 20;
    ctx.fillStyle = paperStyle === 'cream' ? 'rgba(120, 113, 98, 0.32)' : 'rgba(148, 163, 184, 0.42)';
    for (let y = step; y < worldH; y += step) {
      for (let x = step; x < worldW; x += step) {
        ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    }
  }
  ctx.restore();
}
