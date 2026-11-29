import React from 'react';
import { AlertTriangle, FastForward, Film, ShieldCheck } from 'lucide-react';
import { CinematicSequence, SampledCinematicFrame } from '../config/cinematics';

interface CinematicOverlayProps {
  sequence: CinematicSequence;
  frame: SampledCinematicFrame;
  onSkip: () => void;
}

/**
 * 实时 3D 电影一镜到底过场遮罩：
 * - 上下电影黑边 + 第一人称睡梦惊醒“真实眨眼眼睑”遮罩
 * - 左上角凌晨监控/案例复盘 REC 时间戳
 * - 底部纪实字幕 + 真实高校消防数据卡片 + 随时可按 Space 跳过
 */
export const CinematicOverlay: React.FC<CinematicOverlayProps> = ({
  sequence,
  frame,
  onSkip,
}) => {
  const { beat, eyelid, progress } = frame;
  const isWin = sequence.kind === 'outro_win';
  const isFail = sequence.kind === 'outro_fail';

  const badgeTone = isWin
    ? 'border-emerald-400/60 bg-emerald-950/85 text-emerald-300'
    : isFail
      ? 'border-rose-500/70 bg-rose-950/85 text-rose-300'
      : 'border-amber-400/60 bg-slate-950/85 text-amber-300';

  const factTone = isWin
    ? 'border-emerald-400/40 bg-emerald-950/75 text-emerald-200'
    : isFail
      ? 'border-rose-500/45 bg-rose-950/75 text-rose-200'
      : 'border-amber-400/40 bg-amber-950/75 text-amber-200';

  const barColor = isWin ? 'bg-emerald-400' : isFail ? 'bg-rose-500' : 'bg-amber-400';

  // 第一人称眨眼眼睑高度（0% = 完全睁眼，52% = 闭眼漆黑）
  const lidPct = Math.max(0, Math.min(52, eyelid * 52));

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between overflow-hidden">
      {/* 凌晨惊醒上下眼睑黑幕（平滑睁开，配合晃动镜头营造强压迫惊悚感！） */}
      {lidPct > 0.5 && (
        <>
          <div
            className="fixed top-0 left-0 right-0 bg-black pointer-events-none"
            style={{
              height: `${lidPct}%`,
              boxShadow: '0 22px 44px rgba(0, 0, 0, 0.96)',
            }}
          />
          <div
            className="fixed bottom-0 left-0 right-0 bg-black pointer-events-none"
            style={{
              height: `${lidPct}%`,
              boxShadow: '0 -22px 44px rgba(0, 0, 0, 0.96)',
            }}
          />
        </>
      )}

      {/* 顶部电影暗角栏：REC 时间戳 + 跳过按钮 */}
      <div className="relative z-10 bg-gradient-to-b from-black/90 via-black/60 to-transparent px-4 sm:px-7 pt-4 pb-8 flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-bold backdrop-blur-md ${badgeTone}`}
            >
              {isWin ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : isFail ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              )}
              {sequence.badge}
            </span>

            <span className="px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[11px] font-mono font-bold text-white tabular-nums">
              {beat.clockLabel}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-200 drop-shadow">
            <Film className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{sequence.title}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onSkip}
          className="pointer-events-auto btn-hardware shrink-0 px-3.5 py-2 rounded-full bg-slate-950/85 hover:bg-slate-900 border border-white/25 text-white font-bold text-xs flex items-center gap-1.5 shadow-xl backdrop-blur-md"
        >
          <span>{sequence.kind === 'intro' ? '跳过导入直接演练' : '跳过直接看体检单'}</span>
          <span className="text-[10px] font-mono text-amber-300">(Space)</span>
          <FastForward className="w-3.5 h-3.5 text-amber-300" />
        </button>
      </div>

      {/* 底部电影纪实字幕 + 真实高校消防数据警示卡 + 进度条 */}
      <div className="relative z-10 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 sm:px-8 pt-10 pb-5">
        <div className="max-w-3xl mx-auto text-center space-y-2.5">
          <div
            key={`${sequence.id}-${frame.beatIndex}`}
            className="text-base sm:text-xl font-black text-white tracking-wide leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]"
          >
            {beat.headline}
          </div>

          <div className="inline-flex items-center justify-center">
            <span
              className={`px-3.5 py-1 rounded-full border text-xs font-semibold backdrop-blur-md shadow-lg ${factTone}`}
            >
              {beat.factTag}
            </span>
          </div>

          <div className="pt-1.5 max-w-md mx-auto">
            <div className="h-1 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${barColor}`}
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
