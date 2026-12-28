import React, { useState } from 'react';
import {
  Circle,
  Compass,
  Crosshair,
  Eraser,
  Grid,
  Hand,
  Magnet,
  Maximize,
  Minus,
  Pencil,
  PlusCircle,
  Redo2,
  Ruler,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { GridStyle, LinePresetId, PaperStyle, ToolMode } from '../types';

interface DrawingPaletteProps {
  toolMode: ToolMode;
  linePreset: LinePresetId;
  waveColor: '#334155' | '#DC2626';
  examSimMode: boolean;
  angleSnap: boolean;
  pointSnap: boolean;
  rulerVisible: boolean;
  compassVisible: boolean;
  showCrosshair: boolean;
  paperStyle: PaperStyle;
  gridStyle: GridStyle;
  baseLineWidth: number;
  eraserPixelRadius: number;
  canUndo: boolean;
  canRedo: boolean;
  showMaskTool: boolean;
  onSelectTool: (tool: ToolMode) => void;
  onSelectPreset: (preset: LinePresetId) => void;
  onToggleWaveColor: () => void;
  onToggleAngleSnap: () => void;
  onTogglePointSnap: () => void;
  onToggleRuler: () => void;
  onToggleCompass: () => void;
  onToggleCrosshair: () => void;
  onChangePaperStyle: (style: PaperStyle) => void;
  onChangeGridStyle: (style: GridStyle) => void;
  onChangeBaseLineWidth: (w: number) => void;
  onChangeEraserRadius: (r: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onFitScreen: () => void;
  onClearStrokes: () => void;
}

const PRESET_LIST: Array<{
  id: LinePresetId;
  label: string;
  sub: string;
  renderSvg: (waveColor: string) => React.ReactNode;
}> = [
  {
    id: 'thick-solid',
    label: '粗实线',
    sub: 'd 可见轮廓',
    renderSvg: () => (
      <svg viewBox="0 0 36 12" className="w-8 h-3">
        <line x1="2" y1="6" x2="34" y2="6" stroke="#111827" strokeWidth="3.2" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'thin-solid',
    label: '细实线',
    sub: '0.5d 辅助/过渡',
    renderSvg: () => (
      <svg viewBox="0 0 36 12" className="w-8 h-3">
        <line x1="2" y1="6" x2="34" y2="6" stroke="#334155" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    id: 'thin-dashed',
    label: '细虚线',
    sub: '0.5d 不可见',
    renderSvg: () => (
      <svg viewBox="0 0 36 12" className="w-8 h-3">
        <line x1="2" y1="6" x2="34" y2="6" stroke="#1E293B" strokeWidth="1.5" strokeDasharray="6 3" />
      </svg>
    ),
  },
  {
    id: 'thin-chain',
    label: '细点画线',
    sub: '轴线/对称线',
    renderSvg: () => (
      <svg viewBox="0 0 36 12" className="w-8 h-3">
        <line x1="2" y1="6" x2="34" y2="6" stroke="#1E293B" strokeWidth="1.4" strokeDasharray="10 2.5 2 2.5" />
      </svg>
    ),
  },
  {
    id: 'wave',
    label: '波浪线',
    sub: '局部剖分界',
    renderSvg: (waveColor) => (
      <svg viewBox="0 0 36 12" className="w-8 h-3">
        <path
          d="M2 6 Q6 2, 10 6 T18 6 T26 6 T34 6"
          fill="none"
          stroke={waveColor}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    id: 'red-note',
    label: '批注红笔',
    sub: '错题订正',
    renderSvg: () => (
      <svg viewBox="0 0 36 12" className="w-8 h-3">
        <line x1="2" y1="6" x2="34" y2="6" stroke="#DC2626" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    ),
  },
];

export const DrawingPalette: React.FC<DrawingPaletteProps> = ({
  toolMode,
  linePreset,
  waveColor,
  examSimMode,
  angleSnap,
  pointSnap,
  rulerVisible,
  compassVisible,
  showCrosshair,
  paperStyle,
  gridStyle,
  baseLineWidth,
  eraserPixelRadius,
  canUndo,
  canRedo,
  showMaskTool,
  onSelectTool,
  onSelectPreset,
  onToggleWaveColor,
  onToggleAngleSnap,
  onTogglePointSnap,
  onToggleRuler,
  onToggleCompass,
  onToggleCrosshair,
  onChangePaperStyle,
  onChangeGridStyle,
  onChangeBaseLineWidth,
  onChangeEraserRadius,
  onUndo,
  onRedo,
  onFitScreen,
  onClearStrokes,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [paperMenuOpen, setPaperMenuOpen] = useState(false);

  const isEraser = toolMode === 'eraser-stroke' || toolMode === 'eraser-pixel';

  const handleClearClick = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      window.setTimeout(() => setConfirmClear(false), 2600);
      return;
    }
    setConfirmClear(false);
    onClearStrokes();
  };

  return (
    <aside className="w-[62px] sm:w-[68px] shrink-0 bg-white border-r border-slate-200 flex flex-col items-center py-2 gap-1.5 overflow-y-auto z-20 select-none">
      {/* Section 1: GB/T §1-1 Line Presets */}
      <div className="text-[10px] font-bold text-slate-400 tracking-wider">国标线型</div>
      <div className="flex flex-col gap-1 w-full px-1.5">
        {PRESET_LIST.map((item) => {
          const active = linePreset === item.id && !isEraser && toolMode !== 'pan' && toolMode !== 'mask';
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectPreset(item.id);
                if (isEraser || toolMode === 'pan' || toolMode === 'mask') {
                  onSelectTool(examSimMode || item.id === 'wave' ? 'freehand' : 'line');
                }
              }}
              className={`relative w-full min-h-[42px] rounded-xl border flex flex-col items-center justify-center px-1 py-1 transition active:scale-95 ${
                active
                  ? 'bg-sky-50 border-[#0F4C81] text-[#0F4C81] shadow-sm'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
              title={`${item.label}（${item.sub}）`}
            >
              {item.renderSvg(waveColor)}
              <span className="text-[10px] font-medium leading-tight mt-0.5">{item.label}</span>
              {item.id === 'wave' && active && (
                <span
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleWaveColor();
                  }}
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full border border-white shadow cursor-pointer"
                  style={{ backgroundColor: waveColor }}
                  title="切换波浪线颜色（深灰/红色）"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="w-8 h-px bg-slate-200 my-0.5" />

      {/* Section 2: Drafting Tools (Exam-Sim shows real Pencil + Eraser only; Assist unlocks digital shortcuts) */}
      <div className="text-[10px] font-bold text-slate-400 tracking-wider">
        {examSimMode ? '笔/橡皮' : '制图工具'}
      </div>
      <div className="flex flex-col gap-1 w-full px-1.5">
        <ToolButton
          active={toolMode === 'freehand'}
          onClick={() => onSelectTool('freehand')}
          icon={<Pencil className="w-4 h-4" />}
          label={examSimMode ? '铅笔' : '画笔'}
          title="铅笔运笔：贴尺轻点直接打点、拖动拉直线，贴圆规笔脚扫圆弧，空白处自由绘"
        />
        <ToolButton
          active={toolMode === 'point'}
          onClick={() => onSelectTool('point')}
          icon={<PlusCircle className="w-4 h-4" />}
          label="打点"
          title="精准打点工具：可在尺边刻度上直接定点、微调对准后抬笔落点，自动微吸附交点与端点"
        />
        {!examSimMode && (
          <>
            <ToolButton
              active={toolMode === 'line'}
              onClick={() => onSelectTool('line')}
              icon={<Minus className="w-4 h-4 -rotate-45" />}
              label="直线"
              title="快捷直线段工具（仅辅助模式）"
            />
            <ToolButton
              active={toolMode === 'circle'}
              onClick={() => onSelectTool('circle')}
              icon={<Circle className="w-4 h-4" />}
              label="整圆"
              title="快捷整圆工具（仅辅助模式）"
            />
            <ToolButton
              active={toolMode === 'arc'}
              onClick={() => onSelectTool('arc')}
              icon={<Compass className="w-4 h-4" />}
              label="圆弧"
              title="快捷两步圆弧工具（仅辅助模式）"
            />
          </>
        )}
        <ToolButton
          active={toolMode === 'eraser-pixel'}
          onClick={() => onSelectTool('eraser-pixel')}
          icon={<Eraser className="w-4 h-4 text-red-600" />}
          label="橡皮"
          title="局部橡皮擦（还原真实橡皮局部擦改，仅擦用户画迹，保留底图）"
        />
        <ToolButton
          active={toolMode === 'eraser-stroke'}
          onClick={() => onSelectTool('eraser-stroke')}
          icon={<Eraser className="w-4 h-4" />}
          label="整笔擦"
          title="整笔橡皮擦：轻触删整条线"
        />
        {showMaskTool && (
          <ToolButton
            active={toolMode === 'mask'}
            onClick={() => onSelectTool('mask')}
            icon={<Square className="w-4 h-4" />}
            label="白框"
            title="矩形白框遮罩（遮盖手绘黑线答案区域）"
          />
        )}
        <ToolButton
          active={toolMode === 'pan'}
          onClick={() => onSelectTool('pan')}
          icon={<Hand className="w-4 h-4" />}
          label="漫游"
          title="平移/缩放画布（也可随时双指捏合缩放）"
        />
      </div>

      <div className="w-8 h-px bg-slate-200 my-0.5" />

      {/* Section 3: Real Physical Drafting Kit + Paper Settings */}
      <div className="text-[10px] font-bold text-slate-400 tracking-wider">尺规套件</div>
      <div className="flex flex-col gap-1 w-full px-1.5">
        <ToolButton
          active={rulerVisible}
          onClick={onToggleRuler}
          icon={<Ruler className="w-4 h-4" />}
          label="物理尺"
          title="20cm真实刻度尺 / 45°与30°60°三角板（含靠山推平行线，仅手指移转）"
        />
        <ToolButton
          active={compassVisible}
          onClick={onToggleCompass}
          icon={<Compass className="w-4 h-4" />}
          label="圆规"
          title="物理圆规/分规：画圆、截弧、锁距搬运“宽相等”（仅手指搬运，Pencil 扫弧）"
        />
        <ToolButton
          active={pointSnap}
          onClick={onTogglePointSnap}
          icon={<Magnet className="w-4 h-4" />}
          label="微吸附"
          title="轻度手感微吸附：尺子摆 0°/45°/90° 防手抖偏歪，尺边/笔尖/圆规轻吸已打点与交点"
        />
        {!examSimMode && (
          <>
            <ToolButton
              active={angleSnap}
              onClick={onToggleAngleSnap}
              icon={<SlidersHorizontal className="w-4 h-4" />}
              label="角吸附"
              title="角度吸附（仅辅助模式）"
            />
            <ToolButton
              active={showCrosshair}
              onClick={onToggleCrosshair}
              icon={<Crosshair className="w-4 h-4" />}
              label="对正线"
              title="“长对正 / 高平齐”贯通追踪十字准星（仅辅助模式）"
            />
          </>
        )}
        <button
          type="button"
          onClick={() => setPaperMenuOpen((v) => !v)}
          className={`w-full min-h-[40px] rounded-xl border flex flex-col items-center justify-center py-1 transition active:scale-95 ${
            paperMenuOpen
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
          }`}
          title="图纸样式、网格与基础线宽 d 设置"
        >
          <Grid className="w-4 h-4" />
          <span className="text-[10px] font-medium mt-0.5">纸张/d</span>
        </button>
      </div>

      <div className="w-8 h-px bg-slate-200 my-0.5" />

      {/* Section 4: History & View */}
      <div className="flex flex-col gap-1 w-full px-1.5 pb-2">
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="h-10 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-35 flex items-center justify-center text-slate-700 active:scale-95"
            title="撤销"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="h-10 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-35 flex items-center justify-center text-slate-700 active:scale-95"
            title="重做"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>
        <ToolButton
          active={false}
          onClick={onFitScreen}
          icon={<Maximize className="w-4 h-4" />}
          label="居中"
          title="适应屏幕居中"
        />
        <button
          type="button"
          onClick={handleClearClick}
          className={`w-full min-h-[40px] rounded-xl border flex flex-col items-center justify-center py-1 transition active:scale-95 ${
            confirmClear
              ? 'bg-red-600 text-white border-red-600'
              : 'bg-white border-slate-200 text-red-600 hover:bg-red-50'
          }`}
          title="清空当前题目的所有手绘画迹"
        >
          <Trash2 className="w-4 h-4" />
          <span className="text-[10px] font-medium mt-0.5">{confirmClear ? '确认清?' : '清空'}</span>
        </button>
      </div>

      {/* Floating Paper & Line Width Popover */}
      {paperMenuOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setPaperMenuOpen(false)} />
          <div className="fixed left-[74px] bottom-16 z-40 w-64 bg-white rounded-2xl border border-slate-200 shadow-2xl p-3.5 space-y-3 text-xs">
            <div className="font-semibold text-slate-900">工程纸张与国标基准线宽</div>
            <div>
              <div className="text-slate-500 mb-1.5">图纸底色</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangePaperStyle('white')}
                  className={`h-9 rounded-lg border font-medium ${
                    paperStyle === 'white'
                      ? 'border-[#0F4C81] bg-sky-50 text-[#0F4C81]'
                      : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  纯白制图纸
                </button>
                <button
                  type="button"
                  onClick={() => onChangePaperStyle('cream')}
                  className={`h-9 rounded-lg border font-medium ${
                    paperStyle === 'cream'
                      ? 'border-[#0F4C81] bg-[#FAF8F2] text-[#0F4C81]'
                      : 'border-slate-200 bg-[#FAF8F2] text-slate-700'
                  }`}
                >
                  护眼米黄纸
                </button>
              </div>
            </div>
            <div>
              <div className="text-slate-500 mb-1.5">辅助网格</div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['grid5mm', '5mm方格'],
                    ['dots', '点阵'],
                    ['blank', '空白'],
                  ] as const
                ).map(([g, label]) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onChangeGridStyle(g)}
                    className={`h-9 rounded-lg border font-medium ${
                      gridStyle === g
                        ? 'border-[#0F4C81] bg-sky-50 text-[#0F4C81]'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>粗实线基准宽度 d</span>
                <span className="font-mono font-semibold">{baseLineWidth.toFixed(1)} px</span>
              </div>
              <input
                type="range"
                min={1.8}
                max={4.0}
                step={0.2}
                value={baseLineWidth}
                onChange={(e) => onChangeBaseLineWidth(parseFloat(e.target.value))}
                className="w-full draft-slider"
              />
            </div>
            <div>
              <div className="flex justify-between text-slate-600 mb-1">
                <span>局部橡皮擦半径</span>
                <span className="font-mono font-semibold">{eraserPixelRadius} px</span>
              </div>
              <input
                type="range"
                min={4}
                max={48}
                step={2}
                value={eraserPixelRadius}
                onChange={(e) => onChangeEraserRadius(parseInt(e.target.value, 10))}
                className="w-full draft-slider"
              />
            </div>
          </div>
        </>
      )}
    </aside>
  );
};

interface ToolButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  title: string;
}

const ToolButton: React.FC<ToolButtonProps> = ({ active, onClick, icon, label, title }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    className={`w-full min-h-[42px] rounded-xl border flex flex-col items-center justify-center py-1 transition active:scale-95 ${
      active
        ? 'bg-[#0F4C81] text-white border-[#0F4C81] shadow-sm'
        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
    }`}
  >
    {icon}
    <span className="text-[10px] font-medium leading-tight mt-0.5">{label}</span>
  </button>
);
