import React, { useState } from 'react';
import { Eye, EyeOff, Layers, Move, RotateCcw, Sliders } from 'lucide-react';
import { ImageAlignment, LayerConfig, ProblemMode } from '../types';

interface LayerPanelProps {
  mode: ProblemMode;
  hasAnswerLayer: boolean;
  hasMasks: boolean;
  allowAlignment?: boolean;
  layerConfig: LayerConfig;
  holdCompareActive: boolean;
  alignmentMode: boolean;
  alignment: ImageAlignment;
  onChangeLayer: (next: LayerConfig) => void;
  onSetHoldCompare: (active: boolean) => void;
  onToggleAlignmentMode: () => void;
  onChangeAlignment: (align: ImageAlignment) => void;
}

export const LayerPanel: React.FC<LayerPanelProps> = ({
  mode,
  hasAnswerLayer,
  hasMasks,
  allowAlignment = true,
  layerConfig,
  holdCompareActive,
  alignmentMode,
  alignment,
  onChangeLayer,
  onSetHoldCompare,
  onToggleAlignmentMode,
  onChangeAlignment,
}) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="absolute top-3 right-3 z-20 flex flex-col items-end gap-2 select-none">
      {/* Compact Top Pill Bar: Hold-to-Compare + Layer Drawer Toggle */}
      <div className="flex items-center gap-1.5">
        {hasAnswerLayer && (
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onSetHoldCompare(true);
            }}
            onPointerUp={() => onSetHoldCompare(false)}
            onPointerLeave={() => onSetHoldCompare(false)}
            onPointerCancel={() => onSetHoldCompare(false)}
            onContextMenu={(e) => e.preventDefault()}
            className={`h-10 px-3.5 rounded-xl text-xs font-semibold border shadow-md flex items-center gap-1.5 transition touch-none ${
              holdCompareActive
                ? 'bg-red-600 text-white border-red-600 scale-95'
                : 'bg-white/95 text-slate-800 border-slate-300 hover:bg-slate-50'
            }`}
            title="按住瞬间叠合显示标准答案，松开立即恢复，快速找漏线和虚实反画"
          >
            <Eye className="w-4 h-4" />
            <span>按住对比答案</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className={`h-10 px-3 rounded-xl text-xs font-semibold border shadow-md flex items-center gap-1.5 transition ${
            expanded
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white/95 text-slate-800 border-slate-300 hover:bg-slate-50'
          }`}
          title="图层显示与透明度控制"
        >
          <Layers className="w-4 h-4" />
          <span>图层</span>
        </button>
      </div>

      {/* Expanded Floating Layer Control Card */}
      {expanded && (
        <div className="w-72 bg-white/95 backdrop-blur-sm rounded-2xl border border-slate-200 shadow-2xl p-3.5 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#0F4C81]" />
              图层与叠合透明度
            </span>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-slate-400 hover:text-slate-700 px-1.5 py-0.5"
            >
              收起
            </button>
          </div>

          {/* Base Layer */}
          <LayerSliderRow
            label="底图题面"
            enabled={layerConfig.showBase}
            opacity={layerConfig.baseOpacity}
            onToggle={() => onChangeLayer({ ...layerConfig, showBase: !layerConfig.showBase })}
            onOpacity={(v) => onChangeLayer({ ...layerConfig, baseOpacity: v, showBase: v > 0 })}
          />

          {/* User Strokes Layer */}
          <LayerSliderRow
            label="我的画迹"
            enabled={layerConfig.showUser}
            opacity={layerConfig.userOpacity}
            onToggle={() => onChangeLayer({ ...layerConfig, showUser: !layerConfig.showUser })}
            onOpacity={(v) => onChangeLayer({ ...layerConfig, userOpacity: v, showUser: v > 0 })}
          />

          {/* Answer / Animation Layer */}
          {hasAnswerLayer && (
            <LayerSliderRow
              label={mode === 'vector' ? '分步答案/动画层' : '原版参考答案层'}
              enabled={layerConfig.showAnswer}
              opacity={layerConfig.answerOpacity}
              accent="red"
              onToggle={() => {
                const nextShow = !layerConfig.showAnswer;
                onChangeLayer({
                  ...layerConfig,
                  showAnswer: nextShow,
                  answerOpacity: nextShow && layerConfig.answerOpacity < 0.05 ? 0.85 : layerConfig.answerOpacity,
                });
              }}
              onOpacity={(v) =>
                onChangeLayer({ ...layerConfig, answerOpacity: v, showAnswer: v > 0.01 })
              }
            />
          )}

          {/* White Masks Switch */}
          {hasMasks && (
            <div className="flex items-center justify-between pt-1 border-t border-slate-100">
              <span className="text-slate-700 font-medium">手动白框遮罩</span>
              <button
                type="button"
                onClick={() => onChangeLayer({ ...layerConfig, showMasks: !layerConfig.showMasks })}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold ${
                  layerConfig.showMasks
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {layerConfig.showMasks ? '遮盖中' : '已隐藏'}
              </button>
            </div>
          )}

          {/* Mode B Dual-Image Alignment Calibration */}
          {mode === 'image' && hasAnswerLayer && allowAlignment && (
            <div className="pt-2 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-800">答案图对齐微调</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onToggleAlignmentMode}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold flex items-center gap-1 ${
                      alignmentMode
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-slate-50 text-slate-700 border-slate-300'
                    }`}
                  >
                    <Move className="w-3 h-3" />
                    {alignmentMode ? '退出拖拽' : '拖拽位移'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeAlignment({ offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 })
                    }
                    className="p-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                    title="重置对齐"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {alignmentMode && (
                <div className="space-y-2 bg-amber-50/70 p-2.5 rounded-xl border border-amber-200">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-700 mb-0.5">
                      <span>等比缩放</span>
                      <span className="font-mono">{(alignment.scale * 100).toFixed(1)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.4}
                      step={0.005}
                      value={alignment.scale}
                      onChange={(e) =>
                        onChangeAlignment({ ...alignment, scale: parseFloat(e.target.value) })
                      }
                      className="w-full draft-slider"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-700 mb-0.5">
                      <span>微调旋转</span>
                      <span className="font-mono">{alignment.rotationDeg.toFixed(1)}°</span>
                    </div>
                    <input
                      type="range"
                      min={-8}
                      max={8}
                      step={0.1}
                      value={alignment.rotationDeg}
                      onChange={(e) =>
                        onChangeAlignment({ ...alignment, rotationDeg: parseFloat(e.target.value) })
                      }
                      className="w-full draft-slider"
                    />
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono flex justify-between">
                    <span>ΔX: {alignment.offsetX.toFixed(1)}</span>
                    <span>ΔY: {alignment.offsetY.toFixed(1)}</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface LayerSliderRowProps {
  label: string;
  enabled: boolean;
  opacity: number;
  accent?: 'default' | 'red';
  onToggle: () => void;
  onOpacity: (v: number) => void;
}

const LayerSliderRow: React.FC<LayerSliderRowProps> = ({
  label,
  enabled,
  opacity,
  accent = 'default',
  onToggle,
  onOpacity,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between">
      <button
        type="button"
        onClick={onToggle}
        className="flex items-center gap-1.5 font-medium text-slate-800 hover:text-[#0F4C81]"
      >
        {enabled ? (
          <Eye className={`w-3.5 h-3.5 ${accent === 'red' ? 'text-red-600' : 'text-[#0F4C81]'}`} />
        ) : (
          <EyeOff className="w-3.5 h-3.5 text-slate-400" />
        )}
        <span className={!enabled ? 'text-slate-400 line-through' : ''}>{label}</span>
      </button>
      <span className="font-mono text-[11px] text-slate-500">
        {enabled ? `${Math.round(opacity * 100)}%` : '隐藏'}
      </span>
    </div>
    <input
      type="range"
      min={0}
      max={1}
      step={0.05}
      value={enabled ? opacity : 0}
      onChange={(e) => onOpacity(parseFloat(e.target.value))}
      className="w-full draft-slider"
    />
  </div>
);
