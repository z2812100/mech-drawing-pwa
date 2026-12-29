import React, { useEffect, useRef, useState } from 'react';
import { Check, ImagePlus, Layers, Sparkles, Upload, X } from 'lucide-react';
import { EXAM_CATEGORIES } from '../data/examCategories';
import {
  ExamCategoryId,
  FilterSettings,
  FilterTargetColor,
  ProblemRecord,
} from '../types';
import { contain } from '../utils/pageGeometry';
import { canvasToPngBlob, processAnswerImageToCanvas } from '../utils/imageFilter';
import { loadHtmlImageFromBlob, saveImageBlob, saveUserProblem } from '../storage/db';

interface ImageImportModalProps {
  open: boolean;
  defaultCategoryId: ExamCategoryId;
  onClose: () => void;
  onImported: (problems: ProblemRecord[]) => void;
}

type ImportTab = 'single-filter' | 'dual-upload';

export const ImageImportModal: React.FC<ImageImportModalProps> = ({
  open,
  defaultCategoryId,
  onClose,
  onImported,
}) => {
  const [tab, setTab] = useState<ImportTab>('single-filter');
  const [categoryId, setCategoryId] = useState<ExamCategoryId>(defaultCategoryId);
  const [title, setTitle] = useState('');
  const [sourcePage, setSourcePage] = useState('');

  // Tab 1: Single / Batch answer image(s) with red-line removal filter
  const [singleFiles, setSingleFiles] = useState<File[]>([]);
  const [previewImg, setPreviewImg] = useState<HTMLImageElement | null>(null);
  const [previewOriginalUrl, setPreviewOriginalUrl] = useState<string | null>(null);
  const [showCompareOrig, setShowCompareOrig] = useState(false);
  const [filterSettings, setFilterSettings] = useState<FilterSettings>({
    enabled: true,
    targetColor: 'red',
    sensitivity: 52,
    dilation: 1,
    bridgeBlackLines: true,
  });

  // Tab 2: Separate blank base + answer image
  const [blankFile, setBlankFile] = useState<File | null>(null);
  const [answerFile, setAnswerFile] = useState<File | null>(null);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const singleInputRef = useRef<HTMLInputElement>(null);
  const blankInputRef = useRef<HTMLInputElement>(null);
  const answerInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setCategoryId(defaultCategoryId);
      setErrorMsg(null);
    }
  }, [open, defaultCategoryId]);

  // Load first selected file for live preview
  useEffect(() => {
    setShowCompareOrig(false);
    setPreviewImg(null);
    if (!open || singleFiles.length === 0) {
      setPreviewOriginalUrl(null);
      return;
    }
    const first = singleFiles[0];
    const url = URL.createObjectURL(first);
    setPreviewOriginalUrl(url);
    const img = new Image();
    img.onload = () => setPreviewImg(img);
    img.src = url;
    return () => {
      img.onload = null;
      URL.revokeObjectURL(url);
    };
  }, [open, singleFiles]);

  // Re-render real-time preview canvas whenever filter settings change
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !previewImg) return;
    const processed = processAnswerImageToCanvas(previewImg, filterSettings, 960);
    canvas.width = processed.width;
    canvas.height = processed.height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(processed, 0, 0);
    }
  }, [previewImg, filterSettings, tab, open]);

  if (!open) return null;

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) {
      setErrorMsg('请选择 PNG / JPG / WebP 等图片文件');
      return;
    }
    setErrorMsg(null);
    setSingleFiles(list);
    setTitle(list[0].name.replace(/\.[^.]+$/, ''));
  };

  const handleConfirmImport = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const created: ProblemRecord[] = [];
      const now = Date.now();

      if (tab === 'single-filter') {
        if (singleFiles.length === 0) {
          setErrorMsg('请先选择至少一张真题或答案图片');
          setBusy(false);
          return;
        }

        for (let i = 0; i < singleFiles.length; i++) {
          const file = singleFiles[i];
          const img = await loadHtmlImageFromBlob(file);
          const w = img.naturalWidth || 1200;
          const h = img.naturalHeight || 840;
          const { width: worldW, height: worldH } = contain(w, h);

          const id = `prob-${now}-${i}-${Math.random().toString(36).slice(2, 6)}`;
          const originalKey = `${id}-orig`;
          await saveImageBlob(originalKey, file, w, h);

          let baseKey = originalKey;
          let answerKey: string | undefined = undefined;

          if (filterSettings.enabled) {
            // Generate clean full-res blank practice base
            const cleanCanvas = processAnswerImageToCanvas(img, filterSettings, 2400);
            const cleanBlob = await canvasToPngBlob(cleanCanvas);
            baseKey = `${id}-base`;
            await saveImageBlob(baseKey, cleanBlob, cleanCanvas.width, cleanCanvas.height);
            // Bind original colored answer image as zero-offset answer layer!
            answerKey = originalKey;
          } else {
            // Keep original as base (user can add manual white box masks on top!)
            answerKey = originalKey;
          }

          const probTitle =
            singleFiles.length === 1
              ? title.trim() || file.name.replace(/\.[^.]+$/, '')
              : file.name.replace(/\.[^.]+$/, '');

          const record: ProblemRecord = {
            id,
            categoryId,
            title: probTitle,
            sourcePage: sourcePage.trim() || '自定义导入真题',
            mode: 'image',
            isBuiltin: false,
            worldWidth: worldW,
            worldHeight: worldH,
            baseImageKey: baseKey,
            answerImageKey: answerKey,
            originalImageKey: originalKey,
            filterSettings: { ...filterSettings },
            answerAlignment: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
            createdAt: now + i,
            updatedAt: now + i,
          };
          await saveUserProblem(record);
          created.push(record);
        }
      } else {
        // Dual upload: separate blank base image + optional separate answer image
        if (!blankFile) {
          setErrorMsg('请先上传“空白原题图”');
          setBusy(false);
          return;
        }
        const blankImg = await loadHtmlImageFromBlob(blankFile);
        const w = blankImg.naturalWidth || 1200;
        const h = blankImg.naturalHeight || 840;
        const { width: worldW, height: worldH } = contain(w, h);

        const id = `prob-${now}-${Math.random().toString(36).slice(2, 6)}`;
        const baseKey = `${id}-base`;
        await saveImageBlob(baseKey, blankFile, w, h);

        let answerKey: string | undefined;
        if (answerFile) {
          const ansImg = await loadHtmlImageFromBlob(answerFile);
          answerKey = `${id}-ans`;
          await saveImageBlob(answerKey, answerFile, ansImg.naturalWidth, ansImg.naturalHeight);
        }

        const record: ProblemRecord = {
          id,
          categoryId,
          title: title.trim() || blankFile.name.replace(/\.[^.]+$/, ''),
          sourcePage: sourcePage.trim() || '双图导入（可在图层面板对齐微调）',
          mode: 'image',
          isBuiltin: false,
          worldWidth: worldW,
          worldHeight: worldH,
          baseImageKey: baseKey,
          answerImageKey: answerKey,
          answerAlignment: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
          createdAt: now,
          updatedAt: now,
        };
        await saveUserProblem(record);
        created.push(record);
      }

      // Reset form and hand off to App
      setSingleFiles([]);
      setBlankFile(null);
      setAnswerFile(null);
      setTitle('');
      setSourcePage('');
      onImported(created);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '导入图片失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/50 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <ImagePlus className="w-5 h-5 text-[#0F4C81]" />
            <div>
              <h2 className="text-sm font-bold text-slate-900">导入真题图片 / 答案图一键去红线</h2>
              <p className="text-[11px] text-slate-500">
                所有图片仅保存在本机 IndexedDB，离线可用、不上传任何云端
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-5 pt-3 flex gap-2 border-b border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setTab('single-filter')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
              tab === 'single-filter'
                ? 'border-[#0F4C81] text-[#0F4C81]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>单张答案图 → 自动去彩线变空白题（推荐 · 支持批量）</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('dual-upload')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 transition flex items-center gap-1.5 ${
              tab === 'dual-upload'
                ? 'border-[#0F4C81] text-[#0F4C81]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>分别上传“空白原题图 + 独立答案图”</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Metadata Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">归类到必考题型</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value as ExamCategoryId)}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900"
              >
                {EXAM_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    第 {c.index} 题 · {c.shortName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">题目标题</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：组合体切割 8-3"
                disabled={tab === 'single-filter' && singleFiles.length > 1}
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900 disabled:bg-slate-100"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">来源页码/备注</label>
              <input
                type="text"
                value={sourcePage}
                onChange={(e) => setSourcePage(e.target.value)}
                placeholder="例如：习题册 25 页 8-3"
                className="w-full h-10 rounded-xl border border-slate-300 px-3 text-xs text-slate-900"
              />
            </div>
          </div>

          {tab === 'single-filter' ? (
            <div className="space-y-4">
              {/* Dropzone / Picker */}
              <div
                onClick={() => singleInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFilesSelected(e.dataTransfer.files);
                }}
                className="rounded-2xl border-2 border-dashed border-slate-300 hover:border-[#0F4C81] bg-slate-50/70 p-4 text-center cursor-pointer transition"
              >
                <Upload className="w-6 h-6 mx-auto text-[#0F4C81] mb-1.5" />
                <div className="text-xs font-semibold text-slate-800">
                  {singleFiles.length > 0
                    ? `已选择 ${singleFiles.length} 张图片（点击重新选择或拖拽替换）`
                    : '点击从相册/文件选图，或直接拖拽作业答案图片到此处（支持一次多选批量导入）'}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  自动保留原彩图作为隐藏参考答案层，叠合误差 0 px；若答案为纯黑手绘线，可取消下方滤镜并在画布中用“白框遮罩”遮挡
                </div>
                <input
                  ref={singleInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => handleFilesSelected(e.target.files)}
                />
              </div>

              {/* Filter Controls + Real-Time Preview */}
              {previewImg && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                  {/* Left Controls */}
                  <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3.5 text-xs">
                    <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-900">
                      <input
                        type="checkbox"
                        checked={filterSettings.enabled}
                        onChange={(e) =>
                          setFilterSettings((s) => ({ ...s, enabled: e.target.checked }))
                        }
                        className="w-4 h-4 accent-[#0F4C81] rounded"
                      />
                      <span>设为底图并自动去除答案彩线</span>
                    </label>

                    {filterSettings.enabled && (
                      <>
                        <div>
                          <div className="text-slate-600 font-medium mb-1.5">剔除目标色</div>
                          <div className="grid grid-cols-3 gap-1">
                            {(
                              [
                                ['red', '红色系'],
                                ['blue', '蓝色系'],
                                ['all-color', '全部彩色'],
                              ] as Array<[FilterTargetColor, string]>
                            ).map(([id, label]) => (
                              <button
                                key={id}
                                type="button"
                                onClick={() =>
                                  setFilterSettings((s) => ({ ...s, targetColor: id }))
                                }
                                className={`h-9 rounded-lg border text-[11px] font-semibold transition ${
                                  filterSettings.targetColor === id
                                    ? 'bg-[#0F4C81] text-white border-[#0F4C81]'
                                    : 'bg-white text-slate-700 border-slate-200'
                                }`}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-slate-700 mb-1">
                            <span className="font-medium">去色敏感度</span>
                            <span className="font-mono font-bold text-[#0F4C81]">
                              {filterSettings.sensitivity}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={10}
                            max={95}
                            step={1}
                            value={filterSettings.sensitivity}
                            onChange={(e) =>
                              setFilterSettings((s) => ({
                                ...s,
                                sensitivity: parseInt(e.target.value, 10),
                              }))
                            }
                            className="w-full draft-slider"
                          />
                          <div className="flex justify-between text-[10px] text-slate-400 mt-0.5">
                            <span>保守（仅深彩）</span>
                            <span>强力（含淡红）</span>
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-slate-700 mb-1">
                            <span className="font-medium">边缘膨胀 / 清理残影</span>
                            <span className="font-mono font-bold text-[#0F4C81]">
                              {filterSettings.dilation} px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={3}
                            step={1}
                            value={filterSettings.dilation}
                            onChange={(e) =>
                              setFilterSettings((s) => ({
                                ...s,
                                dilation: parseInt(e.target.value, 10),
                              }))
                            }
                            className="w-full draft-slider"
                          />
                          <div className="text-[10px] text-slate-500 mt-1">
                            仅清理带彩色的粉/蓝残影，绝对不伤中性灰/黑原题线。
                          </div>
                        </div>

                        <label className="flex items-start gap-2 cursor-pointer pt-1 border-t border-slate-200">
                          <input
                            type="checkbox"
                            checked={filterSettings.bridgeBlackLines !== false}
                            onChange={(e) =>
                              setFilterSettings((s) => ({
                                ...s,
                                bridgeBlackLines: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 mt-0.5 accent-[#0F4C81] rounded shrink-0"
                          />
                          <div>
                            <div className="font-semibold text-slate-800">
                              自动修补红黑交叉断线（推荐）
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              当红色答案线压住黑色圆弧或轮廓时，自动沿原黑线走向补齐缺口，防止图形断连。
                            </div>
                          </div>
                        </label>
                      </>
                    )}
                  </div>

                  {/* Right Live Preview */}
                  <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-slate-100 p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">
                        {showCompareOrig
                          ? '原图预览（将自动保存为隐藏答案层）'
                          : '实时处理预览（空白练习底图效果）'}
                      </span>
                      <button
                        type="button"
                        title="按住查看原图，松开恢复去线预览"
                        onPointerDown={(event) => {
                          event.currentTarget.setPointerCapture(event.pointerId);
                          setShowCompareOrig(true);
                        }}
                        onPointerUp={() => setShowCompareOrig(false)}
                        onPointerCancel={() => setShowCompareOrig(false)}
                        onLostPointerCapture={() => setShowCompareOrig(false)}
                        onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') setShowCompareOrig(true); }}
                        onKeyUp={() => setShowCompareOrig(false)}
                        onBlur={() => setShowCompareOrig(false)}
                        style={{ touchAction: 'none' }}
                        className="px-3 py-1 rounded-lg bg-white border border-slate-300 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        {showCompareOrig ? '松开恢复预览' : '对比原图'}
                      </button>
                    </div>
                    <div className="rounded-xl bg-white border border-slate-200 overflow-hidden max-h-[340px] flex items-center justify-center">
                      {showCompareOrig && previewOriginalUrl ? (
                        <img
                          src={previewOriginalUrl}
                          alt="原图预览"
                          className="max-h-[340px] w-auto object-contain"
                        />
                      ) : null}
                      <canvas
                        ref={previewCanvasRef}
                        className={showCompareOrig ? 'hidden' : 'max-h-[340px] max-w-full w-auto h-auto object-contain'}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Tab 2: Dual Upload */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div
                onClick={() => blankInputRef.current?.click()}
                className="rounded-2xl border-2 border-dashed border-slate-300 hover:border-[#0F4C81] bg-slate-50 p-6 text-center cursor-pointer transition"
              >
                <Upload className="w-6 h-6 mx-auto text-[#0F4C81] mb-2" />
                <div className="font-bold text-slate-800">1. 上传空白原题图（必填）</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {blankFile ? `已选：${blankFile.name}` : '点击选择空白题目图片'}
                </div>
                <input
                  ref={blankInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    setBlankFile(f);
                    if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, ''));
                  }}
                />
              </div>

              <div
                onClick={() => answerInputRef.current?.click()}
                className="rounded-2xl border-2 border-dashed border-slate-300 hover:border-[#0F4C81] bg-slate-50 p-6 text-center cursor-pointer transition"
              >
                <Layers className="w-6 h-6 mx-auto text-emerald-700 mb-2" />
                <div className="font-bold text-slate-800">2. 上传对应答案图（可选）</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {answerFile
                    ? `已选：${answerFile.name}`
                    : '导入后可在右上角“图层 → 对齐微调”拖拽/缩放至严丝合缝'}
                </div>
                <input
                  ref={answerInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setAnswerFile(e.target.files?.[0] || null)}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            取消
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleConfirmImport}
            className="h-10 px-5 rounded-xl bg-[#0F4C81] hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 shadow-sm"
          >
            <Check className="w-4 h-4" />
            <span>
              {busy
                ? '正在处理像素并保存...'
                : tab === 'single-filter' && singleFiles.length > 1
                ? `批量处理并导入 ${singleFiles.length} 道题`
                : '确认导入并开始画图'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
