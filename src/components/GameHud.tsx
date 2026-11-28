import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Clock,
  Cpu,
  Flame,
  Home,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { DISPLAY_TOKS_SCALE } from '../config/constants';
import { estimateVramUsageGb, PRECISION_SPECS } from '../config/inferenceLab';
import { getLevelConfig } from '../config/levels';
import { CameraMode } from '../render/threeRenderer';
import { formatTimeoutClock } from '../sim/metrics';
import { SimState } from '../sim/types';

interface GameHudProps {
  state: SimState;
  paused: boolean;
  muted: boolean;
  reduceMotion: boolean;
  cameraMode: CameraMode;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onToggleReduceMotion: () => void;
  onToggleCamera: () => void;
  onRestart: () => void;
  onBackHome: () => void;
  onTouchSteer: (dir: number) => void;
  onTouchJump: (pressed: boolean) => void;
  onTouchBoost: (held: boolean) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  state,
  paused,
  muted,
  reduceMotion,
  cameraMode,
  onTogglePause,
  onToggleMute,
  onToggleReduceMotion,
  onToggleCamera,
  onRestart,
  onBackHome,
  onTouchSteer,
  onTouchJump,
  onTouchBoost,
}) => {
  const level = getLevelConfig(state.levelId);
  const p = state.player;
  const toks = Math.round(p.speed * DISPLAY_TOKS_SCALE);
  const distLeft = Math.max(0, Math.round(state.targetDistance - p.z));
  const progressPct = Math.min(100, Math.round(state.progressRatio * 100));
  const urgent = state.remainingSec <= 25;
  const precisionLabel = PRECISION_SPECS[state.inference.precision].label;
  const vramGb = estimateVramUsageGb(state.inference);

  let quickTip: string | null = null;
  if (state.elapsedSec < 4) {
    quickTip = `当前 ${precisionLabel} · B=${state.inference.batchSize}：A / D 滚转变道，贴近 OOM 显存墙擦肩充能！`;
  } else if (state.elapsedSec < 8) {
    quickTip = '按 Space 脉冲跳跃，越过 while(true) 复读电猫与 Attention O(n²) 激光栏！';
  } else if (state.elapsedSec < 12) {
    quickTip = '吃 KV Cache 晶体后按住 Shift 启动「投机解码超频」，冲破 200 OK 端口！';
  }

  const calloutStyle =
    state.lastCallout?.tone === 'gold'
      ? 'border-amber-400/80 bg-amber-950/90 text-amber-200'
      : state.lastCallout?.tone === 'cyan'
        ? 'border-cyan-400/80 bg-cyan-950/90 text-cyan-200'
        : state.lastCallout?.tone === 'emerald'
          ? 'border-[#76b900]/80 bg-[#0d220a]/90 text-[#bef264]'
          : 'border-rose-500/80 bg-rose-950/90 text-rose-200';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.65rem,env(safe-area-inset-top))]">
      {/* 顶部区域：状态栏 + 紧贴其下的无遮挡飘浮播报（100% 让出中心量子地平线视野！） */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* 左上：暂停 + HTTP 504 超时倒计时 */}
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePause}
              aria-label="暂停传输"
              className="btn-hardware w-11 h-11 rounded-xl bg-[#070d1a]/90 border border-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-slate-900"
            >
              {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
            </button>

            <div
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border backdrop-blur-md tabular-nums ${
                urgent
                  ? 'bg-rose-950/90 border-rose-500 text-rose-200 animate-pulse'
                  : 'bg-[#070d1a]/90 border-white/20 text-white'
              }`}
            >
              <Clock className={`w-4 h-4 ${urgent ? 'text-rose-400' : 'text-[#a3e635]'}`} />
              <span className="font-mono font-black text-base sm:text-lg tracking-wider">
                {formatTimeoutClock(state.remainingSec)}
              </span>
              <span className="hidden md:inline text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#76b900]/20 text-[#a3e635] border border-[#76b900]/40">
                {precisionLabel} · B={state.inference.batchSize} · {vramGb}G
              </span>
            </div>
          </div>

          {/* 顶部中央：距 HTTP 200 OK 量子端口传输进度 */}
          <div className="order-3 sm:order-2 w-full sm:w-auto sm:min-w-[280px] sm:max-w-[390px] flex-1 rounded-xl bg-[#070d1a]/85 border border-white/20 backdrop-blur-md px-3.5 py-2">
            <div className="flex items-center justify-between text-[11px] font-bold mb-1">
              <span className="text-[#a3e635] truncate">
                {level.name} · {state.beatName}
              </span>
              <span className="inline-flex items-center gap-1 text-white tabular-nums font-mono">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                200 OK 距 <strong className="text-cyan-300">{distLeft}m</strong>
              </span>
            </div>
            <div className="relative h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#76b900] via-cyan-400 to-fuchsia-400 transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* 右上：得分 + 视角切换 + 音效开关 */}
          <div className="pointer-events-auto order-2 sm:order-3 flex items-center gap-2">
            <div className="px-3 py-2 rounded-xl bg-[#070d1a]/90 border border-white/20 backdrop-blur-md text-right tabular-nums">
              <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400 leading-none">
                BENCHMARK
              </div>
              <div className="font-mono font-black text-base sm:text-lg text-cyan-300 leading-tight">
                {Math.round(state.score).toLocaleString()}
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleCamera}
              title="切换视角 (V)"
              className="btn-hardware h-11 px-3 rounded-xl bg-[#070d1a]/90 border border-white/20 backdrop-blur-md flex items-center gap-1.5 text-xs font-bold text-slate-100 hover:bg-slate-900"
            >
              <Camera className="w-4 h-4 text-[#a3e635]" />
              <span className="hidden md:inline">
                {cameraMode === 'fpv' ? '光梭舱内' : '追尾光梭'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? '开启音画同步音效' : '静音'}
              className="btn-hardware w-11 h-11 rounded-xl bg-[#070d1a]/90 border border-white/20 backdrop-blur-md flex items-center justify-center text-white hover:bg-slate-900"
            >
              {muted ? (
                <VolumeX className="w-5 h-5 text-slate-400" />
              ) : (
                <Volume2 className="w-5 h-5 text-[#a3e635]" />
              )}
            </button>
          </div>
        </div>

        {/* 紧贴顶栏下方的共振连击与高能提示 */}
        <div className="flex flex-col items-center gap-1.5">
          {p.combo >= 2 && (
            <div
              className={`px-4 py-1 rounded-full border backdrop-blur-md font-black tracking-wide flex items-center gap-2 shadow-lg ${
                p.feverActive
                  ? 'bg-amber-500/25 border-amber-400 text-amber-200 shadow-amber-500/25'
                  : 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
              }`}
            >
              <Flame className={`w-4 h-4 ${p.feverActive ? 'text-amber-300 animate-bounce' : 'text-cyan-300'}`} />
              <span className="text-sm sm:text-base tabular-nums font-mono">
                {p.feverActive ? `⚡ OVERDRIVE 共振 ×${p.combo}` : `零延迟擦肩 ×${p.combo}`}
              </span>
            </div>
          )}

          {state.lastCallout && (
            <div
              key={state.lastCallout.id}
              className={`px-4 py-1.5 rounded-xl border backdrop-blur-md text-center shadow-xl ${calloutStyle}`}
            >
              <div className="font-black text-sm sm:text-base tracking-wide">
                {state.lastCallout.text}
              </div>
              {state.lastCallout.subtext && (
                <div className="text-[11px] opacity-90 mt-0.5">{state.lastCallout.subtext}</div>
              )}
            </div>
          )}

          {!state.lastCallout && quickTip && (
            <div className="px-4 py-1 rounded-full bg-[#070d1a]/85 border border-[#76b900]/55 backdrop-blur-md text-xs sm:text-sm font-bold text-[#d9f99d]">
              {quickTip}
            </div>
          )}
        </div>
      </div>

      {/* 底部算力仪表盘 + 手机触屏控制垫 */}
      <div className="flex items-end justify-between gap-2.5">
        {/* 手机触屏左右滚转大按键（≥ 64px） */}
        <div className="pointer-events-auto flex items-center gap-2 sm:hidden">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchSteer(-1);
            }}
            onPointerUp={() => onTouchSteer(0)}
            onPointerLeave={() => onTouchSteer(0)}
            onPointerCancel={() => onTouchSteer(0)}
            aria-label="向左滚转"
            className="btn-hardware w-16 h-16 rounded-2xl bg-[#070d1a]/90 border-2 border-cyan-400/45 backdrop-blur-md flex items-center justify-center text-white active:bg-cyan-500/40"
          >
            <ArrowLeft className="w-7 h-7" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchSteer(1);
            }}
            onPointerUp={() => onTouchSteer(0)}
            onPointerLeave={() => onTouchSteer(0)}
            onPointerCancel={() => onTouchSteer(0)}
            aria-label="向右滚转"
            className="btn-hardware w-16 h-16 rounded-2xl bg-[#070d1a]/90 border-2 border-cyan-400/45 backdrop-blur-md flex items-center justify-center text-white active:bg-cyan-500/40"
          >
            <ArrowRight className="w-7 h-7" />
          </button>
        </div>

        {/* 桌面端左下角键位条 + ROOT 护盾指示 */}
        <div className="hidden sm:flex flex-col gap-1.5">
          {p.shieldTimer > 0 && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0b2610]/90 border border-[#76b900] text-[#bef264] text-xs font-mono font-bold backdrop-blur-md">
              <Shield className="w-4 h-4 text-[#a3e635]" />
              ROOT SHIELD {p.shieldTimer.toFixed(1)}s
            </div>
          )}
          <div className="px-3 py-1.5 rounded-xl bg-[#070d1a]/85 border border-white/15 backdrop-blur-md text-[11px] text-slate-300 font-medium">
            <span className="text-white font-bold">A/D</span> 滚转变道 ·{' '}
            <span className="text-amber-300 font-bold">Space</span> 脉冲跳跃 ·{' '}
            <span className="text-cyan-300 font-bold">Shift</span> 液冷超频 ·{' '}
            <span className="text-[#a3e635] font-bold">V</span> 切视角
          </div>
        </div>

        {/* 右下：TOK/S 实时吞吐仪表 + 液冷超频能量槽 + 手机端跳跃/超频大按钮 */}
        <div className="flex items-end gap-2">
          <div className="rounded-2xl bg-[#070d1a]/90 border border-white/20 backdrop-blur-md px-2.5 sm:px-3.5 py-2 sm:py-2.5 min-w-[130px] sm:min-w-[202px]">
            <div className="flex items-baseline justify-between gap-2">
              <span
                className={`font-mono font-black text-2xl sm:text-4xl leading-none tabular-nums ${
                  p.boosting
                    ? 'text-cyan-300'
                    : p.feverActive
                      ? 'text-amber-300'
                      : 'text-[#a3e635]'
                }`}
              >
                {toks}
              </span>
              <span className="text-[11px] font-mono font-bold text-slate-400">TOK/S</span>
            </div>

            <div className="mt-2">
              <div className="flex items-center justify-between text-[10px] font-mono font-bold mb-1">
                <span className="inline-flex items-center gap-1 text-cyan-300">
                  <Zap className="w-3 h-3" />
                  OVERCLOCK
                </span>
                <span className="text-slate-300 tabular-nums">{Math.round(p.nitro)}%</span>
              </div>
              <div className="h-2.5 rounded-full bg-slate-800 overflow-hidden border border-white/10">
                <div
                  className={`h-full rounded-full transition-[width] duration-75 ${
                    p.boosting
                      ? 'bg-gradient-to-r from-cyan-300 via-sky-400 to-white'
                      : 'bg-gradient-to-r from-[#76b900] via-cyan-400 to-fuchsia-400'
                  }`}
                  style={{ width: `${Math.min(100, Math.max(0, p.nitro))}%` }}
                />
              </div>
            </div>
          </div>

          <div className="pointer-events-auto flex flex-col gap-2 sm:hidden">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onTouchJump(true);
              }}
              onPointerUp={() => onTouchJump(false)}
              onPointerLeave={() => onTouchJump(false)}
              onPointerCancel={() => onTouchJump(false)}
              className="btn-hardware w-16 h-14 rounded-2xl bg-amber-400 text-slate-950 font-black text-xs flex flex-col items-center justify-center shadow-lg"
            >
              <ArrowUp className="w-5 h-5" />
              跃迁
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onTouchBoost(true);
              }}
              onPointerUp={() => onTouchBoost(false)}
              onPointerLeave={() => onTouchBoost(false)}
              onPointerCancel={() => onTouchBoost(false)}
              className={`btn-hardware w-16 h-14 rounded-2xl font-black text-xs flex flex-col items-center justify-center shadow-lg border ${
                p.nitro >= 14
                  ? 'bg-[#76b900] text-slate-950 border-lime-200'
                  : 'bg-slate-800/85 text-slate-400 border-white/10'
              }`}
            >
              <Zap className="w-5 h-5" />
              超频
            </button>
          </div>
        </div>
      </div>

      {/* 暂停遮罩弹窗 */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#070d1a] border border-[#76b900]/40 p-6 shadow-2xl space-y-4">
            <div className="text-center">
              <div className="text-xs font-mono font-bold text-[#a3e635] uppercase tracking-widest">
                STREAM SUSPENDED
              </div>
              <h2 className="text-2xl font-black text-white mt-1">线程挂起暂停</h2>
              <p className="text-xs font-mono text-slate-400 mt-1">
                距 200 OK 端口 {distLeft}m · 压测分 {Math.round(state.score).toLocaleString()}
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="btn-hardware w-full h-12 rounded-xl bg-[#76b900] text-slate-950 font-black flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                恢复超频传输
              </button>

              <button
                type="button"
                onClick={onRestart}
                className="btn-hardware w-full h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                重新压测起跑
              </button>

              <button
                type="button"
                onClick={onToggleReduceMotion}
                className="btn-hardware w-full h-11 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-sm font-semibold flex items-center justify-between px-4"
              >
                <span>减弱震动与闪烁</span>
                <span className={reduceMotion ? 'text-[#a3e635] font-bold' : 'text-slate-400'}>
                  {reduceMotion ? '已开启' : '关闭'}
                </span>
              </button>

              <button
                type="button"
                onClick={onBackHome}
                className="btn-hardware w-full h-11 rounded-xl bg-transparent hover:bg-white/5 text-slate-400 hover:text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                返回芯片扇区选择
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
