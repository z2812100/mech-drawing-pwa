import { drawAnswer } from './pageGeometry';
import {
  GridStyle,
  ImageAlignment,
  MaskRect,
  PaperStyle,
  ProblemRecord,
  StrokeEntity,
  VectorScene,
} from '../types';
import {
  drawDraftingPaper,
  drawUserStroke,
  drawVectorPrimitive,
  getPaperBackgroundColor,
} from './vectorRenderer';

export interface ExportCompositeOptions {
  problem: ProblemRecord;
  paperStyle: PaperStyle;
  gridStyle: GridStyle;
  strokes: StrokeEntity[];
  masks: MaskRect[];
  includeAnswer: boolean;
  answerOpacity?: number;
  vectorScene?: VectorScene | null;
  activeStepIndex?: number;
  baseImage?: HTMLImageElement | null;
  answerImage?: HTMLImageElement | null;
  alignment?: ImageAlignment;
}

export function exportCompositePng(opts: ExportCompositeOptions): void {
  const {
    problem,
    paperStyle,
    gridStyle,
    strokes,
    masks,
    includeAnswer,
    answerOpacity = 0.85,
    vectorScene,
    activeStepIndex,
    baseImage,
    answerImage,
    alignment,
  } = opts;

  const scale = 2; // High-resolution 2x export for sharp inspection / AI grading
  const worldW = problem.worldWidth;
  const worldH = problem.worldHeight;
  const paperBg = getPaperBackgroundColor(paperStyle);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.round(worldW * scale);
  outCanvas.height = Math.round(worldH * scale);
  const ctx = outCanvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(scale, scale);

  // 1. Paper + Grid
  drawDraftingPaper(ctx, worldW, worldH, paperStyle, gridStyle);

  // 2. Base layer
  if (problem.mode === 'vector' && vectorScene) {
    for (const prim of vectorScene.basePrimitives) {
      drawVectorPrimitive(ctx, prim, paperBg, 1);
    }
  } else if (problem.mode === 'image' && baseImage) {
    ctx.drawImage(baseImage, 0, 0, worldW, worldH);
  }

  // 3. White manual masks (if not hidden by answer)
  if (masks.length > 0 && !includeAnswer) {
    ctx.save();
    ctx.fillStyle = paperBg;
    for (const m of masks) {
      ctx.fillRect(m.x, m.y, m.width, m.height);
    }
    ctx.restore();
  }

  // 4. Optional Answer / Step Animation Layer
  if (includeAnswer) {
    ctx.save();
    ctx.globalAlpha = answerOpacity;
    if (problem.mode === 'vector' && vectorScene) {
      const lastStep =
        activeStepIndex !== undefined
          ? Math.min(activeStepIndex, vectorScene.steps.length - 1)
          : vectorScene.steps.length - 1;
      for (let i = 0; i <= lastStep; i++) {
        for (const prim of vectorScene.steps[i].primitives) {
          drawVectorPrimitive(ctx, prim, paperBg, 1);
        }
      }
    } else if (problem.mode === 'image' && answerImage) {
      const align = alignment || problem.answerAlignment;
      ctx.save();
      ctx.translate(worldW / 2 + align.offsetX, worldH / 2 + align.offsetY);
      ctx.rotate((align.rotationDeg * Math.PI) / 180);
      ctx.scale(align.scale, align.scale);
      drawAnswer(
        ctx,
        answerImage,
        worldW,
        worldH,
        Boolean(problem.originalImageKey || problem.isBuiltin)
      );
      ctx.restore();
    }
    ctx.restore();
  }

  ctx.restore();

  // 5. User strokes rendered onto isolated offscreen canvas so pixel-eraser only erases user ink
  if (strokes.length > 0) {
    const inkCanvas = document.createElement('canvas');
    inkCanvas.width = outCanvas.width;
    inkCanvas.height = outCanvas.height;
    const inkCtx = inkCanvas.getContext('2d');
    if (inkCtx) {
      inkCtx.scale(scale, scale);
      for (const stroke of strokes) {
        drawUserStroke(inkCtx, stroke);
      }
      ctx.drawImage(inkCanvas, 0, 0);
    }
  }

  // Watermark footer in corner for clean AI-grading context
  ctx.save();
  ctx.scale(scale, scale);
  ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillStyle = 'rgba(100, 116, 139, 0.7)';
  ctx.fillText(
    `机械制图刷题导出 · ${problem.title}${includeAnswer ? '（含参考答案）' : '（题面+作图）'}`,
    16,
    worldH - 12
  );
  ctx.restore();

  // Trigger download
  const safeName = problem.title.replace(/[\\/:*?"<>|]/g, '_');
  const suffix = includeAnswer ? '_含答案对比' : '_作图批改';
  const link = document.createElement('a');
  link.download = `${safeName}${suffix}.png`;
  link.href = outCanvas.toDataURL('image/png');
  link.click();
}
