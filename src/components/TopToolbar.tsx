import React, { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  GraduationCap,
  Hand,
  ImagePlus,
  Maximize2,
  Menu,
  Minimize2,
  PenTool,
  Zap,
} from 'lucide-react';
import { ExamCategoryConfig, MasteryStatus, PracticeRealism, ProblemRecord } from '../types';

interface TopToolbarProps {
  category: ExamCategoryConfig;
  problem: ProblemRecord;
  mastery: MasteryStatus;
  practiceRealism: PracticeRealism;
  pencilOnly: boolean;
  cheatsheetOpen: boolean;
  focusMode: boolean;
  zoom: number;
  onToggleSidebar: () => void;
  onChangeMastery: (status: MasteryStatus) => void;
  onTogglePracticeRealism: () => void;
  onTogglePencilOnly: () => void;
  onOpenImport: () => void;
  onExportPng: (includeAnswer: boolean) => void;
  onToggleCheatsheet: () => void;
  onToggleFocusMode: () => void;
}

export const TopToolbar: React.FC<TopToolbarProps> = ({
  category,
  problem,
  mastery,
  practiceRealism,
  pencilOnly,
  cheatsheetOpen,
  focusMode,
  zoom,
  onToggleSidebar,
  onChangeMastery,
  onTogglePracticeRealism,
  onTogglePencilOnly,
  onOpenImport,
  onExportPng,
  onToggleCheatsheet,
  onToggleFocusMode,
}) => {
  const [exportOpen, setExportOpen] = useState(false);

  const cycleMastery = () => {
    const next: MasteryStatus =
      mastery === 'unstarted' ? 'review' : mastery === 'review' ? 'mastered' : 'unstarted';
    onChangeMastery(next);
  };

  const masteryMeta = {
    unstarted: {
      label: '未做',
      cls: 'bg-slate-100 text-slate-600 border-slate-300',
      icon: <Circle className="w-3.5 h-3.5" />,
    },
    review: {
      label: '待重练',
      cls: 'bg-amber-50 text-amber-800 border-amber-300',
      icon: <Clock className="w-3.5 h-3.5" />,
    },
    mastered: {
      label: '已掌握',
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      icon: <CheckCircle2 className="w-3.5 h-3.5" />,
    },
  }[mastery];

  if (focusMode) {
    return (
      <div className="fixed top-3 left-3 z-40 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleFocusMode}
          className="h-10 px-3.5 rounded-xl bg-slate-900/90 text-white text-xs font-medium shadow-lg flex items-center gap-2 hover:bg-slate-800"
          title="退出全屏专注"
        >
          <Minimize2 className="w-4 h-4" />
          <span>退出专注</span>
        </button>
        <button
          type="button"
          onClick={onTogglePracticeRealism}
          className={`h-10 px-3 rounded-xl text-xs font-semibold shadow-md border flex items-center gap-1.5 ${
            practiceRealism === 'exam-sim'
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-white/95 text-slate-700 border-slate-300'
          }`}
        >
          {practiceRealism === 'exam-sim' ? (
            <GraduationCap className="w-3.5 h-3.5" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          <span>{practiceRealism === 'exam-sim' ? '考场仿真' : '快捷辅助'}</span>
        </button>
        <button
          type="button"
          onClick={onTogglePencilOnly}
          className={`h-10 px-3 rounded-xl text-xs font-medium shadow-md border flex items-center gap-1.5 ${
            pencilOnly
              ? 'bg-sky-900 text-white border-sky-900'
              : 'bg-white/95 text-slate-700 border-slate-300'
          }`}
        >
          {pencilOnly ? <PenTool className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
          <span>{pencilOnly ? 'Pencil 专用' : '触控/鼠标'}</span>
        </button>
      </div>
    );
  }

  return (
    <header className="h-14 shrink-0 bg-white border-b border-slate-200 px-2.5 sm:px-4 flex items-center justify-between gap-2 z-30">
      {/* Left: Drawer Trigger + Current Problem Info */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="w-10 h-10 shrink-0 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-slate-700 active:scale-95 transition"
          title="题库与倒计时侧边栏"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
              第 {category.index} 题 · {category.shortName}
            </span>
            <h1 className="text-sm font-semibold text-slate-900 truncate">{problem.title}</h1>
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            {problem.sourcePage} · 缩放 {Math.round(zoom * 100)}%
          </p>
        </div>
      </div>

      {/* Right: Key iPad Workflow Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Mastery Status Quick Cycle */}
        <button
          type="button"
          onClick={cycleMastery}
          className={`h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 ${masteryMeta.cls}`}
          title="点击切换掌握状态：未做 / 待重练 / 已掌握"
        >
          {masteryMeta.icon}
          <span className="hidden sm:inline">{masteryMeta.label}</span>
        </button>

        {/* Exam Realism Mode Switch (Authentic Hand-Drafting vs Quick Digital Assist) */}
        <button
          type="button"
          onClick={onTogglePracticeRealism}
          className={`h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 ${
            practiceRealism === 'exam-sim'
              ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
          title={
            practiceRealism === 'exam-sim'
              ? '考场仿真模式（推荐备考）：关闭激光对正线、角度磁吸与数字读数外挂，只用真实刻度尺/靠山/圆规还原考场手感'
              : '快捷辅助模式：开启激光对正线、角度磁吸、数值读数与快捷几何图形工具'
          }
        >
          {practiceRealism === 'exam-sim' ? (
            <GraduationCap className="w-4 h-4" />
          ) : (
            <Zap className="w-4 h-4 text-amber-600" />
          )}
          <span className="hidden md:inline">
            {practiceRealism === 'exam-sim' ? '考场仿真' : '快捷辅助'}
          </span>
        </button>

        {/* Palm Rejection / Pencil-Only Mode Toggle */}
        <button
          type="button"
          onClick={onTogglePracticeRealism}
          className={`h-10 px-3 rounded-xl text-xs font-semibold shadow-md border flex items-center gap-1.5 ${
            practiceRealism === 'exam-sim'
              ? 'bg-amber-600 text-white border-amber-600'
              : 'bg-white/95 text-slate-700 border-slate-300'
          }`}
        >
          {practiceRealism === 'exam-sim' ? (
            <GraduationCap className="w-3.5 h-3.5" />
          ) : (
            <Zap className="w-3.5 h-3.5" />
          )}
          <span>{practiceRealism === 'exam-sim' ? '考场仿真' : '快捷辅助'}</span>
        </button>
        <button
          type="button"
          onClick={onTogglePencilOnly}
          className={`h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 ${
            pencilOnly
              ? 'bg-[#0F4C81] text-white border-[#0F4C81] shadow-sm'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
          title={
            pencilOnly
              ? 'Pencil 专用模式已开：仅 Apple Pencil 可绘图，单指/双指触摸自动平移缩放防误触'
              : '触控/鼠标模式：鼠标与单指可直接绘图，双指捏合缩放'
          }
        >
          {pencilOnly ? <PenTool className="w-4 h-4" /> : <Hand className="w-4 h-4" />}
          <span className="hidden md:inline">{pencilOnly ? 'Pencil 专用' : '触控/鼠标'}</span>
        </button>

        {/* Mode B Import Image */}
        <button
          type="button"
          onClick={onOpenImport}
          className="h-10 px-2.5 sm:px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95"
          title="导入真题图片 / 答案图一键去红线"
        >
          <ImagePlus className="w-4 h-4 text-[#0F4C81]" />
          <span className="hidden lg:inline">导入真题图</span>
        </button>

        {/* Export PNG Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setExportOpen((v) => !v)}
            className="h-10 px-2.5 sm:px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition active:scale-95"
            title="导出高清 PNG 发给 AI 批改"
          >
            <Download className="w-4 h-4" />
            <span className="hidden xl:inline">导出 PNG</span>
          </button>
          {exportOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setExportOpen(false)} />
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-xl border border-slate-200 shadow-xl p-1.5 z-50">
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExportPng(false);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-100 text-xs font-medium text-slate-800"
                >
                  <div>导出：底图 + 我的画迹</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">适合直接发给 AI 检查批改</div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportOpen(false);
                    onExportPng(true);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-slate-100 text-xs font-medium text-slate-800"
                >
                  <div>导出：含标准答案叠合图</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">保留错题订正对比存档</div>
                </button>
              </div>
            </>
          )}
        </div>

        {/* Cheatsheet Toggle */}
        <button
          type="button"
          onClick={onToggleCheatsheet}
          className={`h-10 px-2.5 sm:px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 ${
            cheatsheetOpen
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
          }`}
          title="展开/收起本考点防扣分小抄与自查清单"
        >
          <BookOpen className="w-4 h-4" />
          <span className="hidden sm:inline">{category.hasFastenerTable ? '比例速查' : '防扣分小抄'}</span>
        </button>

        {/* Focus Fullscreen Mode */}
        <button
          type="button"
          onClick={onToggleFocusMode}
          className="w-10 h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 flex items-center justify-center transition active:scale-95"
          title="全屏专注画图（收起多余面板）"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
