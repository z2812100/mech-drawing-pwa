import React, { useState } from 'react';
import { CheckSquare, RotateCcw, Ruler, Square, X } from 'lucide-react';
import { FASTENER_PROPORTIONS } from '../data/examCategories';
import { ExamCategoryConfig } from '../types';

interface CheatsheetDrawerProps {
  open: boolean;
  category: ExamCategoryConfig;
  checkedMap: Record<string, boolean>;
  onToggleCheck: (id: string) => void;
  onResetCategoryChecks: (ids: string[]) => void;
  onClose: () => void;
}

const STANDARD_D_VALUES = [10, 12, 16, 20, 24];

export const CheatsheetDrawer: React.FC<CheatsheetDrawerProps> = ({
  open,
  category,
  checkedMap,
  onToggleCheck,
  onResetCategoryChecks,
  onClose,
}) => {
  const [nominalD, setNominalD] = useState<number>(16);

  if (!open) return null;

  const total = category.checklist.length;
  const checkedCount = category.checklist.filter((item) => checkedMap[item.id]).length;

  return (
    <aside className="w-[min(92vw,370px)] shrink-0 bg-white border-l border-slate-200 shadow-xl flex flex-col h-full z-30 select-none">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-[#0F4C81] text-white">
              第 {category.index} 题防扣分小抄
            </span>
            <span className="text-[11px] font-mono text-slate-500">
              自查 {checkedCount}/{total}
            </span>
          </div>
          <h3 className="text-sm font-bold text-slate-900 mt-1">{category.shortName} · 必背规定</h3>
          <p className="text-[11px] text-slate-500">{category.textbookRef}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onResetCategoryChecks(category.checklist.map((c) => c.id))}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-500"
            title="清空本页打勾状态"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
            title="收起小抄"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* Progress bar */}
        <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${total > 0 ? (checkedCount / total) * 100 : 0}%` }}
          />
        </div>

        {/* Self-Check Items */}
        <div className="space-y-2">
          {category.checklist.map((item) => {
            const checked = Boolean(checkedMap[item.id]);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onToggleCheck(item.id)}
                className={`w-full text-left p-3 rounded-xl border transition ${
                  checked
                    ? 'bg-emerald-50/60 border-emerald-200'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {checked ? (
                    <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold ${
                        checked ? 'text-emerald-900 line-through' : 'text-slate-900'
                      }`}
                    >
                      {item.title}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-relaxed mt-1">
                      {item.detail}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Q8 Special Fastener Proportion Quick Reference Table + Calculator */}
        {category.hasFastenerTable && (
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Ruler className="w-4 h-4 text-[#0F4C81]" />
                11-2 螺纹紧固件比例画法速查表
              </span>
            </div>

            {/* Interactive d Selector */}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-600 font-medium">实时换算公称直径 d (mm)</span>
                <span className="font-mono font-bold text-[#0F4C81]">M{nominalD}</span>
              </div>
              <div className="flex items-center gap-1">
                {STANDARD_D_VALUES.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setNominalD(val)}
                    className={`flex-1 h-8 rounded-lg text-xs font-mono font-semibold border transition ${
                      nominalD === val
                        ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
              {/* Quick Computed Dimensions Strip */}
              <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px] font-mono">
                <DimPill label="螺母对角 2d" val={`${(2 * nominalD).toFixed(1)}`} />
                <DimPill label="螺母高 0.8d" val={`${(0.8 * nominalD).toFixed(1)}`} />
                <DimPill label="小径 0.85d" val={`${(0.85 * nominalD).toFixed(1)}`} />
                <DimPill label="螺栓头 0.7d" val={`${(0.7 * nominalD).toFixed(1)}`} />
                <DimPill label="通孔 1.1d" val={`${(1.1 * nominalD).toFixed(1)}`} />
                <DimPill label="平垫外 2.2d" val={`${(2.2 * nominalD).toFixed(1)}`} />
                <DimPill label="平垫厚 0.15d" val={`${(0.15 * nominalD).toFixed(1)}`} />
                <DimPill label="弹垫外 1.5d" val={`${(1.5 * nominalD).toFixed(1)}`} />
                <DimPill label="弹垫厚 0.25d" val={`${(0.25 * nominalD).toFixed(1)}`} />
              </div>
            </div>

            {/* Full Reference Table */}
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <table className="w-full text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-left">
                    <th className="px-2 py-1.5 font-semibold border-b border-slate-200">零件</th>
                    <th className="px-2 py-1.5 font-semibold border-b border-slate-200">结构参数</th>
                    <th className="px-2 py-1.5 font-semibold border-b border-slate-200">比例公式</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {FASTENER_PROPORTIONS.map((row, idx) => (
                    <tr key={idx} className="align-top bg-white">
                      <td className="px-2 py-1.5 font-semibold text-slate-900 whitespace-nowrap">
                        {row.part}
                      </td>
                      <td className="px-2 py-1.5 text-slate-700">
                        <div>{row.feature}</div>
                        {row.note && <div className="text-[10px] text-slate-400 mt-0.5">{row.note}</div>}
                      </td>
                      <td className="px-2 py-1.5 font-mono font-semibold text-[#0F4C81]">
                        {row.formula}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};

const DimPill: React.FC<{ label: string; val: string }> = ({ label, val }) => (
  <div className="bg-white rounded-lg border border-slate-200 px-1.5 py-1 text-center">
    <div className="text-[9px] text-slate-500 truncate">{label}</div>
    <div className="text-[11px] font-bold text-slate-900">{val}mm</div>
  </div>
);
