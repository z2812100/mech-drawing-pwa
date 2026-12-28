import { CompassState, Point2D } from '../types';
import { dist2 } from '../geometry/math';
import { WORLD_UNITS_PER_MM } from './rulerGeometry';

export const MIN_COMPASS_RADIUS = 12;  // 3 mm
export const MAX_COMPASS_RADIUS = 460; // 115 mm

export interface CompassWorldPoints {
  needle: Point2D;
  tip: Point2D;
  hinge: Point2D;
  topHandle: Point2D;
}

export function getCompassWorldPoints(compass: CompassState): CompassWorldPoints {
  const rad = (compass.legAngleDeg * Math.PI) / 180;
  const needle: Point2D = { x: compass.cx, y: compass.cy };
  const tip: Point2D = {
    x: compass.cx + Math.cos(rad) * compass.radius,
    y: compass.cy + Math.sin(rad) * compass.radius,
  };

  // V-shaped legs rising "up" perpendicular to the needle->tip baseline (keeps upright feel)
  const midX = (needle.x + tip.x) / 2;
  const midY = (needle.y + tip.y) / 2;
  const dx = tip.x - needle.x;
  const dy = tip.y - needle.y;
  const len = Math.hypot(dx, dy) || 1;
  // Normal pointing generally upward (-Y) on screen so the compass stands ergonomically above the baseline
  let nx = -dy / len;
  let ny = dx / len;
  if (ny > 0.15) {
    nx = -nx;
    ny = -ny;
  }

  const legHeight = Math.max(78, Math.min(145, 72 + compass.radius * 0.32));
  const hinge: Point2D = {
    x: midX + nx * legHeight,
    y: midY + ny * legHeight,
  };
  const topHandle: Point2D = {
    x: hinge.x + nx * 24,
    y: hinge.y + ny * 24,
  };

  return { needle, tip, hinge, topHandle };
}

/**
 * Hand-touch hit-testing for the physical Compass/Divider:
 * - 'handle': grabs the top knurled knob / hinge -> rigidly carries the whole compass (宽相等 transfer, span locked!)
 * - 'needle': grabs the steel needle foot -> pins center precisely (keeps span unchanged!)
 * - 'tip': grabs the pencil lead foot -> opens/closes span to measure distance or set radius (blocked if radiusLocked!)
 */
export function hitTestCompassForHand(
  compass: CompassState,
  worldPt: Point2D,
  zoom: number
): 'handle' | 'needle' | 'tip' | null {
  if (!compass.visible) return null;
  const pts = getCompassWorldPoints(compass);
  const grabR = Math.max(20, 26 / zoom);

  if (dist2(worldPt, pts.topHandle) <= grabR || dist2(worldPt, pts.hinge) <= grabR) {
    return 'handle';
  }
  if (dist2(worldPt, pts.tip) <= grabR) {
    return 'tip';
  }
  if (dist2(worldPt, pts.needle) <= grabR) {
    return 'needle';
  }
  return null;
}

/**
 * Checks if Apple Pencil touched down near the compass pencil lead or along its exact radius ring
 * to begin sweeping a physical compass arc/circle.
 */
export function hitTestCompassForPen(
  compass: CompassState,
  worldPt: Point2D,
  zoom: number
): { startAngleRad: number; startPoint: Point2D } | null {
  if (!compass.visible) return null;
  const pts = getCompassWorldPoints(compass);
  const tipTol = Math.max(20, 28 / zoom);
  const ringTol = Math.max(12, 16 / zoom);

  const dTip = dist2(worldPt, pts.tip);
  const dCenter = dist2(worldPt, pts.needle);
  const nearRing = Math.abs(dCenter - compass.radius) <= ringTol;

  if (dTip <= tipTol || nearRing) {
    const startAngleRad = Math.atan2(worldPt.y - compass.cy, worldPt.x - compass.cx);
    return {
      startAngleRad,
      startPoint: {
        x: compass.cx + Math.cos(startAngleRad) * compass.radius,
        y: compass.cy + Math.sin(startAngleRad) * compass.radius,
      },
    };
  }
  return null;
}

/**
 * Renders the physical machined-steel Drafting Compass & Divider.
 * In `examSimMode`, hides digital millimeter radius numbers so students measure
 * directly off the drawing (宽相等) or off the physical ruler's real graduation ticks!
 */
export function drawDraftingCompass(
  ctx: CanvasRenderingContext2D,
  compass: CompassState,
  zoom: number,
  isSweeping: boolean,
  examSimMode: boolean
): void {
  if (!compass.visible) return;
  const pts = getCompassWorldPoints(compass);

  ctx.save();

  // 1. Very subtle ghost trajectory circle (shows exact sweep path before ink touches paper)
  ctx.save();
  ctx.strokeStyle = isSweeping ? 'rgba(15, 76, 129, 0.45)' : 'rgba(100, 116, 139, 0.22)';
  ctx.lineWidth = (isSweeping ? 1.4 : 1.0) / zoom;
  ctx.setLineDash([5 / zoom, 5 / zoom]);
  ctx.beginPath();
  ctx.arc(compass.cx, compass.cy, compass.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 2. Drop shadow for physical depth
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = 10 / zoom;
  ctx.shadowOffsetY = 4 / zoom;

  // Steel V-legs (needle leg & pencil leg)
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4.2 / zoom;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts.needle.x, pts.needle.y);
  ctx.lineTo(pts.hinge.x, pts.hinge.y);
  ctx.lineTo(pts.tip.x, pts.tip.y);
  ctx.stroke();

  // Metallic highlight along inner spine
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.4 / zoom;
  ctx.beginPath();
  ctx.moveTo(pts.needle.x, pts.needle.y);
  ctx.lineTo(pts.hinge.x, pts.hinge.y);
  ctx.lineTo(pts.tip.x, pts.tip.y);
  ctx.stroke();

  // Center adjustment crossbar (screw spindle)
  const midNeedle = {
    x: pts.hinge.x + (pts.needle.x - pts.hinge.x) * 0.48,
    y: pts.hinge.y + (pts.needle.y - pts.hinge.y) * 0.48,
  };
  const midTip = {
    x: pts.hinge.x + (pts.tip.x - pts.hinge.x) * 0.48,
    y: pts.hinge.y + (pts.tip.y - pts.hinge.y) * 0.48,
  };
  ctx.strokeStyle = compass.radiusLocked ? '#D97706' : '#64748B';
  ctx.lineWidth = 2.0 / zoom;
  ctx.beginPath();
  ctx.moveTo(midNeedle.x, midNeedle.y);
  ctx.lineTo(midTip.x, midTip.y);
  ctx.stroke();

  // Top knurled handle stem
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 4.8 / zoom;
  ctx.beginPath();
  ctx.moveTo(pts.hinge.x, pts.hinge.y);
  ctx.lineTo(pts.topHandle.x, pts.topHandle.y);
  ctx.stroke();
  ctx.restore();

  // 3. Top Carry Handle Grab Ring (translucent halo for easy finger pick-up!)
  ctx.save();
  const handleR = Math.max(10, 12 / zoom);
  ctx.fillStyle = compass.radiusLocked ? 'rgba(217, 119, 6, 0.92)' : 'rgba(15, 76, 129, 0.9)';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2 / zoom;
  ctx.beginPath();
  ctx.arc(pts.topHandle.x, pts.topHandle.y, handleR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tiny label beside handle
  ctx.font = `600 ${Math.max(10, 11 / zoom)}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'center';
  const handleLabel = compass.radiusLocked ? '已锁距 · 拖柄搬运' : '拖柄搬运';
  ctx.fillText(handleLabel, pts.topHandle.x, pts.topHandle.y - handleR - 6 / zoom);
  ctx.restore();

  // 4. Steel Needle Point (Center Pin) with ultra-precise alignment crosshair
  ctx.save();
  const pinR = Math.max(11, 14 / zoom);
  ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
  ctx.strokeStyle = 'rgba(220, 38, 38, 0.78)';
  ctx.lineWidth = 1.4 / zoom;
  ctx.beginPath();
  ctx.arc(pts.needle.x, pts.needle.y, pinR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Exact needle pin crosshair
  const cs = 7 / zoom;
  ctx.strokeStyle = '#DC2626';
  ctx.lineWidth = 1.4 / zoom;
  ctx.beginPath();
  ctx.moveTo(pts.needle.x - cs, pts.needle.y);
  ctx.lineTo(pts.needle.x + cs, pts.needle.y);
  ctx.moveTo(pts.needle.x, pts.needle.y - cs);
  ctx.lineTo(pts.needle.x, pts.needle.y + cs);
  ctx.stroke();

  ctx.fillStyle = '#DC2626';
  ctx.beginPath();
  ctx.arc(pts.needle.x, pts.needle.y, 2.2 / zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5. Pencil Lead Point (Tip Foot)
  ctx.save();
  const tipR = Math.max(11, 14 / zoom);
  ctx.fillStyle = isSweeping
    ? 'rgba(15, 76, 129, 0.25)'
    : compass.radiusLocked
    ? 'rgba(217, 119, 6, 0.14)'
    : 'rgba(15, 76, 129, 0.14)';
  ctx.strokeStyle = compass.radiusLocked ? '#D97706' : '#0F4C81';
  ctx.lineWidth = 1.6 / zoom;
  ctx.beginPath();
  ctx.arc(pts.tip.x, pts.tip.y, tipR, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.arc(pts.tip.x, pts.tip.y, 2.6 / zoom, 0, Math.PI * 2);
  ctx.fill();

  // Only show numeric R in Assist Mode (never in Exam-Sim Mode!)
  if (!examSimMode) {
    const rMm = (compass.radius / WORLD_UNITS_PER_MM).toFixed(1);
    ctx.font = `700 ${Math.max(10, 11 / zoom)}px "SF Mono", ui-monospace, monospace`;
    ctx.fillStyle = '#0F4C81';
    ctx.textAlign = 'left';
    ctx.fillText(`R=${rMm}mm`, pts.tip.x + tipR + 4 / zoom, pts.tip.y + 4 / zoom);
  }
  ctx.restore();

  ctx.restore();
}
