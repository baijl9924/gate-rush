import React from 'react';
import {
  AlertTriangle,
  BatteryMedium,
  FastForward,
  Film,
  Flashlight,
  MessageSquareWarning,
  RotateCcw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import { CinematicSequence, SampledCinematicFrame } from '../config/cinematics';

interface CinematicOverlayProps {
  sequence: CinematicSequence;
  frame: SampledCinematicFrame;
  /** 前期科普导入锁定倒计时秒数（> 0 时不可跳过；= 0 时仅支持按 Space / Enter 跳过，杜绝误点鼠标跳过！） */
  skipLockedSec?: number;
  /** 是否从「火场结局图鉴」直接预览放映（右上角按钮改为「返回结局图鉴」） */
  previewMode?: boolean;
  onSkip: () => void;
  /** 实战中触发死亡警示结局后，支持一键「立即重练 (R)」直接重开 402 演练 */
  onQuickRetry?: () => void;
  /** 光敏安全：开启后关闭所有频闪 / 爆闪，只保留平滑渐变 */
  reduceMotion?: boolean;
}

/**
 * 全沉浸三态电影过场遮罩：
 * 1. `cctv`：4F 楼道闭路监控实拍（CRT 扫描线 + 取景十字 + 受热断讯 `SIGNAL LOST` 噪点，前段科普不可误跳！）
 * 2. `wakeup_phone`：凌晨枕边手机亮屏 + 宿舍微信群实时炸屏 + 模糊睁眼 + 仅按 Space 翻身下床（绝不误点鼠标跳过！）
 * 3. `case_replay`：演练结束后的室外消防云梯大结局 / 真实校园火灾案例 3D 复盘
 */
export const CinematicOverlay: React.FC<CinematicOverlayProps> = ({
  sequence,
  frame,
  skipLockedSec = 0,
  previewMode = false,
  onSkip,
  onQuickRetry,
  reduceMotion = false,
}) => {
  const { beat, visualMode, eyelid, blurPx, staticNoise, progress, elapsedSec } = frame;
  const isLocked = skipLockedSec > 0;

  // =========================================================================
  // 模式 1：真实 4F 宿舍楼道闭路监控视角（CCTV）
  // =========================================================================
  if (visualMode === 'cctv') {
    const signalLost = staticNoise > 0.65;
    return (
      <div className="fixed inset-0 z-30 pointer-events-none select-none overflow-hidden">
        {/* CRT 细扫描线 + 微绿暗角监控滤镜 */}
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(0,0,0,0.22) 0px, rgba(0,0,0,0.22) 1px, transparent 1px, transparent 3px)',
            boxShadow: 'inset 0 0 120px rgba(0,0,0,0.82)',
          }}
        />

        {/* 受热过载信号干扰闪雪花 */}
        {staticNoise > 0.1 && (
          <div
            className="fixed inset-0 pointer-events-none flex items-center justify-center"
            style={{
              backgroundColor: `rgba(12, 16, 22, ${staticNoise * 0.58})`,
              backgroundImage:
                'repeating-linear-gradient(90deg, rgba(255,255,255,0.08) 0px, rgba(0,0,0,0.18) 2px, transparent 4px)',
            }}
          >
            {signalLost && (
              <div className="px-5 py-2.5 border-2 border-red-500/90 bg-black/85 font-mono text-center animate-pulse">
                <div className="text-red-400 font-black text-lg tracking-[0.25em]">
                  NO SIGNAL // 信号中断
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {beat.cameraLabel ?? 'CAM-04F'} · 高温浓烟致线路离线
                </div>
              </div>
            )}
          </div>
        )}

        {/* 监控取景框四角括号 */}
        <div className="fixed inset-6 sm:inset-10 pointer-events-none">
          <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/60" />
          <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/60" />
          <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/60" />
          <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/60" />
        </div>

        {/* 左上监控通道与红点 REC + 右上跳过键 */}
        <div className="relative z-10 p-8 sm:p-12 flex items-start justify-between">
          <div className="font-mono text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] space-y-1">
            <div className="flex items-center gap-2 text-sm sm:text-base font-black tracking-wider">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
              <span className="text-red-400">REC</span>
              <span>{beat.cameraLabel ?? sequence.badge}</span>
            </div>
            <div className="text-xs sm:text-sm text-emerald-300/95 font-bold tracking-widest tabular-nums">
              {beat.clockLabel}  ·  24FPS  HD
            </div>
          </div>

          {isLocked ? (
            <div className="px-3.5 py-2 rounded-full bg-black/75 border border-amber-400/35 text-amber-200 font-bold text-xs flex items-center gap-1.5 backdrop-blur-md">
              <span>火情科普导入中</span>
              <span className="font-mono text-[11px] text-amber-300 tabular-nums">({skipLockedSec}s)</span>
            </div>
          ) : (
            <div className="px-3.5 py-2 rounded-full bg-black/75 border border-white/25 text-white font-bold text-xs flex items-center gap-1.5 backdrop-blur-md">
              <span>按</span>
              <kbd className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 font-mono text-[10px] text-amber-300">
                Space
              </kbd>
              <span>跳过导入</span>
              <FastForward className="w-3.5 h-3.5 text-amber-300" />
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // 模式 2：凌晨枕边手机亮屏 + 宿舍微信群炸屏惊醒 + 交互式「翻身下床」
  // =========================================================================
  if (visualMode === 'wakeup_phone') {
    const lidPct = Math.max(0, Math.min(50, eyelid * 50));
    const visibleMsgs = (sequence.phoneMessages ?? []).filter((m) => elapsedSec >= m.atSec);
    const newestMsg = visibleMsgs[visibleMsgs.length - 1];
    const justBuzzed = Boolean(newestMsg && elapsedSec - newestMsg.atSec < 0.28);
    const readyToStand = elapsedSec >= sequence.durationSec - 3.6;

    return (
      <div className="fixed inset-0 z-30 pointer-events-none cursor-default flex flex-col justify-between overflow-hidden select-none">
        {/* 刚从睡梦中睁眼时的光学微虚焦（1 秒内迅速对焦清晰！） */}
        {blurPx > 0.3 && (
          <div
            className="fixed inset-0 pointer-events-none"
            style={{ backdropFilter: `blur(${blurPx.toFixed(1)}px)` }}
          />
        )}

        {/* 短暂自然眨眼（迅速睁开，绝不长期遮挡画面！） */}
        {lidPct > 0.5 && (
          <>
            <div
              className="fixed top-0 left-0 right-0 bg-black pointer-events-none"
              style={{ height: `${lidPct}%`, boxShadow: '0 24px 48px rgba(0,0,0,0.98)' }}
            />
            <div
              className="fixed bottom-0 left-0 right-0 bg-black pointer-events-none"
              style={{ height: `${lidPct}%`, boxShadow: '0 -24px 48px rgba(0,0,0,0.98)' }}
            />
          </>
        )}

        {/* 顶部轻提示条（极简，右上跳过） */}
        <div className="relative z-10 px-4 sm:px-7 pt-4 flex items-center justify-between">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/55 border border-white/15 backdrop-blur-md text-xs font-mono text-slate-200">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
            <span>402 寝室 · 凌晨 {sequence.phoneClock ?? beat.clockLabel}</span>
          </div>

          {isLocked ? (
            <div className="px-3.5 py-1.5 rounded-full bg-black/70 border border-amber-400/35 text-amber-200 font-bold text-xs flex items-center gap-1.5 backdrop-blur-md">
              <span>科普实景导入中</span>
              <span className="font-mono text-[11px] text-amber-300 tabular-nums">({skipLockedSec}s)</span>
            </div>
          ) : (
            <div className="px-3.5 py-1.5 rounded-full bg-black/70 border border-white/25 text-white font-bold text-xs flex items-center gap-1.5 backdrop-blur-md">
              <span>按</span>
              <kbd className="px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 font-mono text-[10px] text-amber-300">
                Space
              </kbd>
              <span>立即下床</span>
              <FastForward className="w-3.5 h-3.5 text-amber-300" />
            </div>
          )}
        </div>

        {/* 右侧前景：高拟真凌晨枕边亮屏智能手机 + 宿舍微信群实时炸屏！ */}
        <div className="relative z-10 flex-1 flex items-center justify-center sm:justify-end px-4 sm:px-12 lg:px-16">
          <div
            className="w-full max-w-[330px] rounded-[34px] border-[3px] border-slate-600/80 bg-[#0b1220]/90 backdrop-blur-xl shadow-[0_28px_80px_rgba(0,0,0,0.92),0_0_45px_rgba(56,189,248,0.16)] overflow-hidden transition-transform duration-150"
            style={{
              transform: justBuzzed
                ? 'rotate(-1.5deg) translateX(4px)'
                : readyToStand
                  ? 'rotate(-1deg) translateY(8px) scale(0.97)'
                  : 'rotate(-2deg)',
            }}
          >
            {/* 手机状态栏 + 灵动岛 */}
            <div className="px-5 pt-3 pb-1 flex items-center justify-between text-[11px] font-mono text-slate-300">
              <span>5G</span>
              <div className="w-20 h-4 rounded-full bg-black border border-white/10" />
              <div className="flex items-center gap-1">
                <Wifi className="w-3 h-3" />
                <BatteryMedium className="w-4 h-4 text-amber-300" />
              </div>
            </div>

            {/* 锁屏凌晨大时钟 */}
            <div className="text-center pt-2 pb-3">
              <div className="text-[11px] font-medium text-slate-300 tracking-wide">
                {sequence.phoneDate ?? '11月29日 星期日'}
              </div>
              <div className="text-5xl font-black tracking-tight text-white font-mono leading-none mt-1 drop-shadow">
                {sequence.phoneClock ?? beat.clockLabel}
              </div>
            </div>

            {/* 宿舍微信群实时弹出通知栈 */}
            <div className="px-3 pb-4 space-y-2 min-h-[210px]">
              {visibleMsgs.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400 animate-pulse">
                  手机正在震动…
                </div>
              ) : (
                visibleMsgs.map((msg) => (
                  <div
                    key={`${msg.sender}-${msg.atSec}`}
                    className={`rounded-2xl p-2.5 border backdrop-blur-md shadow-lg transition-all ${
                      msg.urgent
                        ? 'bg-red-950/85 border-red-400/65 text-red-50'
                        : 'bg-slate-800/85 border-white/15 text-slate-100'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div
                        className="w-8 h-8 rounded-lg shrink-0 flex items-center justify-center font-black text-xs text-white shadow"
                        style={{ backgroundColor: msg.avatarBg }}
                      >
                        {msg.avatarText}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="font-bold text-slate-200 truncate">
                            {msg.sender}
                            <span className="font-normal text-slate-400 ml-1">· {msg.groupName}</span>
                          </span>
                          <span className="text-slate-400 shrink-0">刚刚</span>
                        </div>
                        <p className="text-xs font-semibold leading-snug mt-0.5 text-white">
                          {msg.text}
                        </p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* 锁屏底部手电筒图标暗示（马上会变成你的 L 键手机手电！） */}
            <div className="px-6 pb-3 flex items-center justify-between text-slate-400">
              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                <Flashlight className="w-4 h-4 text-amber-300" />
              </div>
              <div className="w-24 h-1 rounded-full bg-white/40" />
              <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center">
                <MessageSquareWarning className="w-4 h-4 text-red-400" />
              </div>
            </div>
          </div>
        </div>

        {/* 底部沉浸行动提示：桌面端仅按 Space / Enter 主动跳过（杜绝鼠标误点跳过！），手机端仅保留专属按钮 */}
        <div className="relative z-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-4 pt-8 pb-5 text-center space-y-2">
          <div className="text-sm sm:text-base font-bold text-white drop-shadow">
            {beat.headline}
          </div>
          {isLocked ? (
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/50 text-amber-200 text-xs font-bold tracking-wide">
              <span>正在接收 402 火情科普预警（{skipLockedSec}s 后可按 Space 下床）</span>
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2">
              <div className="hidden md:inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/70 text-emerald-200 text-xs font-black tracking-wide animate-pulse">
                <span>按 Space / Enter 键 · 抓起手机翻身下床</span>
              </div>
              <button
                type="button"
                onClick={onSkip}
                className="pointer-events-auto md:hidden btn-hardware inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/25 border border-emerald-400/80 text-emerald-100 text-xs font-black tracking-wide"
              >
                <span>点此翻身下床</span>
              </button>
            </div>
          )}
          <div className="max-w-xs mx-auto pt-1">
            <div className="h-1 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-400 transition-[width] duration-75"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // 模式 3：7 大结局全实时 3D 实景演绎（每个结局独立视效主题 fxTheme + 独立音效 + 独立讲解！）
  // =========================================================================
  const isWin = sequence.kind === 'outro_win';
  const fx = sequence.fxTheme ?? (isWin ? 'rescue_escape' : 'smoke');
  const lidPct = Math.max(0, Math.min(52, eyelid * 52));
  const tunnelAlpha = !isWin && frame.chokeExposure > 0.35 ? Math.min(0.92, (frame.chokeExposure - 0.3) * 1.35) : 0;

  // 各结局专属物理氛围屏效（轰燃炽白火浪 / 220V 蓝白高压电弧频闪 / 断梯幽暗红闪 / 500°C 热浪灼红 / 夜空红蓝警灯！）
  // 光敏安全：reduceMotion 时所有 3Hz 以上的明暗交替都改为平滑单调衰减
  const backdraftFlash =
    fx === 'backdraft' && elapsedSec < 1.9
      ? Math.max(0, 1 - elapsedSec / 1.9) * (reduceMotion ? 0.38 : elapsedSec < 0.45 ? 0.92 : 0.62)
      : 0;
  const electricArcFlash =
    fx === 'electric' && elapsedSec < 2.1
      ? (reduceMotion ? 0.5 : Math.max(0, Math.sin(elapsedSec * 46) * 0.5 + 0.5)) *
        (1 - elapsedSec / 2.2) *
        (reduceMotion ? 0.4 : 0.72)
      : 0;
  const elevatorRedPulse =
    fx === 'elevator' && elapsedSec < 4.2
      ? (0.2 + (reduceMotion ? 0.12 : 0.25 * (Math.sin(elapsedSec * 7.5) * 0.5 + 0.5))) * (1 - eyelid * 0.6)
      : 0;
  const burnHeatGlow =
    fx === 'burn' && elapsedSec < 4.1
      ? (0.35 + (reduceMotion ? 0 : 0.25 * Math.sin(elapsedSec * 9.0))) * (1 - eyelid * 0.55)
      : 0;
  const rescueStrobeRed =
    (fx === 'rescue_escape' || fx === 'rescue_ladder') && frame.forceRescueLights && !reduceMotion
      ? Math.sin(elapsedSec * 9.0) > 0
      : false;

  const badgeTone = isWin
    ? 'border-emerald-400/60 bg-emerald-950/85 text-emerald-300'
    : fx === 'electric'
      ? 'border-sky-400/70 bg-sky-950/85 text-sky-200'
      : fx === 'backdraft' || fx === 'burn'
        ? 'border-orange-400/70 bg-orange-950/85 text-orange-200'
        : 'border-rose-500/70 bg-rose-950/85 text-rose-300';
  const factTone = isWin
    ? 'border-emerald-400/40 bg-emerald-950/75 text-emerald-200'
    : fx === 'electric'
      ? 'border-sky-400/45 bg-sky-950/75 text-sky-200'
      : fx === 'backdraft' || fx === 'burn'
        ? 'border-orange-400/45 bg-orange-950/75 text-orange-200'
        : 'border-rose-500/45 bg-rose-950/75 text-rose-200';
  const barColor = isWin
    ? 'bg-emerald-400'
    : fx === 'electric'
      ? 'bg-sky-400'
      : fx === 'backdraft' || fx === 'burn'
        ? 'bg-orange-400'
        : 'bg-rose-500';

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between overflow-hidden">
      {/* BE 02 专属：600°C 轰燃炽白→橙红冲击波爆闪 */}
      {backdraftFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              elapsedSec < 0.45
                ? `radial-gradient(circle at center, rgba(255,252,235,${backdraftFlash.toFixed(2)}) 0%, rgba(255,115,22,${(backdraftFlash * 0.85).toFixed(2)}) 62%, rgba(185,28,28,0.88) 100%)`
                : `radial-gradient(circle at center, rgba(251,146,60,${(backdraftFlash * 0.45).toFixed(2)}) 15%, rgba(185,28,28,${backdraftFlash.toFixed(2)}) 85%, rgba(69,10,10,0.92) 100%)`,
          }}
        />
      )}

      {/* BE 03 专属：220V 高压青白电弧高频频闪 + 电击扫描线 */}
      {electricArcFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 60% 48%, rgba(224,242,254,${electricArcFlash.toFixed(2)}) 0%, rgba(56,189,248,${(electricArcFlash * 0.72).toFixed(2)}) 48%, rgba(12,74,110,${(electricArcFlash * 0.45).toFixed(2)}) 100%)`,
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(186,230,253,0.16) 0px, transparent 2px, transparent 5px)',
          }}
        />
      )}

      {/* BE 04 专属：断电电梯井应急红灯微闪 */}
      {elevatorRedPulse > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at 50% 25%, rgba(220,38,38,${elevatorRedPulse.toFixed(2)}) 0%, rgba(9,9,11,0.58) 70%, rgba(0,0,0,0.94) 100%)`,
          }}
        />
      )}

      {/* BE 05 专属：500°C 明火灼红热浪边缘脉动 */}
      {burnHeatGlow > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 130px rgba(234,88,12,${burnHeatGlow.toFixed(2)}), inset 0 0 42px rgba(239,68,68,${Math.min(0.95, burnHeatGlow * 1.4).toFixed(2)})`,
          }}
        />
      )}

      {/* HE 01 / HE 02 专属：夜空广场红蓝消防警灯柔和氛围扫光 */}
      {frame.forceRescueLights && isWin && (
        <div
          className="fixed inset-0 pointer-events-none transition-colors duration-150"
          style={{
            boxShadow: rescueStrobeRed
              ? 'inset 0 48px 110px -40px rgba(239,68,68,0.28)'
              : 'inset 0 48px 110px -40px rgba(56,189,248,0.28)',
          }}
        />
      )}

      {/* 真实缺氧/昏迷前光学失焦模糊 */}
      {blurPx > 0.3 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{ backdropFilter: `blur(${blurPx.toFixed(1)}px)` }}
        />
      )}

      {/* 真实缺氧管状视野发黑（四周向瞳孔中心压暗收窄！） */}
      {tunnelAlpha > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at center, rgba(0,0,0,0) ${Math.max(8, 42 - tunnelAlpha * 34)}%, rgba(4,4,8,${tunnelAlpha.toFixed(2)}) 78%, rgba(0,0,0,0.98) 100%)`,
          }}
        />
      )}

      {/* 真实昏迷倒地沉重上下眼睑缓缓闭合至全黑 */}
      {lidPct > 0.5 && (
        <>
          <div
            className="fixed top-0 left-0 right-0 bg-black pointer-events-none"
            style={{ height: `${lidPct}%`, boxShadow: '0 28px 56px rgba(0,0,0,0.98)' }}
          />
          <div
            className="fixed bottom-0 left-0 right-0 bg-black pointer-events-none"
            style={{ height: `${lidPct}%`, boxShadow: '0 -28px 56px rgba(0,0,0,0.98)' }}
          />
        </>
      )}

      <div className="relative z-10 bg-gradient-to-b from-black/90 via-black/55 to-transparent px-4 sm:px-7 pt-4 pb-8 flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-mono font-bold backdrop-blur-md ${badgeTone}`}
            >
              {isWin ? <ShieldCheck className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
              {sequence.badge}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-black/75 border border-white/15 text-[11px] font-mono font-bold text-white">
              {beat.clockLabel}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-200 drop-shadow">
            <Film className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>{sequence.title}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isWin && !previewMode && onQuickRetry && elapsedSec >= 3.6 && (
            <button
              type="button"
              onClick={onQuickRetry}
              className="pointer-events-auto btn-hardware px-3.5 py-2 rounded-full bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-300/60 text-white font-bold text-xs flex items-center gap-1.5 shadow-xl backdrop-blur-md"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>立即重练</span>
              <span className="text-[10px] font-mono text-emerald-100">(R)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSkip}
            className="pointer-events-auto btn-hardware px-3.5 py-2 rounded-full bg-slate-950/85 hover:bg-slate-900 border border-white/25 text-white font-bold text-xs flex items-center gap-1.5 shadow-xl backdrop-blur-md"
          >
            <span>{previewMode ? '返回结局图鉴' : '跳过看勘验档案'}</span>
            <span className="text-[10px] font-mono text-amber-300">(Space)</span>
            <FastForward className="w-3.5 h-3.5 text-amber-300" />
          </button>
        </div>
      </div>

      <div className="relative z-10 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 sm:px-8 pt-10 pb-5">
        <div className="max-w-3xl mx-auto text-center space-y-2.5">
          <div className="text-base sm:text-xl font-black text-white tracking-wide leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
            {beat.headline}
          </div>
          {beat.factTag && (
            <div className="inline-flex items-center justify-center">
              <span className={`px-3.5 py-1 rounded-full border text-xs font-semibold backdrop-blur-md shadow-lg ${factTone}`}>
                {beat.factTag}
              </span>
            </div>
          )}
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
