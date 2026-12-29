import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ImagePlus } from 'lucide-react';
import { BUILTIN_PROBLEMS } from './data/builtinProblems';
import { EXAM_CATEGORIES } from './data/examCategories';
import { getVectorScene, WORLD_HEIGHT, WORLD_WIDTH } from './geometry/scenes';
import {
  buildBackupPayload,
  deleteUserProblem,
  getImageRecord,
  getWorkspace,
  listUserProblems,
  loadHtmlImageFromBlob,
  loadHtmlImageFromUrl,
  restoreBackupPayload,
  saveUserProblem,
  saveWorkspace,
} from './storage/db';
import { loadPreferences, savePreferences } from './storage/preferences';
import {
  AppPreferences,
  BackupPayload,
  CompassState,
  ExamCategoryId,
  ImageAlignment,
  LayerConfig,
  LinePresetId,
  MaskRect,
  MasteryStatus,
  ProblemRecord,
  Q3Variant,
  RulerShape,
  RulerState,
  StrokeEntity,
  ToolMode,
} from './types';
import { exportCompositePng } from './utils/exportImage';
import { lockBackingRailForRuler } from './utils/rulerGeometry';
import { AnimationPlayer } from './components/AnimationPlayer';
import { CheatsheetDrawer } from './components/CheatsheetDrawer';
import { DraftingCanvas, DraftingCanvasHandle } from './components/DraftingCanvas';
import { DrawingPalette } from './components/DrawingPalette';
import { ImageImportModal } from './components/ImageImportModal';
import { LayerPanel } from './components/LayerPanel';
import { RulerToolbar } from './components/RulerToolbar';
import { Sidebar } from './components/Sidebar';
import { TopToolbar } from './components/TopToolbar';

const MAX_HISTORY = 100;
const PLAYBACK_SPEEDS = [0.5, 1, 1.5, 2];

function makeBlankFallbackProblem(categoryId: ExamCategoryId): ProblemRecord {
  const cat = EXAM_CATEGORIES.find((c) => c.id === categoryId)!;
  return {
    id: `blank-sheet-${categoryId}`,
    categoryId,
    title: `${cat.shortName} · 空白绘图练习纸（可随时导入真题图）`,
    sourcePage: cat.textbookRef,
    mode: 'blank-sheet',
    isBuiltin: true,
    worldWidth: WORLD_WIDTH,
    worldHeight: WORLD_HEIGHT,
    answerAlignment: { offsetX: 0, offsetY: 0, scale: 1, rotationDeg: 0 },
    createdAt: 0,
    updatedAt: 0,
  };
}

export const App: React.FC = () => {
  const [prefs, setPrefs] = useState<AppPreferences>(() => loadPreferences());
  const [userProblems, setUserProblems] = useState<ProblemRecord[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<ExamCategoryId>('q1');
  const [activeProblemId, setActiveProblemId] = useState<string>(BUILTIN_PROBLEMS[0].id);

  // UI panels (Sidebar default closed to maximize iPad drafting canvas!)
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cheatsheetOpen, setCheatsheetOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importDefaultCat, setImportDefaultCat] = useState<ExamCategoryId>('q4');
  const [focusMode, setFocusMode] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Drafting tools & zoom
  const [toolMode, setToolMode] = useState<ToolMode>('freehand');
  const [linePreset, setLinePreset] = useState<LinePresetId>('thick-solid');
  const [zoom, setZoom] = useState(1);
  const [ruler, setRuler] = useState<RulerState>({
    visible: false,
    shape: 'straightedge',
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2,
    angleDeg: 0,
    railLocked: false,
    railEdgeIndex: 0,
    railOriginX: WORLD_WIDTH / 2,
    railOriginY: WORLD_HEIGHT / 2,
    railSlideAngleDeg: 90,
  });
  const [compass, setCompass] = useState<CompassState>({
    visible: false,
    cx: WORLD_WIDTH / 2 - 40,
    cy: WORLD_HEIGHT / 2,
    radius: 100, // 25 mm initial span
    legAngleDeg: 0,
    radiusLocked: false,
  });

  type Editor = {
    key: string;
    strokes: StrokeEntity[];
    masks: MaskRect[];
    undoStack: StrokeEntity[][];
    redoStack: StrokeEntity[][];
  };
  const [generation, setGeneration] = useState(0);
  const [restoring, setRestoring] = useState(false);
  const [editor, setEditor] = useState<Editor>({
    key: '', strokes: [], masks: [], undoStack: [], redoStack: [],
  });
  const current = useRef(editor);
  const { strokes, masks, undoStack, redoStack } = editor;
  const pending = useRef(new Set<Promise<void>>());
  const failedWrites = useRef(new Set<string>());

  // Loaded HTMLImageElements for Mode B
  const [baseImage, setBaseImage] = useState<HTMLImageElement | null>(null);
  const [answerImage, setAnswerImage] = useState<HTMLImageElement | null>(null);

  // Layer overlay & alignment state
  const [layerConfig, setLayerConfig] = useState<LayerConfig>({
    showBase: true,
    baseOpacity: 1,
    showUser: true,
    userOpacity: 1,
    showAnswer: false,
    answerOpacity: 0,
    showMasks: true,
  });
  const [holdCompareActive, setHoldCompareActive] = useState(false);
  const [alignmentMode, setAlignmentMode] = useState(false);

  // Mode A Animation player state
  const [q3Variant, setQ3Variant] = useState<Q3Variant>('solid-solid');
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [stepProgress, setStepProgress] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);

  const canvasRef = useRef<DraftingCanvasHandle>(null);
  const animStateRef = useRef({ stepIndex: -1, progress: 1 });
  animStateRef.current.stepIndex = activeStepIndex;
  animStateRef.current.progress = stepProgress;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2800);
  }, []);

  // Persist localStorage preferences
  useEffect(() => {
    savePreferences(prefs);
  }, [prefs]);

  // Initial load of user problems from IndexedDB
  useEffect(() => {
    listUserProblems()
      .then((list) => setUserProblems(list))
      .catch((err) => console.error('IndexedDB load failed:', err));
  }, []);

  const allProblems = useMemo(() => {
    return [...BUILTIN_PROBLEMS, ...userProblems];
  }, [userProblems]);

  const activeProblem: ProblemRecord = useMemo(() => {
    const found = allProblems.find((p) => p.id === activeProblemId);
    if (found) return found;
    return makeBlankFallbackProblem(selectedCategoryId);
  }, [allProblems, activeProblemId, selectedCategoryId]);

  const activeCategory = useMemo(() => {
    return (
      EXAM_CATEGORIES.find((c) => c.id === activeProblem.categoryId) ||
      EXAM_CATEGORIES[0]
    );
  }, [activeProblem.categoryId]);

  const vectorScene = useMemo(() => {
    if (activeProblem.mode !== 'vector' || !activeProblem.vectorSceneId) return null;
    return getVectorScene(activeProblem.vectorSceneId, q3Variant);
  }, [activeProblem.mode, activeProblem.vectorSceneId, q3Variant]);

  // A restore can replace the content behind unchanged problem and image keys.
  const editorKey = generation + ':' + activeProblem.id;
  const ready = !restoring && editor.key === editorKey;
  useEffect(() => {
    let cancelled = false;
    setAlignmentMode(false);
    setHoldCompareActive(false);
    setIsPlaying(false);
    setActiveStepIndex(-1);
    setStepProgress(1);
    setLayerConfig({
      showBase: true,
      baseOpacity: 1,
      showUser: true,
      userOpacity: 1,
      showAnswer: false,
      answerOpacity: 0,
      showMasks: true,
    });

    getWorkspace(activeProblem.id)
      .then((ws) => {
        if (cancelled) return;
        const loaded: Editor = {
          key: editorKey, strokes: ws?.strokes || [], masks: ws?.masks || [],
          undoStack: [], redoStack: [],
        };
        current.current = loaded;
        setEditor(loaded);
      })
      .catch(() => {
        if (!cancelled) showToast('读取画迹失败，请检查本地存储后重新打开本题');
      });

    if (activeProblem.mode === 'image') {
      setBaseImage(null);
      setAnswerImage(null);
      (async () => {
        try {
          const loadSource = async (url?: string, key?: string) => {
            if (url) return loadHtmlImageFromUrl(url);
            if (key) {
              const rec = await getImageRecord(key);
              if (rec) return loadHtmlImageFromBlob(rec.blob);
            }
            return null;
          };
          const [loadedBase, loadedAnswer] = await Promise.all([
            loadSource(activeProblem.baseImageUrl, activeProblem.baseImageKey),
            loadSource(activeProblem.answerImageUrl, activeProblem.answerImageKey),
          ]);
          if (!cancelled) {
            if (loadedBase) setBaseImage(loadedBase);
            if (loadedAnswer) setAnswerImage(loadedAnswer);
          }
        } catch (err) {
          console.error('Failed loading problem images:', err);
          if (!cancelled) showToast('题图加载失败，请检查网络连接或刷新重试');
        }
      })();
    } else {
      setBaseImage(null);
      setAnswerImage(null);
    }

    return () => {
      cancelled = true;
    };
  }, [
    editorKey,
    activeProblem.id,
    activeProblem.mode,
    activeProblem.baseImageKey,
    activeProblem.answerImageKey,
    activeProblem.baseImageUrl,
    activeProblem.answerImageUrl,
    showToast,
  ]);

  // Submit each completed edit immediately. IndexedDB serializes transactions on
  // the workspace store, including a subsequent read when switching back.
  const commitEditor = useCallback((next: Editor) => {
    if (!ready || next.key !== editorKey) return;
    current.current = next;
    setEditor(next);
    const problemId = activeProblem.id;
    const task = saveWorkspace({
      problemId, strokes: next.strokes, masks: next.masks, updatedAt: Date.now(),
    }).then(() => {
      failedWrites.current.delete(problemId);
    }).catch(() => {
      failedWrites.current.add(problemId);
      showToast('画迹保存失败，请检查可用空间并重试，暂勿刷新');
    });
    pending.current.add(task);
    void task.then(() => pending.current.delete(task));
  }, [activeProblem.id, editorKey, ready, showToast]);

  const waitForWrites = async () => {
    await Promise.all([...pending.current]);
    if (failedWrites.current.size) throw new Error('存在未保存的画迹，请检查本地存储');
  };

  const applyStrokesMutation = useCallback(
    (updater: (prev: StrokeEntity[]) => StrokeEntity[]) => {
      const prev = current.current;
      commitEditor({
        ...prev, strokes: updater(prev.strokes),
        undoStack: [...prev.undoStack.slice(-(MAX_HISTORY - 1)), prev.strokes],
        redoStack: [],
      });
    },
    [commitEditor]
  );

  const handleCommitStroke = useCallback(
    (stroke: StrokeEntity) => {
      applyStrokesMutation((prev) => [...prev, stroke]);
    },
    [applyStrokesMutation]
  );

  const handleUpdateStroke = useCallback(
    (stroke: StrokeEntity) => {
      applyStrokesMutation((prev) => prev.map((s) => (s.id === stroke.id ? stroke : s)));
    },
    [applyStrokesMutation]
  );

  const handleRemoveStrokes = useCallback(
    (ids: string[]) => {
      const idSet = new Set(ids);
      applyStrokesMutation((prev) => prev.filter((s) => !idSet.has(s.id)));
    },
    [applyStrokesMutation]
  );

  const handleUndo = useCallback(() => {
    const prev = current.current;
    if (!prev.undoStack.length) return;
    commitEditor({
      ...prev, strokes: prev.undoStack[prev.undoStack.length - 1],
      undoStack: prev.undoStack.slice(0, -1), redoStack: [...prev.redoStack, prev.strokes],
    });
  }, [commitEditor]);

  const handleRedo = useCallback(() => {
    const prev = current.current;
    if (!prev.redoStack.length) return;
    commitEditor({
      ...prev, strokes: prev.redoStack[prev.redoStack.length - 1],
      undoStack: [...prev.undoStack, prev.strokes], redoStack: prev.redoStack.slice(0, -1),
    });
  }, [commitEditor]);

  const handleClearStrokes = useCallback(() => {
    if (strokes.length === 0) return;
    applyStrokesMutation(() => []);
    showToast('已清空当前画迹（可随时撤销恢复）');
  }, [strokes.length, applyStrokesMutation, showToast]);

  const handleChangeMasks = useCallback(
    (masks: MaskRect[]) => commitEditor({ ...current.current, masks }),
    [commitEditor]
  );

  const handleChangeAlignment = useCallback(
    (align: ImageAlignment) => {
      if (activeProblem.isBuiltin) return;
      const updated: ProblemRecord = {
        ...activeProblem,
        answerAlignment: align,
        updatedAt: Date.now(),
      };
      setUserProblems((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      const task = saveUserProblem(updated).then(() => {
        failedWrites.current.delete('align:' + updated.id);
      }).catch(() => {
        failedWrites.current.add('align:' + updated.id);
        showToast('答案对齐参数保存失败，请检查可用空间');
      });
      pending.current.add(task);
      void task.then(() => pending.current.delete(task));
    },
    [activeProblem, showToast]
  );

  // Mode A Smooth Step Animation Loop (StrictMode-safe via refs)
  useEffect(() => {
    if (!isPlaying || !vectorScene) return;
    let rafId = 0;
    let lastTs = performance.now();
    const STEP_DURATION_MS = 1850; // Base smooth draw duration per step at 1x
    const maxStepIdx = vectorScene.steps.length - 1;

    const tick = (now: number) => {
      const dt = Math.min(80, now - lastTs);
      lastTs = now;

      let idx = animStateRef.current.stepIndex;
      if (idx < 0) idx = 0;
      let prog = animStateRef.current.progress + (dt / STEP_DURATION_MS) * playbackSpeed;

      if (prog >= 1) {
        if (idx < maxStepIdx) {
          idx += 1;
          prog = 0;
          animStateRef.current = { stepIndex: idx, progress: prog };
          setActiveStepIndex(idx);
          setStepProgress(prog);
        } else {
          prog = 1;
          animStateRef.current = { stepIndex: idx, progress: 1 };
          setStepProgress(1);
          setIsPlaying(false);
          return;
        }
      } else {
        animStateRef.current = { stepIndex: idx, progress: prog };
        setStepProgress(prog);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, vectorScene, playbackSpeed]);

  const ensureAnswerLayerVisible = useCallback(() => {
    setLayerConfig((prev) => ({
      ...prev,
      showAnswer: true,
      answerOpacity: prev.answerOpacity < 0.2 ? 0.95 : prev.answerOpacity,
    }));
  }, []);

  const handleTogglePlay = () => {
    if (!vectorScene) return;
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    ensureAnswerLayerVisible();
    if (activeStepIndex < 0 || (activeStepIndex >= vectorScene.steps.length - 1 && stepProgress >= 0.99)) {
      setActiveStepIndex(0);
      setStepProgress(0);
    }
    setIsPlaying(true);
  };

  const handleNextStep = () => {
    if (!vectorScene) return;
    setIsPlaying(false);
    ensureAnswerLayerVisible();
    if (activeStepIndex < vectorScene.steps.length - 1) {
      setActiveStepIndex((i) => i + 1);
      setStepProgress(1);
    } else {
      setStepProgress(1);
    }
  };

  const handlePrevStep = () => {
    if (!vectorScene) return;
    setIsPlaying(false);
    if (activeStepIndex <= 0) {
      setActiveStepIndex(-1);
      setStepProgress(1);
      setLayerConfig((prev) => ({ ...prev, showAnswer: false, answerOpacity: 0 }));
    } else {
      setActiveStepIndex((i) => i - 1);
      setStepProgress(1);
    }
  };

  const handleResetAnimation = () => {
    setIsPlaying(false);
    setActiveStepIndex(-1);
    setStepProgress(1);
    setLayerConfig((prev) => ({ ...prev, showAnswer: false, answerOpacity: 0 }));
  };

  const handleSeekStep = (idx: number) => {
    setIsPlaying(false);
    ensureAnswerLayerVisible();
    setActiveStepIndex(idx);
    setStepProgress(1);
  };

  const handleCycleSpeed = () => {
    setPlaybackSpeed((cur) => {
      const idx = PLAYBACK_SPEEDS.indexOf(cur);
      return PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length];
    });
  };

  // Category & Problem Navigation
  const handleSelectCategory = (catId: ExamCategoryId) => {
    setSelectedCategoryId(catId);
    const firstInCat = allProblems.find((p) => p.categoryId === catId);
    if (firstInCat) {
      setActiveProblemId(firstInCat.id);
    } else {
      setActiveProblemId(`blank-sheet-${catId}`);
    }
    if (catId === 'q8') {
      setCheatsheetOpen(true);
    }
  };

  const handleDeleteProblem = async (prob: ProblemRecord) => {
    await deleteUserProblem(prob);
    setUserProblems((prev) => prev.filter((p) => p.id !== prob.id));
    if (activeProblemId === prob.id) {
      const fallback = allProblems.find((p) => p.id !== prob.id && p.categoryId === prob.categoryId);
      setActiveProblemId(fallback ? fallback.id : `blank-sheet-${prob.categoryId}`);
    }
    showToast('已删除该导入题目');
  };

  const handleImportedProblems = (imported: ProblemRecord[]) => {
    if (imported.length === 0) return;
    setUserProblems((prev) => [...prev, ...imported]);
    setSelectedCategoryId(imported[0].categoryId);
    setActiveProblemId(imported[0].id);
    showToast(`成功导入 ${imported.length} 道题目，已自动绑定参考答案层！`);
  };

  // Backup Export / Import (JSON)
  const handleExportBackup = async () => {
    try {
      await waitForWrites();
      const payload = await buildBackupPayload(prefs);
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `机械制图题库备份_${stamp}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出完整备份 JSON（含题库、遮罩、画迹与进度）');
    } catch {
      showToast('导出备份失败，请重试');
    }
  };

  const handleImportBackup = async (file: File) => {
    setRestoring(true);
    try {
      await waitForWrites();
      const text = await file.text();
      const payload = JSON.parse(text) as BackupPayload;
      const restoredPrefs = await restoreBackupPayload(payload);
      // Invalidate the editor only after a successful transaction. If a file
      // fails validation, leave the active drawing and undo history intact.
      setGeneration((n) => n + 1);
      if (restoredPrefs) {
        setPrefs((prev) => ({ ...prev, ...restoredPrefs }));
      }
      const list = await listUserProblems();
      setUserProblems(list);
      showToast(`备份导入成功，共恢复 ${list.length} 道自定义题目！`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入备份失败：文件格式错误');
    } finally {
      setRestoring(false);
    }
  };

  const examSimMode = prefs.practiceRealism === 'exam-sim';

  const handleTogglePracticeRealism = useCallback(() => {
    setPrefs((p) => {
      const next = p.practiceRealism === 'exam-sim' ? 'assist' : 'exam-sim';
      if (next === 'exam-sim') {
        setToolMode((cur) => (cur === 'line' || cur === 'circle' || cur === 'arc' ? 'freehand' : cur));
        showToast('已切至考场仿真：关闭数码外挂，使用真实刻度尺、靠山推平行与物理圆规！');
      } else {
        showToast('已切至快捷辅助：恢复激光对正线、角度磁吸与数字读数');
      }
      return { ...p, practiceRealism: next };
    });
  }, [showToast]);

  const handleToggleRuler = useCallback(() => {
    setRuler((prev) => {
      if (prev.visible) {
        return { ...prev, visible: false, railLocked: false };
      }
      const center = canvasRef.current?.getViewportCenterWorld() || {
        x: activeProblem.worldWidth / 2,
        y: activeProblem.worldHeight / 2,
      };
      showToast('已取出 20cm 刻度尺：手指移转尺子（可点“放靠山”推平行），Pencil 贴边画线');
      return {
        ...prev,
        visible: true,
        railLocked: false,
        x: center.x,
        y: center.y,
      };
    });
    setToolMode((cur) =>
      cur === 'pan' || cur === 'mask' || cur === 'eraser-stroke' || cur === 'eraser-pixel'
        ? 'freehand'
        : cur
    );
  }, [activeProblem.worldWidth, activeProblem.worldHeight, showToast]);

  const handleCenterRuler = useCallback(() => {
    const center = canvasRef.current?.getViewportCenterWorld() || {
      x: activeProblem.worldWidth / 2,
      y: activeProblem.worldHeight / 2,
    };
    setRuler((prev) => {
      const moved = { ...prev, x: center.x, y: center.y };
      return prev.railLocked ? lockBackingRailForRuler(moved, prev.railEdgeIndex) : moved;
    });
  }, [activeProblem.worldWidth, activeProblem.worldHeight]);

  const handleToggleCompass = useCallback(() => {
    setCompass((prev) => {
      if (prev.visible) {
        return { ...prev, visible: false };
      }
      const center = canvasRef.current?.getViewportCenterWorld() || {
        x: activeProblem.worldWidth / 2,
        y: activeProblem.worldHeight / 2,
      };
      showToast('已取出物理圆规/分规：拖红针定心、蓝脚量距、顶柄锁距搬运“宽相等”，Pencil 划弧');
      return {
        ...prev,
        visible: true,
        cx: center.x - 30,
        cy: center.y,
      };
    });
    setToolMode((cur) =>
      cur === 'pan' || cur === 'mask' || cur === 'eraser-stroke' || cur === 'eraser-pixel'
        ? 'freehand'
        : cur
    );
  }, [activeProblem.worldWidth, activeProblem.worldHeight, showToast]);

  const handleCenterCompass = useCallback(() => {
    const center = canvasRef.current?.getViewportCenterWorld() || {
      x: activeProblem.worldWidth / 2,
      y: activeProblem.worldHeight / 2,
    };
    setCompass((prev) => ({ ...prev, cx: center.x - 30, cy: center.y }));
  }, [activeProblem.worldWidth, activeProblem.worldHeight]);

  const handleExportPng = (includeAnswer: boolean) => {
    if (!ready) return;
    exportCompositePng({
      problem: activeProblem,
      paperStyle: prefs.paperStyle,
      gridStyle: prefs.gridStyle,
      strokes,
      masks,
      includeAnswer,
      answerOpacity: includeAnswer ? Math.max(0.85, layerConfig.answerOpacity) : 0,
      vectorScene,
      activeStepIndex: activeStepIndex >= 0 ? activeStepIndex : undefined,
      baseImage,
      answerImage,
      alignment: activeProblem.answerAlignment,
    });
    showToast(includeAnswer ? '已导出高清叠合对比 PNG' : '已导出高清作图 PNG，可直接发给 AI 批改');
  };

  const hasAnswerLayer =
    (activeProblem.mode === 'vector' && Boolean(vectorScene)) ||
    (activeProblem.mode === 'image' && Boolean(answerImage));

  return (
    <div className="w-screen h-screen flex flex-col overflow-hidden bg-slate-100">
      {/* Top Toolbar */}
      <TopToolbar
        category={activeCategory}
        problem={activeProblem}
        mastery={prefs.masteryMap[activeProblem.id] || 'unstarted'}
        practiceRealism={prefs.practiceRealism}
        pencilOnly={prefs.pencilOnly}
        cheatsheetOpen={cheatsheetOpen}
        focusMode={focusMode}
        zoom={zoom}
        onToggleSidebar={() => setSidebarOpen(true)}
        onChangeMastery={(status: MasteryStatus) =>
          setPrefs((p) => ({
            ...p,
            masteryMap: { ...p.masteryMap, [activeProblem.id]: status },
          }))
        }
        onTogglePracticeRealism={handleTogglePracticeRealism}
        onTogglePencilOnly={() => {
          setPrefs((p) => {
            const next = !p.pencilOnly;
            showToast(
              next
                ? '已开启 Pencil 专用防误触（手指自动平移/双指捏合缩放）'
                : '已切换触控/鼠标模式（单指与鼠标均可直接绘制）'
            );
            return { ...p, pencilOnly: next };
          });
        }}
        onOpenImport={() => {
          setImportDefaultCat(activeCategory.id);
          setImportModalOpen(true);
        }}
        onExportPng={handleExportPng}
        onToggleCheatsheet={() => setCheatsheetOpen((v) => !v)}
        onToggleFocusMode={() => {
          setFocusMode((v) => {
            const next = !v;
            if (next) {
              setSidebarOpen(false);
              setCheatsheetOpen(false);
            }
            return next;
          });
        }}
      />

      {/* Main Workspace Area */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Left Compact GB Drafting Palette */}
        <DrawingPalette
          toolMode={toolMode}
          linePreset={linePreset}
          waveColor={prefs.waveColor}
          examSimMode={examSimMode}
          angleSnap={prefs.angleSnap}
          pointSnap={prefs.pointSnap}
          rulerVisible={ruler.visible}
          compassVisible={compass.visible}
          showCrosshair={prefs.showCrosshair}
          paperStyle={prefs.paperStyle}
          gridStyle={prefs.gridStyle}
          baseLineWidth={prefs.baseLineWidth}
          eraserPixelRadius={prefs.eraserPixelRadius}
          canUndo={ready && undoStack.length > 0}
          canRedo={ready && redoStack.length > 0}
          showMaskTool={activeProblem.mode === 'image'}
          onSelectTool={setToolMode}
          onSelectPreset={setLinePreset}
          onToggleWaveColor={() =>
            setPrefs((p) => ({
              ...p,
              waveColor: p.waveColor === '#334155' ? '#DC2626' : '#334155',
            }))
          }
          onToggleAngleSnap={() => setPrefs((p) => ({ ...p, angleSnap: !p.angleSnap }))}
          onTogglePointSnap={() =>
            setPrefs((p) => {
              const next = !p.pointSnap;
              showToast(
                next
                  ? '已开启微吸附：尺子轻卡 0°/45°/90° 防歪，尺边/圆规/画线轻吸打点与交点'
                  : '已关闭微吸附：完全无吸附自由摆尺与画图'
              );
              return { ...p, pointSnap: next };
            })
          }
          onToggleRuler={handleToggleRuler}
          onToggleCompass={handleToggleCompass}
          onToggleCrosshair={() => setPrefs((p) => ({ ...p, showCrosshair: !p.showCrosshair }))}
          onChangePaperStyle={(paperStyle) => setPrefs((p) => ({ ...p, paperStyle }))}
          onChangeGridStyle={(gridStyle) => setPrefs((p) => ({ ...p, gridStyle }))}
          onChangeBaseLineWidth={(baseLineWidth) => setPrefs((p) => ({ ...p, baseLineWidth }))}
          onChangeEraserRadius={(eraserPixelRadius) =>
            setPrefs((p) => ({ ...p, eraserPixelRadius }))
          }
          onUndo={handleUndo}
          onRedo={handleRedo}
          onFitScreen={() => canvasRef.current?.fitToScreen()}
          onClearStrokes={handleClearStrokes}
        />

        {/* Center Multi-Layer Drafting Canvas */}
        <main className="flex-1 relative min-w-0 h-full overflow-hidden">
          {ready && <DraftingCanvas
            key={editorKey}
            ref={canvasRef}
            problem={activeProblem}
            vectorScene={vectorScene}
            activeStepIndex={activeStepIndex}
            stepProgress={stepProgress}
            baseImage={baseImage}
            answerImage={answerImage}
            strokes={strokes}
            masks={masks}
            layerConfig={layerConfig}
            holdCompareActive={holdCompareActive}
            toolMode={toolMode}
            linePreset={linePreset}
            baseLineWidth={prefs.baseLineWidth}
            waveColor={prefs.waveColor}
            eraserPixelRadius={prefs.eraserPixelRadius}
            examSimMode={examSimMode}
            pencilOnly={prefs.pencilOnly}
            angleSnap={prefs.angleSnap}
            ruler={ruler}
            rulerAngleSnap={prefs.rulerAngleSnap}
            pointSnap={prefs.pointSnap}
            compass={compass}
            showCrosshair={prefs.showCrosshair}
            paperStyle={prefs.paperStyle}
            gridStyle={prefs.gridStyle}
            alignmentMode={alignmentMode}
            onCommitStroke={handleCommitStroke}
            onUpdateStroke={handleUpdateStroke}
            onRemoveStrokes={handleRemoveStrokes}
            onChangeMasks={handleChangeMasks}
            onChangeAlignment={handleChangeAlignment}
            onChangeRuler={setRuler}
            onChangeCompass={setCompass}
            onZoomChange={setZoom}
          />}

          {/* Floating Physical Ruler / Backing Rail / Compass Bar */}
          <RulerToolbar
            examSimMode={examSimMode}
            ruler={ruler}
            compass={compass}
            angleSnap={prefs.rulerAngleSnap}
            onChangeShape={(shape: RulerShape) =>
              setRuler((r) => {
                const updated = { ...r, shape, railEdgeIndex: 0 };
                return r.railLocked ? lockBackingRailForRuler(updated, 0) : updated;
              })
            }
            onSetAngle={(angleDeg: number) =>
              setRuler((r) => ({ ...r, angleDeg, railLocked: false }))
            }
            onToggleRailLock={() =>
              setRuler((r) => {
                if (r.railLocked) {
                  showToast('已撤走靠山尺，可自由旋转摆正角度');
                  return { ...r, railLocked: false };
                }
                showToast('已放好固定靠山尺：现在拖动尺子只会沿轨道纯平推，零偏角！');
                return lockBackingRailForRuler(r, r.railEdgeIndex);
              })
            }
            onCycleRailEdge={() =>
              setRuler((r) => {
                const nextIdx = (r.railEdgeIndex + 1) % 3;
                return lockBackingRailForRuler(r, nextIdx);
              })
            }
            onToggleAngleSnap={() =>
              setPrefs((p) => ({ ...p, rulerAngleSnap: !p.rulerAngleSnap }))
            }
            onCenterRuler={handleCenterRuler}
            onCloseRuler={() => setRuler((r) => ({ ...r, visible: false, railLocked: false }))}
            onToggleCompassLock={() =>
              setCompass((c) => {
                const next = !c.radiusLocked;
                showToast(
                  next
                    ? '已锁紧圆规螺母：拖顶部圆柄即可搬运“宽相等”尺寸不走样'
                    : '已松开螺母：可拖动蓝脚自由调整张距'
                );
                return { ...c, radiusLocked: next };
              })
            }
            onCenterCompass={handleCenterCompass}
            onCloseCompass={() => setCompass((c) => ({ ...c, visible: false }))}
          />

          {/* Floating Layer Control + Hold-to-Compare */}
          <LayerPanel
            mode={activeProblem.mode}
            hasAnswerLayer={hasAnswerLayer}
            hasMasks={masks.length > 0}
            allowAlignment={!activeProblem.isBuiltin}
            layerConfig={layerConfig}
            holdCompareActive={holdCompareActive}
            alignmentMode={alignmentMode}
            alignment={activeProblem.answerAlignment}
            onChangeLayer={setLayerConfig}
            onSetHoldCompare={setHoldCompareActive}
            onToggleAlignmentMode={() => {
              setAlignmentMode((v) => {
                const next = !v;
                if (next) {
                  setLayerConfig((lc) => ({
                    ...lc,
                    showAnswer: true,
                    answerOpacity: Math.max(0.5, lc.answerOpacity),
                  }));
                }
                return next;
              });
            }}
            onChangeAlignment={handleChangeAlignment}
          />

          {/* Floating Instant Eraser Size Control Bar (appears whenever Local Eraser is active) */}
          {toolMode === 'eraser-pixel' && (
            <div
              className={`absolute left-1/2 -translate-x-1/2 z-30 max-w-[94%] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-xl px-3.5 py-2 flex flex-wrap items-center gap-2.5 text-xs select-none ${
                ruler.visible || compass.visible ? 'top-16' : 'top-3'
              }`}
            >
              <span className="font-bold text-slate-800 whitespace-nowrap">橡皮大小</span>
              <div className="flex items-center gap-1">
                {(
                  [
                    [6, '极细'],
                    [14, '中'],
                    [26, '大'],
                    [40, '超大'],
                  ] as const
                ).map(([r, label]) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setPrefs((p) => ({ ...p, eraserPixelRadius: r }))}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold transition ${
                      prefs.eraserPixelRadius === r
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="range"
                  min={4}
                  max={48}
                  step={1}
                  value={prefs.eraserPixelRadius}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      eraserPixelRadius: parseInt(e.target.value, 10),
                    }))
                  }
                  className="w-28 sm:w-36 draft-slider"
                />
                <div
                  className="shrink-0 rounded-full border-2 border-red-500 bg-red-100/70"
                  style={{
                    width: `${Math.max(10, Math.min(30, prefs.eraserPixelRadius * 0.75))}px`,
                    height: `${Math.max(10, Math.min(30, prefs.eraserPixelRadius * 0.75))}px`,
                  }}
                  title={`当前橡皮半径 ${prefs.eraserPixelRadius}px`}
                />
                <span className="font-mono text-[11px] font-semibold text-slate-600 w-9 text-right">
                  {prefs.eraserPixelRadius}px
                </span>
              </div>
            </div>
          )}

          {/* Mode B Blank-Sheet Prompt Banner (for Q4-Q8 when no user image imported yet) */}
          {activeProblem.mode === 'blank-sheet' && !focusMode && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[92%] bg-white/95 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-lg px-4 py-2.5 flex flex-wrap items-center gap-3 text-xs">
              <div className="text-slate-700">
                <span className="font-bold text-slate-900">
                  {activeCategory.id === 'q8'
                    ? '11-2 螺纹紧固件自由绘图纸'
                    : `第 ${activeCategory.index} 题 · ${activeCategory.shortName}（真题底图模式）`}
                </span>
                <span className="ml-2 text-slate-500">
                  {activeCategory.id === 'q8'
                    ? '配合右侧比例速查表直接在网格纸练习比例画法，也可导入参考图'
                    : '直接导入作业答案图，系统自动去红线生成空白练习底图并支持按住叠合对比'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setImportDefaultCat(activeCategory.id);
                    setImportModalOpen(true);
                  }}
                  className="h-9 px-3 rounded-xl bg-[#0F4C81] hover:bg-sky-800 text-white font-semibold flex items-center gap-1.5"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>导入作业答案图</span>
                </button>
                {!cheatsheetOpen && (
                  <button
                    type="button"
                    onClick={() => setCheatsheetOpen(true)}
                    className="h-9 px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold flex items-center gap-1.5"
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[#0F4C81]" />
                    <span>{activeCategory.hasFastenerTable ? '打开比例速查表' : '打开防扣分小抄'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mode A Step-by-Step Vector Animation Player */}
          {activeProblem.mode === 'vector' && vectorScene && (
            <AnimationPlayer
              scene={vectorScene}
              activeStepIndex={activeStepIndex}
              stepProgress={stepProgress}
              isPlaying={isPlaying}
              speed={playbackSpeed}
              q3Variant={q3Variant}
              onPrevStep={handlePrevStep}
              onNextStep={handleNextStep}
              onTogglePlay={handleTogglePlay}
              onReset={handleResetAnimation}
              onSeekStep={handleSeekStep}
              onCycleSpeed={handleCycleSpeed}
              onChangeQ3Variant={(v) => {
                setQ3Variant(v);
                ensureAnswerLayerVisible();
              }}
            />
          )}
        </main>

        {/* Right Collapsible Cheatsheet & Fastener Table Drawer */}
        <CheatsheetDrawer
          open={cheatsheetOpen && !focusMode}
          category={activeCategory}
          checkedMap={prefs.checkedCheatsheetIds}
          onToggleCheck={(id) =>
            setPrefs((p) => ({
              ...p,
              checkedCheatsheetIds: {
                ...p.checkedCheatsheetIds,
                [id]: !p.checkedCheatsheetIds[id],
              },
            }))
          }
          onResetCategoryChecks={(ids) =>
            setPrefs((p) => {
              const next = { ...p.checkedCheatsheetIds };
              ids.forEach((id) => delete next[id]);
              return { ...p, checkedCheatsheetIds: next };
            })
          }
          onClose={() => setCheatsheetOpen(false)}
        />
      </div>

      {/* Collapsible Left Sidebar Drawer */}
      <Sidebar
        open={sidebarOpen}
        examDate={prefs.examDate}
        selectedCategoryId={selectedCategoryId}
        activeProblemId={activeProblem.id}
        allProblems={allProblems}
        masteryMap={prefs.masteryMap}
        onClose={() => setSidebarOpen(false)}
        onChangeExamDate={(examDate) => setPrefs((p) => ({ ...p, examDate }))}
        onSelectCategory={handleSelectCategory}
        onSelectProblem={(prob) => {
          setSelectedCategoryId(prob.categoryId);
          setActiveProblemId(prob.id);
        }}
        onDeleteProblem={handleDeleteProblem}
        onOpenImport={(catId) => {
          setImportDefaultCat(catId);
          setImportModalOpen(true);
        }}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
      />

      {/* Mode B Image Import & Red-Line Removal Modal */}
      <ImageImportModal
        open={importModalOpen}
        defaultCategoryId={importDefaultCat}
        onClose={() => setImportModalOpen(false)}
        onImported={handleImportedProblems}
      />

      {restoring && <div role="status" className="fixed inset-0 z-[100] grid place-items-center bg-white/90">正在恢复题库与画迹…</div>}
      {/* Subtle Toast Feedback */}
      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-slate-900/95 text-white text-xs font-medium px-4 py-2 rounded-full shadow-xl pointer-events-none">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
