import React from 'react';
import {
  Compass,
  Crosshair,
  Lock,
  Magnet,
  Pin,
  RefreshCw,
  Ruler,
  Triangle,
  Unlock,
  X,
} from 'lucide-react';
import { CompassState, RulerShape, RulerState } from '../types';

interface RulerToolbarProps {
  examSimMode: boolean;
  ruler: RulerState;
  compass: CompassState;
  angleSnap: boolean;
  onChangeShape: (shape: RulerShape) => void;
  onSetAngle: (deg: number) => void;
  onToggleRailLock: () => void;
  onCycleRailEdge: () => void;
  onToggleAngleSnap: () => void;
  onCenterRuler: () => void;
  onCloseRuler: () => void;
  onToggleCompassLock: () => void;
  onCenterCompass: () => void;
  onCloseCompass: () => void;
}

const QUICK_ANGLES = [0, 30, 45, 60, 90];
const EDGE_LABELS = ['贴底边', '贴斜边', '贴竖边'];

export const RulerToolbar: React.FC<RulerToolbarProps> = ({
  examSimMode,
  ruler,
  compass,
  angleSnap,
  onChangeShape,
  onSetAngle,
  onToggleRailLock,
  onCycleRailEdge,
  onToggleAngleSnap,
  onCenterRuler,
  onCloseRuler,
  onToggleCompassLock,
  onCenterCompass,
  onCloseCompass,
}) => {
  if (!ruler.visible && !compass.visible) return null;

  return (
    <div className="absolute top-3 left-3 z-20 max-w-[calc(100%-220px)] flex flex-col items-start gap-1.5 select-none">
      {/* Physical Ruler + Backing Rail Control Pill */}
      {ruler.visible && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-lg px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          {/* Shape Selector */}
          <div className="flex items-center bg-slate-100 rounded-xl p-0.5 gap-0.5">
            {(
              [
                ['straightedge', '20cm直尺', <Ruler key="r" className="w-3.5 h-3.5" />],
                ['triangle-45', '45°板', <Triangle key="t45" className="w-3.5 h-3.5" />],
                ['triangle-3060', '30/60°板', <Triangle key="t30" className="w-3.5 h-3.5" />],
              ] as Array<[RulerShape, string, React.ReactNode]>
            ).map(([shape, label, icon]) => (
              <button
                key={shape}
                type="button"
                onClick={() => onChangeShape(shape)}
                className={`h-8 px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition ${
                  ruler.shape === shape
                    ? 'bg-[#0F4C81] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Physical Backing Rail ("放靠山 · 推平行线") */}
          <button
            type="button"
            onClick={onToggleRailLock}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition ${
              ruler.railLocked
                ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                : 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100'
            }`}
            title="模拟两把尺配合：固定第二把“靠山尺”，尺子只能沿靠山平推（画长对正、高平齐、45°剖面线绝不歪！）"
          >
            <Pin className="w-3.5 h-3.5" />
            <span>{ruler.railLocked ? '撤走靠山' : '放靠山(推平行)'}</span>
          </button>

          {ruler.railLocked && ruler.shape !== 'straightedge' && (
            <button
              type="button"
              onClick={onCycleRailEdge}
              className="h-8 px-2 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 text-[11px] font-semibold flex items-center gap-1"
              title="切换三角板哪一条边贴靠在固定靠山尺上"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{EDGE_LABELS[ruler.railEdgeIndex % 3]}</span>
            </button>
          )}

          {/* Quick Angle Presets & Magnetic Snap -> ONLY in Assist Mode (No digital crutches in Exam-Sim!) */}
          {!examSimMode && !ruler.railLocked && (
            <>
              <div className="w-px h-5 bg-slate-200 hidden sm:block" />
              <div className="flex items-center gap-1">
                {QUICK_ANGLES.map((deg) => {
                  const isCur =
                    Math.abs(ruler.angleDeg - deg) < 0.25 ||
                    (deg === 0 && Math.abs(ruler.angleDeg) === 180);
                  return (
                    <button
                      key={deg}
                      type="button"
                      onClick={() => onSetAngle(deg)}
                      className={`h-8 min-w-[34px] px-1.5 rounded-lg border font-mono text-[11px] font-semibold transition ${
                        isCur
                          ? 'bg-sky-50 border-[#0F4C81] text-[#0F4C81]'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {deg}°
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={onToggleAngleSnap}
                className={`h-8 px-2 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition ${
                  angleSnap
                    ? 'bg-sky-50 border-[#0F4C81] text-[#0F4C81]'
                    : 'bg-white border-slate-200 text-slate-600'
                }`}
                title="辅助模式角度磁吸（考场仿真模式下自动关闭）"
              >
                <Magnet className="w-3.5 h-3.5" />
                <span className="hidden md:inline">磁吸</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onCenterRuler}
            className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center gap-1"
            title="把尺子移回当前视野中央"
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">归中</span>
          </button>

          <button
            type="button"
            onClick={onCloseRuler}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center"
            title="收起尺子"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Physical Compass / Divider Control Pill */}
      {compass.visible && (
        <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-2xl shadow-lg px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="px-2 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-bold flex items-center gap-1">
            <Compass className="w-3.5 h-3.5" />
            <span>物理圆规 / 分规</span>
          </span>

          <button
            type="button"
            onClick={onToggleCompassLock}
            className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 transition ${
              compass.radiusLocked
                ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
            title="锁紧调节螺母：拖顶柄搬运“宽相等”尺寸时绝不会误碰改变两脚间距"
          >
            {compass.radiusLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>{compass.radiusLocked ? '已锁距(搬宽相等)' : '锁紧螺母'}</span>
          </button>

          <span className="hidden md:inline text-[11px] text-slate-500 px-1">
            红针定心 · 拖蓝脚量距 · 拖顶柄搬运 · Pencil 沿笔脚划弧/画圆
          </span>

          <button
            type="button"
            onClick={onCenterCompass}
            className="h-8 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold flex items-center gap-1"
            title="将圆规移回当前视野中央"
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onCloseCompass}
            className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 flex items-center justify-center"
            title="收起圆规"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
