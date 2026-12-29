export type ExamCategoryId = 'q1' | 'q2' | 'q3' | 'q4' | 'q5' | 'q6' | 'q7' | 'q8';

export type MasteryStatus = 'unstarted' | 'review' | 'mastered';

export type LinePresetId =
  | 'thick-solid'
  | 'thin-solid'
  | 'thin-dashed'
  | 'thin-chain'
  | 'wave'
  | 'red-note';

export type ToolMode =
  | 'freehand'
  | 'point'
  | 'line'
  | 'circle'
  | 'arc'
  | 'pan'
  | 'eraser-stroke'
  | 'eraser-pixel'
  | 'mask';

export type PaperStyle = 'white' | 'cream';
export type GridStyle = 'grid5mm' | 'dots' | 'blank';
export type PracticeRealism = 'exam-sim' | 'assist';

export type RulerShape = 'straightedge' | 'triangle-45' | 'triangle-3060';

export interface RulerState {
  visible: boolean;
  shape: RulerShape;
  x: number;        // center X in world coordinates
  y: number;        // center Y in world coordinates
  angleDeg: number; // rotation angle in degrees (-180..180, 0 = horizontal)
  /** 靠山尺（推平行线）：锁定后尺子只能沿固定靠山轨道平推，角度纹丝不动 */
  railLocked: boolean;
  /** 三角板靠山贴合边索引（0=底边, 1=斜边, 2=竖边）；直尺固定为垂直推轨 */
  railEdgeIndex: number;
  railOriginX: number;
  railOriginY: number;
  railSlideAngleDeg: number;
}

export interface CompassState {
  visible: boolean;
  cx: number;           // 钢针圆心 X（世界坐标）
  cy: number;           // 钢针圆心 Y（世界坐标）
  radius: number;       // 两脚张距（世界坐标，4px = 1mm）
  legAngleDeg: number;  // 铅芯脚当前朝向角
  radiusLocked: boolean;// 锁紧调节螺母（搬运“宽相等”时防误碰走样）
}

export interface Point2D {
  x: number;
  y: number;
}

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export type StrokeKind = 'freehand' | 'point' | 'line' | 'circle' | 'arc' | 'eraser-pixel';

export interface StrokeEntity {
  id: string;
  kind: StrokeKind;
  preset: LinePresetId | 'eraser-pixel';
  color: string;
  width: number;
  points: Point2D[];
  radius?: number;
  startAngle?: number;
  endAngle?: number;
  counterclockwise?: boolean;
}

export interface MaskRect {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageAlignment {
  offsetX: number;
  offsetY: number;
  scale: number;
  rotationDeg: number;
}

export type FilterTargetColor = 'red' | 'blue' | 'all-color';

export interface FilterSettings {
  enabled: boolean;
  targetColor: FilterTargetColor;
  sensitivity: number; // 0..100
  dilation: number; // 0..3 px
  bridgeBlackLines?: boolean; // auto-repair black lines crossed/overwritten by colored answer lines
}

export type VectorSceneId = 'q1-a' | 'q1-b' | 'q2-a' | 'q2-b' | 'q3-a';
export type Q3Variant = 'solid-solid' | 'hole-solid' | 'hole-hole';

export type ProblemMode = 'vector' | 'image' | 'blank-sheet';

export interface ProblemRecord {
  id: string;
  categoryId: ExamCategoryId;
  title: string;
  sourcePage: string;
  mode: ProblemMode;
  isBuiltin: boolean;
  vectorSceneId?: VectorSceneId;
  worldWidth: number;
  worldHeight: number;
  baseImageKey?: string;
  answerImageKey?: string;
  originalImageKey?: string;
  baseImageUrl?: string;
  answerImageUrl?: string;
  filterSettings?: FilterSettings;
  answerAlignment: ImageAlignment;
  createdAt: number;
  updatedAt: number;
}

export interface ProblemWorkspaceData {
  problemId: string;
  strokes: StrokeEntity[];
  masks: MaskRect[];
  updatedAt: number;
}

export type VectorLineRole =
  | 'axis'
  | 'centerline'
  | 'visible'
  | 'hidden'
  | 'construction'
  | 'aux-plane'
  | 'answer-visible'
  | 'answer-hidden'
  | 'ghost-highlight'
  | 'erase-gap';

export type VectorPrimitive =
  | {
      kind: 'segment';
      p1: Point2D;
      p2: Point2D;
      role: VectorLineRole;
      color?: string;
      width?: number;
    }
  | {
      kind: 'polyline';
      points: Point2D[];
      closed?: boolean;
      role: VectorLineRole;
      color?: string;
      width?: number;
    }
  | {
      kind: 'circle';
      center: Point2D;
      radius: number;
      startAngle?: number;
      endAngle?: number;
      role: VectorLineRole;
      color?: string;
      width?: number;
    }
  | {
      kind: 'point';
      p: Point2D;
      label?: string;
      labelOffset?: Point2D;
      color?: string;
      radius?: number;
      hollow?: boolean;
    }
  | {
      kind: 'label';
      p: Point2D;
      text: string;
      color?: string;
      fontSize?: number;
      align?: CanvasTextAlign;
    }
  | {
      kind: 'arrow';
      from: Point2D;
      to: Point2D;
      color?: string;
    };

export interface VectorStep {
  id: string;
  title: string;
  theorem: string;
  explanation: string;
  primitives: VectorPrimitive[];
  transientPrimitives?: VectorPrimitive[];
}

export interface VectorScene {
  id: VectorSceneId;
  title: string;
  subtitle: string;
  worldWidth: number;
  worldHeight: number;
  origin: Point2D;
  basePrimitives: VectorPrimitive[];
  steps: VectorStep[];
  verificationMeta: Record<string, unknown>;
}

export interface LayerConfig {
  showBase: boolean;
  baseOpacity: number;
  showUser: boolean;
  userOpacity: number;
  showAnswer: boolean;
  answerOpacity: number;
  showMasks: boolean;
}

export interface CheatsheetItem {
  id: string;
  title: string;
  detail: string;
}

export interface FastenerProportionRow {
  part: string;
  feature: string;
  formula: string;
  note?: string;
}

export interface ExamCategoryConfig {
  id: ExamCategoryId;
  index: number;
  shortName: string;
  title: string;
  textbookRef: string;
  recommendedMode: 'Mode A 矢量动图 + 真题图' | 'Mode B 真题导入 + 遮罩叠合' | 'Mode B 模板/参考卡 + 自由画板';
  checklist: CheatsheetItem[];
  hasFastenerTable?: boolean;
}

export interface AppPreferences {
  examDate: string; // YYYY-MM-DD, default 2027-01-05
  practiceRealism: PracticeRealism;
  pencilOnly: boolean;
  paperStyle: PaperStyle;
  gridStyle: GridStyle;
  baseLineWidth: number; // default 2.6
  angleSnap: boolean;
  rulerAngleSnap: boolean;
  pointSnap: boolean;
  showCrosshair: boolean;
  waveColor: '#334155' | '#DC2626';
  eraserPixelRadius: number;
  masteryMap: Record<string, MasteryStatus>;
  checkedCheatsheetIds: Record<string, boolean>;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  preferences: AppPreferences;
  problems: ProblemRecord[];
  workspaces: ProblemWorkspaceData[];
  images: Record<string, string>; // key -> dataURL
}
