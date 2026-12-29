import React, { useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  FileImage,
  ImagePlus,
  PlayCircle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { EXAM_CATEGORIES } from '../data/examCategories';
import { ExamCategoryId, MasteryStatus, ProblemRecord } from '../types';

interface SidebarProps {
  open: boolean;
  examDate: string;
  selectedCategoryId: ExamCategoryId;
  activeProblemId: string;
  allProblems: ProblemRecord[];
  masteryMap: Record<string, MasteryStatus>;
  onClose: () => void;
  onChangeExamDate: (date: string) => void;
  onSelectCategory: (id: ExamCategoryId) => void;
  onSelectProblem: (problem: ProblemRecord) => void;
  onDeleteProblem: (problem: ProblemRecord) => void;
  onOpenImport: (categoryId: ExamCategoryId) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

function calcDaysRemaining(targetDateStr: string): number {
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const [y, m, d] = targetDateStr.split('-').map((v) => parseInt(v, 10));
  if (!y || !m || !d) return 0;
  const targetMid = new Date(y, m - 1, d).getTime();
  return Math.ceil((targetMid - todayMid) / (1000 * 60 * 60 * 24));
}

export const Sidebar: React.FC<SidebarProps> = ({
  open,
  examDate,
  selectedCategoryId,
  activeProblemId,
  allProblems,
  masteryMap,
  onClose,
  onChangeExamDate,
  onSelectCategory,
  onSelectProblem,
  onDeleteProblem,
  onOpenImport,
  onExportBackup,
  onImportBackup,
}) => {
  const [editingDate, setEditingDate] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const daysLeft = calcDaysRemaining(examDate);
  const categoryProblems = allProblems.filter((p) => p.categoryId === selectedCategoryId);
  const selectedCategory = EXAM_CATEGORIES.find((c) => c.id === selectedCategoryId)!;

  const totalTrackable = allProblems.length;
  const totalMastered = allProblems.filter((p) => masteryMap[p.id] === 'mastered').length;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px] z-40"
        onClick={onClose}
      />

      {/* Drawer Panel */}
      <aside className="fixed top-0 left-0 bottom-0 w-[min(90vw,390px)] bg-white border-r border-slate-200 shadow-2xl z-50 flex flex-col">
        {/* Top Countdown Header */}
        <div className="p-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">《机械制图》期末冲刺题库</h2>
              <p className="text-[11px] text-slate-500">严格聚焦 8 道必考画图题 · 本地离线优先</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Exam Countdown Banner */}
          <div className="rounded-xl bg-[#0F4C81] text-white p-3 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] text-sky-200 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" />
                <span>距离期末考试（{examDate}）</span>
              </div>
              <div className="flex items-baseline gap-1.5 mt-0.5">
                <span className="text-2xl font-extrabold font-mono">
                  {daysLeft >= 0 ? daysLeft : 0}
                </span>
                <span className="text-xs text-sky-100">
                  {daysLeft > 0 ? '天' : daysLeft === 0 ? '天（今天开考！）' : '天（已过目标日）'}
                </span>
              </div>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-sky-200">
                总掌握 {totalMastered}/{totalTrackable}
              </div>
              {editingDate ? (
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => {
                    if (e.target.value) onChangeExamDate(e.target.value);
                  }}
                  onBlur={() => setEditingDate(false)}
                  autoFocus
                  className="mt-1 text-xs bg-white text-slate-900 rounded-md px-1.5 py-0.5 border-0"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => setEditingDate(true)}
                  className="mt-1 text-[11px] underline text-sky-100 hover:text-white"
                >
                  调整日期
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 8 Required Exam Categories Tabs + Problem List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          <div className="grid grid-cols-2 gap-1.5">
            {EXAM_CATEGORIES.map((cat) => {
              const items = allProblems.filter((p) => p.categoryId === cat.id);
              const mastered = items.filter((p) => masteryMap[p.id] === 'mastered').length;
              const isSelected = cat.id === selectedCategoryId;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onSelectCategory(cat.id)}
                  className={`text-left p-2.5 rounded-xl border transition active:scale-[0.98] ${
                    isSelected
                      ? 'bg-sky-50 border-[#0F4C81] shadow-sm'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`text-xs font-bold ${
                        isSelected ? 'text-[#0F4C81]' : 'text-slate-900'
                      }`}
                    >
                      {cat.index}. {cat.shortName}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {mastered}/{items.length}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-500 truncate mt-1">{cat.textbookRef}</div>
                </button>
              );
            })}
          </div>

          {/* Active Category Detail & Problems */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  第 {selectedCategory.index} 题 · {selectedCategory.title}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {selectedCategory.textbookRef}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenImport(selectedCategory.id);
              }}
              className="w-full h-10 rounded-xl bg-[#0F4C81] hover:bg-sky-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm active:scale-[0.99] transition"
            >
              <ImagePlus className="w-4 h-4" />
              <span>导入本类真题 / 答案图（自动去红线）</span>
            </button>

            <div className="space-y-1.5">
              {categoryProblems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                  <p className="font-medium text-slate-700">尚未导入本考点真题图</p>
                  <p className="text-[11px] mt-1">
                    点击上方按钮从相册/文件导入作业答案图，系统可一键去除红线/彩线生成空白练习底图。
                  </p>
                </div>
              ) : (
                categoryProblems.map((prob) => {
                  const status = masteryMap[prob.id] || 'unstarted';
                  const isActive = prob.id === activeProblemId;
                  return (
                    <div
                      key={prob.id}
                      onClick={() => {
                        onSelectProblem(prob);
                        onClose();
                      }}
                      className={`group rounded-xl border p-2.5 cursor-pointer transition flex items-start justify-between gap-2 ${
                        isActive
                          ? 'bg-white border-[#0F4C81] ring-1 ring-[#0F4C81]'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <StatusIcon status={status} />
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {prob.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                              prob.mode === 'vector'
                                ? 'bg-sky-50 text-sky-800'
                                : prob.mode === 'image'
                                ? 'bg-emerald-50 text-emerald-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {prob.mode === 'vector' ? (
                              <>
                                <PlayCircle className="w-3 h-3" /> 矢量动图
                              </>
                            ) : prob.mode === 'image' ? (
                              <>
                                <FileImage className="w-3 h-3" /> {prob.isBuiltin ? '内置题图' : '真题叠合'}
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3 h-3" /> 参考模板纸
                              </>
                            )}
                          </span>
                          <span className="text-[10px] text-slate-500 truncate">
                            {prob.sourcePage}
                          </span>
                        </div>
                      </div>

                      {!prob.isBuiltin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirmDeleteId === prob.id) {
                              setConfirmDeleteId(null);
                              onDeleteProblem(prob);
                            } else {
                              setConfirmDeleteId(prob.id);
                              window.setTimeout(
                                () => setConfirmDeleteId((c) => (c === prob.id ? null : c)),
                                2500
                              );
                            }
                          }}
                          className={`shrink-0 px-2 h-8 rounded-lg text-[11px] font-medium flex items-center gap-1 ${
                            confirmDeleteId === prob.id
                              ? 'bg-red-600 text-white'
                              : 'text-slate-400 hover:text-red-600 hover:bg-red-50'
                          }`}
                          title="删除此导入题目"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {confirmDeleteId === prob.id && <span>确认</span>}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Footer: PC <-> iPad JSON Backup Export / Import */}
        <div className="p-3 border-t border-slate-200 bg-slate-50 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onExportBackup}
            className="h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
            title="导出完整题库、遮罩、画迹和图片为 JSON 文件（电脑整理好传 iPad）"
          >
            <Download className="w-4 h-4" />
            <span>导出备份 JSON</span>
          </button>
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="h-10 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center gap-1.5"
            title="导入之前导出的题库备份 JSON 文件"
          >
            <Upload className="w-4 h-4" />
            <span>导入备份 JSON</span>
          </button>
          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onImportBackup(file);
              e.target.value = '';
            }}
          />
        </div>
      </aside>
    </>
  );
};

const StatusIcon: React.FC<{ status: MasteryStatus }> = ({ status }) => {
  if (status === 'mastered') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
  if (status === 'review') return <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
  return <Circle className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
};
