import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { Q3Variant, VectorScene } from '../types';

interface AnimationPlayerProps {
  scene: VectorScene;
  activeStepIndex: number; // -1 = hidden/initial, 0..N-1
  stepProgress: number; // 0..1
  isPlaying: boolean;
  speed: number;
  q3Variant: Q3Variant;
  onPrevStep: () => void;
  onNextStep: () => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onSeekStep: (index: number) => void;
  onCycleSpeed: () => void;
  onChangeQ3Variant: (v: Q3Variant) => void;
}

export const AnimationPlayer: React.FC<AnimationPlayerProps> = ({
  scene,
  activeStepIndex,
  stepProgress,
  isPlaying,
  speed,
  q3Variant,
  onPrevStep,
  onNextStep,
  onTogglePlay,
  onReset,
  onSeekStep,
  onCycleSpeed,
  onChangeQ3Variant,
}) => {
  const [cardCollapsed, setCardCollapsed] = useState(false);

  const totalSteps = scene.steps.length;
  const currentStep = activeStepIndex >= 0 ? scene.steps[Math.min(activeStepIndex, totalSteps - 1)] : null;
  const overallProgress =
    activeStepIndex < 0 ? 0 : (activeStepIndex + stepProgress) / Math.max(1, totalSteps);

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(94%,740px)] flex flex-col gap-2 pointer-events-auto select-none">
      {/* Step Explanation Card */}
      {!cardCollapsed && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-lg px-4 py-2.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              {currentStep ? (
                <>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 rounded-md bg-[#0F4C81] text-white font-bold text-[11px]">
                      步骤 {activeStepIndex + 1} / {totalSteps}
                    </span>
                    <span className="font-bold text-slate-900">{currentStep.title}</span>
                    <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                      {currentStep.theorem}
                    </span>
                  </div>
                  <p className="text-slate-700 leading-relaxed">{currentStep.explanation}</p>
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white font-semibold text-[11px]">
                    自主作图阶段
                  </span>
                  <span className="text-slate-700">
                    请先用左侧国标画笔在底图上独立完成作图，再点击下方播放或「按住对比答案」核对！
                  </span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setCardCollapsed(true)}
              className="p-1 text-slate-400 hover:text-slate-700 shrink-0"
              title="收起步骤讲解"
            >
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>

          {/* Q3-A Special Variant Switcher (Solid-Solid / Hole-Solid / Hole-Hole) */}
          {scene.id === 'q3-a' && (
            <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-500 mr-1">相贯虚实切换：</span>
              {(
                [
                  ['solid-solid', '两实心圆柱'],
                  ['hole-solid', '孔穿实心柱'],
                  ['hole-hole', '两圆柱孔相交'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => onChangeQ3Variant(id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                    q3Variant === id
                      ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Compact Player Controls Bar */}
      <div className="bg-slate-900/95 text-white rounded-2xl shadow-xl px-2.5 py-2 flex items-center gap-2">
        <button
          type="button"
          onClick={onReset}
          className="w-9 h-9 rounded-xl hover:bg-slate-800 flex items-center justify-center text-slate-300 shrink-0"
          title="隐藏答案回到空白题面"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onPrevStep}
          disabled={activeStepIndex < 0}
          className="w-9 h-9 rounded-xl hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center shrink-0"
          title="上一步"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          className="h-9 px-3.5 rounded-xl bg-[#0F4C81] hover:bg-sky-700 text-white font-semibold text-xs flex items-center gap-1.5 shrink-0 active:scale-95 transition"
          title={isPlaying ? '暂停播放' : '平滑播放分步作图动画'}
        >
          {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          <span>{isPlaying ? '暂停' : activeStepIndex < 0 ? '演示解答' : '继续'}</span>
        </button>

        <button
          type="button"
          onClick={onNextStep}
          disabled={activeStepIndex >= totalSteps - 1 && stepProgress >= 0.99}
          className="w-9 h-9 rounded-xl hover:bg-slate-800 disabled:opacity-35 flex items-center justify-center shrink-0"
          title="下一步"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Step Dots & Progress Bar */}
        <div className="flex-1 flex flex-col gap-1 px-1 min-w-0">
          <div className="flex items-center gap-1">
            {scene.steps.map((st, idx) => {
              const reached = idx <= activeStepIndex;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onSeekStep(idx)}
                  className={`flex-1 h-2 rounded-full transition-all ${
                    idx === activeStepIndex
                      ? 'bg-sky-400'
                      : reached
                      ? 'bg-sky-600'
                      : 'bg-slate-700 hover:bg-slate-600'
                  }`}
                  title={`跳至第 ${idx + 1} 步：${st.title}`}
                />
              );
            })}
          </div>
          <div className="flex justify-between text-[10px] text-slate-400 font-mono">
            <span>{activeStepIndex < 0 ? '题面' : `Step ${activeStepIndex + 1}/${totalSteps}`}</span>
            <span>{Math.round(overallProgress * 100)}%</span>
          </div>
        </div>

        {/* Playback Speed */}
        <button
          type="button"
          onClick={onCycleSpeed}
          className="h-9 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-mono text-xs font-semibold text-sky-300 shrink-0"
          title="切换演示倍速（0.5x / 1x / 1.5x / 2x）"
        >
          {speed}x
        </button>

        {cardCollapsed && (
          <button
            type="button"
            onClick={() => setCardCollapsed(false)}
            className="w-9 h-9 rounded-xl bg-slate-800 hover:bg-slate-700 flex items-center justify-center text-slate-200 shrink-0"
            title="展开步骤讲解卡片"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
