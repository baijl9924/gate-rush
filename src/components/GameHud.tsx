import React from 'react';
import {
  AlertTriangle,
  Bus,
  Camera,
  Car,
  Cat,
  CheckCircle2,
  Clock,
  Footprints,
  OctagonX,
  Pause,
  ShieldAlert,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GAME_DURATION_SEC, LANE_DEFS } from '../config/constants';
import { LEVEL_CONFIGS } from '../config/levels';
import type { CameraPreset } from '../render/threeRenderer';
import { formatCampusClock } from '../sim/metrics';
import type { RequestedSignal, SimState } from '../sim/types';

export interface HudSnapshot {
  levelId: SimState['levelId'];
  seed: number;
  elapsedSec: number;
  signalPhase: SimState['signal']['phase'];
  signalTarget: SimState['signal']['targetPhase'];
  yellowRemaining: number;
  tidalActiveRemaining: number;
  tidalCooldownRemaining: number;
  busPriorityUsesLeft: number;
  hasApproachingBus: boolean;
  catBlocking: boolean;
  ewQueue: number;
  nsQueue: number;
  ewWarn: boolean;
  nsWarn: boolean;
  onTimeCommuters: number;
  lateCommuters: number;
  deadlockCount: number;
  deadlockTimer: number;
  busesOnTime: number;
  busesPassed: number;
  maxQueueLength: number;
  tutorialEnabled: boolean;
  tutorialStep: SimState['tutorialStep'];
  announcement: SimState['announcement'];
  finished: boolean;
}

export function extractHudSnapshot(state: SimState, hasApproachingBus: boolean): HudSnapshot {
  const q = state.laneQueueCounts;
  const ewQueue = q.EW_EB_CAR + q.EW_WB_CAR + q.EW_EB_DELIVERY + q.EW_WB_DELIVERY;
  const nsQueue = q.NS_PED + q.NS_EBIKE + q.NS_TIDAL;
  const ewWarn =
    q.EW_EB_CAR >= LANE_DEFS.EW_EB_CAR.congestionWarnCount ||
    q.EW_WB_CAR >= LANE_DEFS.EW_WB_CAR.congestionWarnCount ||
    q.EW_EB_DELIVERY >= LANE_DEFS.EW_EB_DELIVERY.congestionWarnCount ||
    q.EW_WB_DELIVERY >= LANE_DEFS.EW_WB_DELIVERY.congestionWarnCount;
  const nsWarn =
    q.NS_PED >= LANE_DEFS.NS_PED.congestionWarnCount ||
    q.NS_EBIKE >= LANE_DEFS.NS_EBIKE.congestionWarnCount;

  return {
    levelId: state.levelId,
    seed: state.seed,
    elapsedSec: state.elapsedSec,
    signalPhase: state.signal.phase,
    signalTarget: state.signal.targetPhase,
    yellowRemaining: state.signal.yellowRemaining,
    tidalActiveRemaining: state.tidal.activeRemaining,
    tidalCooldownRemaining: state.tidal.cooldownRemaining,
    busPriorityUsesLeft: state.busPriorityUsesLeft,
    hasApproachingBus,
    catBlocking: state.cat !== null && state.cat.phase !== 'fleeing',
    ewQueue,
    nsQueue,
    ewWarn,
    nsWarn,
    onTimeCommuters: state.metrics.onTimeCommuters,
    lateCommuters: state.metrics.lateCommuters,
    deadlockCount: state.metrics.deadlockCount,
    deadlockTimer: state.deadlockTimer,
    busesOnTime: state.metrics.busesOnTime,
    busesPassed: state.metrics.busesPassed,
    maxQueueLength: state.metrics.maxQueueLength,
    tutorialEnabled: state.tutorialEnabled,
    tutorialStep: state.tutorialStep,
    announcement: state.announcement,
    finished: state.finished,
  };
}

const CAMERA_OPTIONS: ReadonlyArray<{ id: CameraPreset; label: string }> = [
  { id: 'street', label: '现场视角' },
  { id: 'diorama', label: '3/4 沙盘' },
  { id: 'isometric', label: '45° 立体' },
  { id: 'tactical', label: '高空俯视' },
];

interface GameHudTopProps {
  hud: HudSnapshot;
  muted: boolean;
  cameraPreset: CameraPreset;
  onChangeCamera: (preset: CameraPreset) => void;
  onToggleMute: () => void;
  onPause: () => void;
}

export const GameHudTop: React.FC<GameHudTopProps> = React.memo(
  ({ hud, muted, cameraPreset, onChangeCamera, onToggleMute, onPause }) => {
    const level = LEVEL_CONFIGS[hud.levelId];
    const remainingSec = Math.max(0, Math.ceil(GAME_DURATION_SEC - hud.elapsedSec));
    const remMin = Math.floor(remainingSec / 60);
    const remSecStr = String(remainingSec % 60).padStart(2, '0');
    const isFinalSprint = remainingSec <= 25;

    return (
      <header className="w-full max-w-6xl mx-auto px-2.5 sm:px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-1.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onPause}
            aria-label="暂停菜单"
            className="btn-hardware min-h-[42px] min-w-[42px] rounded-xl bg-[#1A202C] border border-[#2D3648] text-[#F5F2EA] flex items-center justify-center hover:bg-[#232B3A]"
          >
            <Pause className="w-4 h-4" />
          </button>

          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border ${
              isFinalSprint
                ? 'bg-[#3B1519] border-[#E5484D] text-[#FFD6D9]'
                : 'bg-[#1A202C] border-[#2D3648] text-[#F5F2EA]'
            }`}
          >
            <Clock
              className={`w-4 h-4 ${isFinalSprint ? 'text-[#E5484D]' : 'text-[#F5B700]'}`}
            />
            <span className="font-mono font-black text-base sm:text-lg tabular-nums tracking-tight">
              {formatCampusClock(hud.elapsedSec)}
            </span>
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-[#12161E] text-[#9BA5B7] font-mono tabular-nums">
              {remMin}:{remSecStr}
            </span>
          </div>

          <span className="hidden md:inline-flex items-center px-2.5 py-1.5 rounded-xl bg-[#1A202C] text-[#F5B700] text-xs font-extrabold border border-[#2D3648] truncate">
            {level.badge} {level.name}
          </span>
        </div>

        {/* 桌面端 3D 相机预设切换 */}
        <div className="hidden sm:flex items-center gap-1 bg-[#1A202C] border border-[#2D3648] rounded-xl p-1">
          <Camera className="w-3.5 h-3.5 text-[#9BA5B7] ml-1.5 mr-0.5" />
          {CAMERA_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeCamera(opt.id)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                cameraPreset === opt.id
                  ? 'bg-[#F5B700] text-[#12161E]'
                  : 'text-[#C4CCD9] hover:bg-[#232B3A]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* 右侧核心计数 + 静音 */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#1A202C] border border-[#2D3648] text-xs sm:text-sm font-extrabold font-mono tabular-nums">
            <span
              className="inline-flex items-center gap-1 text-[#16C47F]"
              title={level.commuterOnTimeLabel}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              {hud.onTimeCommuters}
            </span>
            <span
              className="inline-flex items-center gap-1 text-[#F5B700]"
              title={level.commuterLateLabel}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              {hud.lateCommuters}
            </span>
            <span
              className={`inline-flex items-center gap-1 ${
                hud.deadlockCount > 0 ? 'text-[#E5484D]' : 'text-[#8B95A8]'
              }`}
              title="保安出动次数"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {hud.deadlockCount}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? '开启音效' : '静音'}
            className="btn-hardware min-h-[42px] min-w-[42px] rounded-xl bg-[#1A202C] border border-[#2D3648] text-[#F5F2EA] flex items-center justify-center hover:bg-[#232B3A]"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-[#8B95A8]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#F5B700]" />
            )}
          </button>
        </div>
      </header>
    );
  }
);
GameHudTop.displayName = 'GameHudTop';

interface TutorialOverlayProps {
  enabled: boolean;
  step: SimState['tutorialStep'];
  onSkip: () => void;
}

const TUTORIAL_COPY = {
  switch_signal: {
    stepNum: '第 1 步 / 共 3 步',
    title: '切换信号放行早八学生',
    body: '点击下方「南北人车」或直接点 3D 红绿灯柱，经 2 秒黄灯清空后放行过街人流。',
  },
  open_tidal: {
    stepNum: '第 2 步 / 共 3 步',
    title: '开启潮汐电动车通道',
    body: '点击「开潮汐通道」自动降下 3D 锥桶，打开 20 秒双道分流并提速。',
  },
  bus_priority: {
    stepNum: '第 3 步 / 共 3 步',
    title: '给黄色校巴开启绿波直通',
    body: '直接点击画面里发光的 3D 校巴，或按下方「校巴绿波」让它优先通过路口。',
  },
} as const;

export const TutorialOverlay: React.FC<TutorialOverlayProps> = React.memo(
  ({ enabled, step, onSkip }) => {
    if (!enabled || step === 'done') return null;
    const copy = TUTORIAL_COPY[step];

    return (
      <div className="pointer-events-auto absolute left-3 right-3 bottom-3 z-20 bg-[#12161E]/94 backdrop-blur-md text-[#F5F2EA] rounded-2xl px-4 py-3 shadow-2xl border border-[#F5B700]/75 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#F5B700] text-[#12161E] text-[11px] font-black">
              {copy.stepNum}
            </span>
            <span className="font-extrabold text-sm text-[#F5F2EA] truncate">{copy.title}</span>
          </div>
          <p className="text-xs text-[#C4CCD9] mt-1 leading-snug">{copy.body}</p>
        </div>
        <button
          type="button"
          onClick={onSkip}
          className="shrink-0 text-xs font-bold text-[#C4CCD9] hover:text-white px-3 py-1.5 rounded-lg bg-[#232B3A] border border-[#364154]"
        >
          跳过引导
        </button>
      </div>
    );
  }
);
TutorialOverlay.displayName = 'TutorialOverlay';

interface ControlDeckProps {
  hud: HudSnapshot;
  cameraPreset: CameraPreset;
  onCycleCamera: () => void;
  onSetSignal: (target: RequestedSignal) => void;
  onActivateTidal: () => void;
  onTriggerBusPriority: () => void;
  onShooCat: () => void;
}

export const ControlDeck: React.FC<ControlDeckProps> = React.memo(
  ({
    hud,
    cameraPreset,
    onCycleCamera,
    onSetSignal,
    onActivateTidal,
    onTriggerBusPriority,
    onShooCat,
  }) => {
    const phase = hud.signalPhase;
    const targetPhase = hud.signalTarget;
    const tidalActive = hud.tidalActiveRemaining > 0;
    const tidalCooling = hud.tidalCooldownRemaining > 0;

    const ewActive = phase === 'EW_GREEN' || (phase === 'EW_YELLOW' && targetPhase !== 'NS_GREEN');
    const nsActive = phase === 'NS_GREEN' || (phase === 'NS_YELLOW' && targetPhase !== 'EW_GREEN');
    const allRedActive = phase === 'ALL_RED';
    const isYellow = phase === 'EW_YELLOW' || phase === 'NS_YELLOW';

    const highlightSignal = hud.tutorialEnabled && hud.tutorialStep === 'switch_signal';
    const highlightTidal = hud.tutorialEnabled && hud.tutorialStep === 'open_tidal';
    const highlightBus =
      (hud.tutorialEnabled && hud.tutorialStep === 'bus_priority') ||
      (hud.hasApproachingBus && hud.busPriorityUsesLeft > 0);

    const camLabel =
      cameraPreset === 'street'
        ? '现场视角'
        : cameraPreset === 'diorama'
          ? '3/4 沙盘'
          : cameraPreset === 'isometric'
            ? '45° 立体'
            : '高空俯视';

    return (
      <div className="w-full max-w-xl lg:max-w-sm mx-auto px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-1 space-y-2 shrink-0">
        {hud.catBlocking && (
          <button
            type="button"
            onClick={onShooCat}
            className="btn-hardware w-full min-h-[48px] rounded-xl bg-orange-500 hover:bg-orange-400 text-[#12161E] font-black text-sm shadow-[0_3px_0_#9A3412] flex items-center justify-center gap-2"
          >
            <Cat className="w-5 h-5" />
            <span>校园橘猫占道，点 3D 猫猫或点此赶走</span>
          </button>
        )}

        {/* 第一排：三大物理实体按键风格相位开关（全部 >= 56px） */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            aria-pressed={ewActive}
            onClick={() => onSetSignal('EW_GREEN')}
            className={`btn-hardware min-h-[56px] rounded-xl border-2 px-2 py-1.5 flex flex-col items-center justify-center font-extrabold ${
              ewActive
                ? 'bg-[#16C47F] border-[#16C47F] text-[#0B1F16] shadow-[0_3px_0_#0D7D50]'
                : phase === 'NS_YELLOW' && targetPhase === 'EW_GREEN'
                  ? 'bg-[#F5B700] border-[#F5B700] text-[#12161E]'
                  : 'bg-[#1A202C] border-[#2D3648] text-[#F5F2EA] shadow-[0_3px_0_#0D1017] hover:bg-[#232B3A]'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] leading-tight">
              <Car className="w-4 h-4 shrink-0" />
              <span>东西车行</span>
            </span>
            <span
              className={`text-[11px] font-bold mt-0.5 font-mono tabular-nums ${
                ewActive
                  ? 'text-[#0B1F16]/85'
                  : hud.ewWarn
                    ? 'text-[#FF6B6F] font-black'
                    : 'text-[#9BA5B7]'
              }`}
            >
              {phase === 'NS_YELLOW' && targetPhase === 'EW_GREEN'
                ? `黄灯 ${hud.yellowRemaining.toFixed(1)}s`
                : `排队 ${hud.ewQueue}${hud.ewWarn ? ' 拥堵' : ''}`}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={nsActive}
            onClick={() => onSetSignal('NS_GREEN')}
            className={`btn-hardware min-h-[56px] rounded-xl border-2 px-2 py-1.5 flex flex-col items-center justify-center font-extrabold ${
              nsActive
                ? 'bg-[#16C47F] border-[#16C47F] text-[#0B1F16] shadow-[0_3px_0_#0D7D50]'
                : phase === 'EW_YELLOW' && targetPhase === 'NS_GREEN'
                  ? 'bg-[#F5B700] border-[#F5B700] text-[#12161E]'
                  : 'bg-[#1A202C] border-[#2D3648] text-[#F5F2EA] shadow-[0_3px_0_#0D1017] hover:bg-[#232B3A]'
            } ${highlightSignal ? 'animate-pulse-gold border-[#F5B700]' : ''}`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] leading-tight">
              <Footprints className="w-4 h-4 shrink-0" />
              <span>南北人车</span>
            </span>
            <span
              className={`text-[11px] font-bold mt-0.5 font-mono tabular-nums ${
                nsActive
                  ? 'text-[#0B1F16]/85'
                  : hud.nsWarn
                    ? 'text-[#FF6B6F] font-black'
                    : 'text-[#9BA5B7]'
              }`}
            >
              {phase === 'EW_YELLOW' && targetPhase === 'NS_GREEN'
                ? `黄灯 ${hud.yellowRemaining.toFixed(1)}s`
                : `排队 ${hud.nsQueue}${hud.nsWarn ? ' 拥堵' : ''}`}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={allRedActive}
            onClick={() => onSetSignal('ALL_RED')}
            className={`btn-hardware min-h-[56px] rounded-xl border-2 px-2 py-1.5 flex flex-col items-center justify-center font-extrabold ${
              allRedActive
                ? 'bg-[#E5484D] border-[#E5484D] text-white shadow-[0_3px_0_#991B1B]'
                : 'bg-[#1A202C] border-[#2D3648] text-[#E2E8F0] shadow-[0_3px_0_#0D1017] hover:border-[#E5484D]/70'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] leading-tight">
              <OctagonX className="w-4 h-4 shrink-0" />
              <span>全红清空</span>
            </span>
            <span
              className={`text-[11px] font-bold mt-0.5 font-mono tabular-nums ${
                allRedActive ? 'text-red-100' : 'text-[#9BA5B7]'
              }`}
            >
              {isYellow ? `过渡 ${hud.yellowRemaining.toFixed(1)}s` : '清空冲突区'}
            </span>
          </button>
        </div>

        {/* 第二排：潮汐通道 & 校巴绿波 */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={tidalActive || tidalCooling}
            onClick={onActivateTidal}
            className={`btn-hardware min-h-[56px] rounded-xl border-2 px-3 py-1.5 flex flex-col items-center justify-center font-extrabold ${
              tidalActive
                ? 'bg-[#16C47F]/15 border-[#16C47F] text-[#34D399] cursor-default'
                : tidalCooling
                  ? 'bg-[#151A23] border-[#242C3B] text-[#64748B] cursor-not-allowed'
                  : 'bg-[#0F9D7A] hover:bg-[#14B58D] border-[#16C47F] text-[#091A14] shadow-[0_3px_0_#095E49]'
            } ${highlightTidal ? 'animate-pulse-gold' : ''}`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] leading-tight">
              <Zap className="w-4 h-4 shrink-0" />
              <span>{tidalActive ? '潮汐运行中' : '开潮汐通道'}</span>
            </span>
            <span className="text-[11px] font-bold opacity-90 mt-0.5 font-mono tabular-nums">
              {tidalActive
                ? `剩余 ${Math.ceil(hud.tidalActiveRemaining)}s`
                : tidalCooling
                  ? `冷却 ${Math.ceil(hud.tidalCooldownRemaining)}s`
                  : '电动车双道 20s'}
            </span>
          </button>

          <button
            type="button"
            disabled={hud.busPriorityUsesLeft <= 0 || !hud.hasApproachingBus}
            onClick={onTriggerBusPriority}
            className={`btn-hardware min-h-[56px] rounded-xl border-2 px-3 py-1.5 flex flex-col items-center justify-center font-extrabold ${
              hud.hasApproachingBus && hud.busPriorityUsesLeft > 0
                ? 'bg-[#F5B700] hover:bg-[#FFC724] border-[#F5B700] text-[#12161E] shadow-[0_3px_0_#A17400]'
                : 'bg-[#151A23] border-[#242C3B] text-[#64748B] cursor-not-allowed'
            } ${highlightBus ? 'animate-pulse-gold' : ''}`}
          >
            <span className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] leading-tight">
              <Bus className="w-4 h-4 shrink-0" />
              <span>校巴绿波 (余{hud.busPriorityUsesLeft})</span>
            </span>
            <span className="text-[11px] font-bold opacity-90 mt-0.5">
              {hud.busPriorityUsesLeft <= 0
                ? '本局已用完'
                : hud.hasApproachingBus
                  ? '校巴接近，点此直通'
                  : '等待校巴驶入'}
            </span>
          </button>
        </div>

        {/* 移动端切视角条 */}
        <div className="flex sm:hidden items-center justify-between text-[11px] text-[#9BA5B7] px-1">
          <span>单指拖拽旋转 3D 视角</span>
          <button
            type="button"
            onClick={onCycleCamera}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1A202C] border border-[#2D3648] text-[#F5B700] font-bold"
          >
            <Camera className="w-3 h-3" />
            <span>视角：{camLabel}</span>
          </button>
        </div>

        {/* 桌面端快捷键提示（单行整齐不折断） */}
        <div className="hidden lg:flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-[#8B95A8] px-1 pt-1">
          <span className="whitespace-nowrap">1/2/3 切灯</span>
          <span className="whitespace-nowrap">Space 翻转</span>
          <span className="whitespace-nowrap">Q 潮汐</span>
          <span className="whitespace-nowrap">E 绿波</span>
          <span className="whitespace-nowrap">C 赶猫</span>
          <span className="whitespace-nowrap">V 切视角</span>
        </div>
      </div>
    );
  }
);
ControlDeck.displayName = 'ControlDeck';
