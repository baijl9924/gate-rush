import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Droplets,
  Flame,
  Flashlight,
  Hand,
  Heart,
  Home,
  Map as MapIcon,
  Pause,
  Phone,
  Play,
  RotateCcw,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  Wind,
  ZapOff,
} from 'lucide-react';
import { ROOMMATE_ACTION_LABELS } from '../ai/fireAiClient';
import { getScenarioConfig } from '../config/scenarios';
import { computeObjectives, formatEscapeClock, pickCurrentGuidance } from '../sim/metrics';
import { SimState } from '../sim/types';

interface GameHudProps {
  state: SimState;
  paused: boolean;
  muted: boolean;
  pointerLocked: boolean;
  reduceMotion: boolean;
  voiceRate: number;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onToggleReduceMotion: () => void;
  onToggleVoiceRate: () => void;
  onRestart: () => void;
  onBackHome: () => void;
  onActionCrouch: () => void;
  onActionFlashlight: () => void;
  onActionInteract: () => void;
  onActionTestDoor: () => void;
  onActionSpray: (held: boolean) => void;
  onTouchMove: (forward: number, strafe: number) => void;
  onOpenPhone: () => void;
  onOpenRoommateAi: () => void;
  /** 非阻塞后台 AI 舍友实时慌乱反应/对错参半提议气泡（不暂停、不抢键盘） */
  aiRoommateBark?: { text: string; meta: string; stance?: 'wrong_myth' | 'right_instinct' } | null;
}

/**
 * 紧凑精致的《4F→1F 疏散示意图》实时小地图（完整容纳东/西 3D 防烟楼梯间与 404 高温门标注，绝不越界飞框！）
 */
const EvacuationMinimap: React.FC<{ state: SimState }> = React.memo(({ state }) => {
  const mapX = (wx: number) => ((Math.max(-32.8, Math.min(32.8, wx)) + 33.4) / 66.8) * 144 + 2;
  const mapY = (wz: number) => ((wz + 4.1) / 14.6) * 68 + 2;

  const px = mapX(state.player.x);
  const py = mapY(state.player.z);
  const rotDeg = (-state.player.yaw * 180) / Math.PI;

  const eastDoor = state.doors.find((d) => d.role === 'east_exit');
  const westDoor = state.doors.find((d) => d.role === 'west_exit');
  const hot404Door = state.doors.find((d) => d.role === 'hot_room');

  return (
    <div className="rounded-xl bg-[#071612]/90 border border-emerald-500/40 px-2 py-1.5 shadow-lg">
      <div className="flex items-center justify-between text-[10px] font-mono font-bold text-emerald-300/90 mb-0.5">
        <span>4F→1F 疏散图</span>
        <span className={state.powerOut ? 'text-amber-300 animate-pulse' : 'text-slate-400'}>
          {state.enteredStairwell ? '↓ 楼梯间' : state.powerOut ? '⚡ 断电' : '402层'}
        </span>
      </div>
      <svg width="148" height="72" viewBox="0 0 148 72" className="block">
        {/* 东/西 4F→1F 3D 防烟楼梯间延伸框 */}
        <rect
          x={mapX(-32.4)}
          y={mapY(-2.4)}
          width={mapX(-26.0) - mapX(-32.4)}
          height={mapY(2.2) - mapY(-2.4)}
          fill="#0b241d"
          stroke="#10b981"
          strokeWidth="0.9"
          strokeDasharray="2 1.5"
        />
        <rect
          x={mapX(26.0)}
          y={mapY(-2.4)}
          width={mapX(32.4) - mapX(26.0)}
          height={mapY(2.2) - mapY(-2.4)}
          fill="#0b241d"
          stroke="#10b981"
          strokeWidth="0.9"
          strokeDasharray="2 1.5"
        />
        {/* 52m 主走廊与 402 宿舍 */}
        <rect
          x={mapX(-26.0)}
          y={mapY(-2.4)}
          width={mapX(26.0) - mapX(-26.0)}
          height={mapY(2.2) - mapY(-2.4)}
          fill="#0f2922"
          stroke="#34d399"
          strokeWidth="1.1"
        />
        <rect
          x={mapX(-5.2)}
          y={mapY(2.2)}
          width={mapX(5.2) - mapX(-5.2)}
          height={mapY(9.8) - mapY(2.2)}
          fill="#10222e"
          stroke="#38bdf8"
          strokeWidth="1.1"
        />
        <text x={mapX(0)} y={mapY(6.4)} textAnchor="middle" fill="#94a3b8" fontSize="6.5" fontWeight="bold">
          402
        </text>
        {/* 404 起火寝室门标注（未试温前淡灰显示门牌，试温后红亮警示 404烫！） */}
        {hot404Door && (
          <>
            <rect
              x={mapX(hot404Door.x) - 6}
              y={mapY(-3.9)}
              width={12}
              height={6.5}
              fill={hot404Door.tested ? '#9a3412' : '#1e293b'}
              stroke={hot404Door.tested ? '#fb923c' : '#64748b'}
              strokeWidth="0.8"
            />
            <text
              x={mapX(hot404Door.x)}
              y={mapY(-2.85)}
              textAnchor="middle"
              fill={hot404Door.tested ? '#fed7aa' : '#94a3b8'}
              fontSize="4.8"
              fontWeight="bold"
            >
              {hot404Door.tested ? '404烫' : '404'}
            </text>
          </>
        )}
        <rect x={mapX(0) - 6} y={mapY(-3.9)} width={12} height={6.5} fill="#7f1d1d" stroke="#ef4444" strokeWidth="0.9" />
        <text x={mapX(0)} y={mapY(-2.85)} textAnchor="middle" fill="#fca5a5" fontSize="5">
          禁梯
        </text>
        <text
          x={mapX(-29.2)}
          y={mapY(0.4)}
          textAnchor="middle"
          fill={westDoor?.tested && westDoor.isHot ? '#f87171' : westDoor?.tested && westDoor.blockedByClutter ? '#facc15' : '#4ade80'}
          fontSize="5.2"
          fontWeight="bold"
        >
          {westDoor?.tested && westDoor.isHot ? '烫✕' : westDoor?.tested && westDoor.blockedByClutter ? '堵✕' : '1F↓'}
        </text>
        <text
          x={mapX(29.2)}
          y={mapY(0.4)}
          textAnchor="middle"
          fill={eastDoor?.tested && eastDoor.isHot ? '#f87171' : eastDoor?.tested && eastDoor.blockedByClutter ? '#facc15' : '#4ade80'}
          fontSize="5.2"
          fontWeight="bold"
        >
          {eastDoor?.tested && eastDoor.isHot ? '烫✕' : eastDoor?.tested && eastDoor.blockedByClutter ? '堵✕' : '1F↓'}
        </text>

        {state.interactables.map((it) => {
          if (it.used && it.kind !== 'balcony_window') return null;
          if (it.kind === 'water_bucket') return null;
          const col =
            it.kind === 'roommate'
              ? '#c084fc'
              : it.kind === 'sink_towel'
                ? '#38bdf8'
                : it.kind === 'extinguisher' || it.kind === 'breaker_box'
                  ? '#facc15'
                  : it.kind === 'neighbor_403'
                    ? '#fb923c'
                    : it.kind === 'alarm_box'
                      ? '#f87171'
                      : '#34d399';
          return <circle key={it.id} cx={mapX(it.x)} cy={mapY(it.z)} r={it.kind === 'roommate' || it.kind === 'neighbor_403' ? 2.8 : 2.3} fill={col} />;
        })}

        {/* 跟随跑动的室友实时位置小紫点 */}
        {state.companion.active && (
          <circle cx={mapX(state.companion.x)} cy={mapY(state.companion.z)} r="2.6" fill="#c084fc" stroke="#ffffff" strokeWidth="0.6" />
        )}

        {state.fires.map((f) => {
          if (f.intensity <= 0.05) return null;
          if (state.scenarioId === 'mystery_drill' && state.player.z > 2.2 && !state.doors[0]?.tested) {
            return null;
          }
          return (
            <circle
              key={f.id}
              cx={mapX(f.x)}
              cy={mapY(f.z)}
              r={2.2 + f.intensity * 1.9}
              fill="#f97316"
              opacity="0.92"
            />
          );
        })}

        <g transform={`translate(${px}, ${py}) rotate(${rotDeg})`}>
          <polygon points="0,-5 3.4,3.8 0,1.8 -3.4,3.8" fill="#ffffff" stroke="#22c55e" strokeWidth="0.9" />
        </g>
      </svg>
    </div>
  );
});

export const GameHud: React.FC<GameHudProps> = React.memo(({
  state,
  paused,
  muted,
  pointerLocked,
  reduceMotion,
  voiceRate,
  onTogglePause,
  onToggleMute,
  onToggleReduceMotion,
  onToggleVoiceRate,
  onRestart,
  onBackHome,
  onActionCrouch,
  onActionFlashlight,
  onActionInteract,
  onActionTestDoor,
  onActionSpray,
  onTouchMove,
  onOpenPhone,
  onOpenRoommateAi,
  aiRoommateBark,
}) => {
  // 默认展开完整清单（桌面端清晰可见每一步；随时可按 Tab 或点标题收起）
  const [checklistOpen, setChecklistOpen] = useState(true);
  const [mobileMapOpen, setMobileMapOpen] = useState(false);

  // 按 Tab 随时展开/收起详细清单
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setChecklistOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const cfg = getScenarioConfig(state.scenarioId);
  const p = state.player;
  const lowO2 = p.oxygen < 45;
  const objectives = computeObjectives(state);
  const guidance = pickCurrentGuidance(state, objectives);
  const doneCount = objectives.filter((o) => o.done).length;

  const toastStyle =
    state.toast?.tone === 'emerald'
      ? 'border-emerald-400/60 bg-emerald-950/92 text-emerald-100'
      : state.toast?.tone === 'amber'
        ? 'border-amber-400/60 bg-amber-950/92 text-amber-100'
        : state.toast?.tone === 'cyan'
          ? 'border-cyan-400/60 bg-cyan-950/92 text-cyan-100'
          : 'border-rose-500/75 bg-rose-950/94 text-rose-100';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
      {/* 顶部三锚点极简 HUD：左（体征+单行目标）· 中（轻浮提示）· 右（紧凑疏散图） */}
      <div className="flex items-start justify-between gap-3">
        {/* 左上：体征条 + 实时情景引导 + 可折叠清单 */}
        <div className="flex flex-col gap-2 w-[264px] sm:w-[298px]">
          <div data-hud-toolbar="true" className="pointer-events-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePause}
              aria-label="暂停演练"
              className="btn-hardware shrink-0 w-9 h-9 rounded-lg bg-slate-950/88 border border-white/15 flex items-center justify-center text-white"
            >
              {paused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            </button>

            <div
              className="shrink-0 flex items-center gap-1.5 px-2.5 h-9 rounded-lg bg-slate-950/88 border border-white/15 text-white tabular-nums whitespace-nowrap"
              title="已用时"
            >
              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="font-mono font-black text-sm">{formatEscapeClock(state.elapsedSec)}</span>
              {state.powerOut && <ZapOff className="w-3.5 h-3.5 text-rose-400 ml-0.5 shrink-0" />}
            </div>

            <button
              type="button"
              onClick={onOpenPhone}
              disabled={state.called119}
              aria-label={state.called119 ? '已拨打 119' : '拨打 119'}
              className={`btn-hardware shrink-0 whitespace-nowrap h-9 px-2.5 rounded-lg border flex items-center gap-1 text-xs font-black ${
                state.called119
                  ? 'bg-emerald-950/92 border-emerald-400/50 text-emerald-300'
                  : 'bg-red-600/95 border-red-300/70 text-white animate-pulse-soft'
              }`}
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              {state.called119 ? '已报警' : (
                <>
                  119<span className="hidden md:inline font-mono text-[10px] opacity-80 ml-0.5">G</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenRoommateAi}
              disabled={!state.companion.active}
              title={
                state.companion.active
                  ? '按 V 对 AI 舍友喊话分配 3D 协作任务'
                  : '先按 F 叫醒 402 下铺室友后解锁 AI 协作指挥'
              }
              aria-label="指挥 AI 舍友"
              className={`btn-hardware shrink-0 whitespace-nowrap h-9 px-2.5 rounded-lg border flex items-center gap-1 text-xs font-black ${
                state.companion.active
                  ? 'bg-purple-600/95 hover:bg-purple-500 border-purple-300/70 text-white'
                  : 'bg-slate-950/82 border-white/10 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>AI舍友</span>
              <span className="hidden md:inline font-mono text-[10px] opacity-80">V</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? '开启声音' : '静音'}
              className="btn-hardware shrink-0 w-9 h-9 rounded-lg bg-slate-950/88 border border-white/15 flex items-center justify-center text-white"
            >
              {muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-amber-400" />}
            </button>
          </div>

          {/* 纤细体征条（取消厚重卡片壳，直接融合进画面） */}
          <div className="space-y-1.5 px-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
            <div className="flex items-center gap-2">
              <Wind className={`w-3.5 h-3.5 shrink-0 ${lowO2 ? 'text-rose-400 animate-pulse' : 'text-sky-300'}`} />
              <div className="flex-1 h-1.5 rounded-full bg-slate-950/80 overflow-hidden border border-white/10">
                <div
                  className={`h-full w-full origin-left rounded-full ${
                    lowO2 ? 'bg-rose-500' : 'bg-sky-400'
                  }`}
                  style={{ transform: `scaleX(${(Math.max(0, Math.min(100, p.oxygen)) / 100).toFixed(3)})` }}
                />
              </div>
              <span className="w-8 text-right text-[11px] font-mono font-bold text-white tabular-nums">
                {Math.round(p.oxygen)}%
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Heart className={`w-3.5 h-3.5 shrink-0 ${p.health < 45 ? 'text-red-400 animate-pulse' : 'text-emerald-400'}`} />
              <div className="flex-1 h-1.5 rounded-full bg-slate-950/80 overflow-hidden border border-white/10">
                <div
                  className={`h-full w-full origin-left rounded-full ${
                    p.health < 45 ? 'bg-red-500' : 'bg-emerald-400'
                  }`}
                  style={{ transform: `scaleX(${(Math.max(0, Math.min(100, p.health)) / 100).toFixed(3)})` }}
                />
              </div>
              <span className="w-8 text-right text-[11px] font-mono font-bold text-white tabular-nums">
                {Math.round(p.health)}%
              </span>
            </div>

            {/* 紧凑单行状态图标（仅在状态生效时轻显，不再堆 5 个厚标签） */}
            <div className="flex items-center gap-2.5 text-[11px] font-bold pt-0.5">
              <span
                className={
                  p.crouching
                    ? 'text-emerald-300'
                    : p.inSmoke
                      ? 'text-rose-400 animate-pulse'
                      : p.sprinting
                        ? 'text-amber-300'
                        : 'text-slate-300'
                }
              >
                {p.crouching ? '● 低姿' : p.inSmoke ? '⚠ 站立吸烟·速蹲低' : p.sprinting ? '⚡ 疾跑' : '○ 直立'}
              </span>

              {state.roommateWoken && (
                <span className="inline-flex items-center gap-0.5 text-purple-300">
                  <Users className="w-3 h-3" /> {state.companion.taskLabel ? `室友:${state.companion.taskLabel}` : '室友'}
                </span>
              )}
              {p.hasWetTowel && (
                <span className="inline-flex items-center gap-0.5 text-sky-300">
                  <Droplets className="w-3 h-3" /> 湿巾
                </span>
              )}
              {p.hasExtinguisher && (
                <span className="inline-flex items-center gap-0.5 text-amber-300 font-mono">
                  <Flame className="w-3 h-3" /> {Math.round(p.extinguisherAmmo)}%
                </span>
              )}
              {p.flashlightOn && (
                <span className="inline-flex items-center gap-0.5 text-yellow-200">
                  <Flashlight className="w-3 h-3" />
                </span>
              )}
            </div>
          </div>

          {/* 实时情景引导 + 可折叠行动清单（桌面默认展开，Tab 收起；移动端显示单行当前指引） */}
          <div data-hud-toolbar="true" className="pointer-events-auto">
            <button
              type="button"
              onClick={() => setChecklistOpen((v) => !v)}
              className={`w-full flex items-start justify-between gap-2 px-3 py-2 rounded-xl border text-left transition-colors shadow-md ${
                guidance.urgent
                  ? 'bg-rose-950/92 border-rose-400/60 hover:border-rose-300'
                  : 'bg-slate-950/90 border-amber-400/35 hover:border-amber-300/70'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-wide text-slate-400">
                  <span className={guidance.urgent ? 'text-rose-300' : 'text-amber-300'}>
                    {guidance.urgent ? '⚠ 紧急指引' : '当前指引'}
                  </span>
                  <span className="font-mono">
                    ({doneCount}/{objectives.length})
                  </span>
                </div>
                <div
                  className={`text-xs font-bold leading-snug mt-0.5 ${
                    guidance.urgent ? 'text-rose-100' : 'text-amber-100'
                  }`}
                >
                  {guidance.text}
                </div>
              </div>
              <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 shrink-0 mt-0.5">
                Tab
                {checklistOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </span>
            </button>

            {checklistOpen && (
              <div className="hidden sm:block mt-1.5 rounded-xl bg-slate-950/90 border border-white/15 px-3 py-2 space-y-1.5 shadow-lg">
                {objectives.map((obj) => (
                  <div
                    key={obj.id}
                    className={`flex items-start gap-2 text-xs leading-snug ${
                      obj.done
                        ? 'text-emerald-400/75 line-through'
                        : obj.skipped
                          ? 'text-slate-500'
                          : 'text-slate-100'
                    }`}
                  >
                    {obj.done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <Circle
                        className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                          obj.skipped ? 'text-slate-600' : 'text-amber-400'
                        }`}
                      />
                    )}
                    <span>
                      {obj.label}
                      {obj.skipped && <span className="text-[10px] text-slate-500 ml-1">(已过)</span>}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 顶部中央：轻量化单行应急提示 & 119 救援倒计时（移动端位于引导栏下方居中，避免重叠） */}
        <div className="fixed top-[176px] left-1/2 -translate-x-1/2 w-[calc(100%-24px)] max-w-xs sm:static sm:translate-x-0 sm:w-auto sm:max-w-sm flex flex-col items-center gap-1.5">
          {state.called119 && state.activeWinGoal === 'shelter_rescue' && (
            <div className="px-3.5 py-1 rounded-full bg-emerald-950/85 border border-emerald-400/75 text-emerald-200 font-bold text-xs shadow-lg">
              {state.balconyWindowOpen
                ? `🚒 救援预计 ${Math.ceil(state.rescueTimerSec)}s 抵达（在阳台按 F 挥手电示意）`
                : '🚒 已报警 · 推开阳台窗呼救，让消防员看到你'}
            </div>
          )}

          {state.toast && (
            <div
              key={state.toast.id}
              className={`px-3.5 py-1.5 rounded-full border text-center shadow-lg ${toastStyle}`}
            >
              <div className="font-bold text-xs">{state.toast.text}</div>
              {state.toast.subtext && (
                <div className="text-[10px] opacity-85 mt-0.5 line-clamp-1">{state.toast.subtext}</div>
              )}
            </div>
          )}

          {aiRoommateBark ? (
            <div className="px-3.5 py-1.5 rounded-2xl bg-purple-950/94 border border-purple-400/65 text-purple-50 text-xs font-bold shadow-lg flex flex-col items-center gap-0.5 max-w-sm text-center">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>林远：“{aiRoommateBark.text}”</span>
              </div>
              <div className="flex items-center gap-2 text-[9px] font-mono text-purple-200/85">
                <span>普通室友提议·自行甄别</span>
                <span>·</span>
                <span className="text-amber-300">按 V 劝阻或分工</span>
                <span>·</span>
                <span>{aiRoommateBark.meta}</span>
              </div>
            </div>
          ) : (
            state.companion.active &&
            state.companion.task !== 'follow' && (
              <div className="px-3 py-1 rounded-full bg-indigo-950/90 border border-indigo-400/45 text-indigo-100 text-[11px] font-semibold shadow">
                林远执行中：{ROOMMATE_ACTION_LABELS[state.companion.task]}
              </div>
            )
          )}
        </div>

        {/* 右上：桌面端常驻疏散图 · 移动端可点击展开紧凑疏散图 */}
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            data-hud-toolbar="true"
            onClick={() => setMobileMapOpen((v) => !v)}
            aria-label="展开或收起 4F 疏散地图"
            className="pointer-events-auto sm:hidden btn-hardware h-9 px-2.5 rounded-lg bg-slate-950/80 border border-emerald-400/45 text-emerald-300 text-xs font-bold flex items-center gap-1"
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>{mobileMapOpen ? '收图' : '疏散图'}</span>
          </button>
          <div className={mobileMapOpen ? 'block' : 'hidden sm:block'}>
            <EvacuationMinimap state={state} />
          </div>
        </div>
      </div>

      {/* 屏幕中央：极简准星 + 窄巧火焰压制条 + 轻量按键交互胶囊 */}
      <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-center">
        {/* 窄巧火焰根部压制条（聚焦可拾取道具且尚未拿灭火器时暂让位，避免中央叠字！） */}
        {state.aimedFire && (!state.focused || p.hasExtinguisher) && (
          <div className="mb-3 flex flex-col items-center gap-1">
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-slate-950/90 border border-orange-400/50">
              <Flame className="w-3.5 h-3.5 text-orange-400 shrink-0" />
              <div className="w-24 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full w-full origin-left rounded-full ${
                    state.aimedFire.sprayingHit ? 'bg-emerald-400' : 'bg-gradient-to-r from-red-500 to-amber-400'
                  }`}
                  style={{
                    transform: `scaleX(${Math.max(0.04, Math.min(1, state.aimedFire.intensity)).toFixed(3)})`,
                  }}
                />
              </div>
              <span className="text-[11px] font-mono font-bold text-white tabular-nums">
                {Math.round(state.aimedFire.intensity * 100)}%
              </span>
            </div>
            <span className="text-[11px] font-bold text-amber-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {state.aimedFire.outOfControl
                ? '✕ 火势已失控，灭火器没用了——改道撤离或退回 402 关门待援'
                : state.aimedFire.sprayingHit
                ? '✓ 压制火源根部中… 持续喷射别中断'
                : p.hasExtinguisher
                  ? state.aimedFire.inRange
                    ? state.aimedFire.electricalLive
                      ? '⚡ 带电火源！最好先拉总闸断电再喷射'
                      : '已进入射程 · 对准火焰根部持续喷射'
                    : '靠近至 5m 内对准火焰根部灭火'
                  : state.aimedFire.electricalLive
                    ? '⚡ 带电电瓶起火！严禁泼水 · 火小可先拉总闸再用灭火器 · 火大就撤'
                    : '火小可用走廊灭火器扑救 · 没把握就撤'}
            </span>
          </div>
        )}

        {/* 极简呼吸准星 */}
        <div
          className={`w-2 h-2 rounded-full border-2 transition-transform ${
            state.aimedFire?.sprayingHit
              ? 'border-emerald-300 bg-emerald-400 scale-150'
              : state.focused
                ? 'border-amber-300 bg-amber-400/80 scale-125'
                : 'border-white/70 bg-white/15'
          }`}
        />

        {/* 轻量键帽交互提示（无厚重背景大盒子！） */}
        {state.focused && (
          <div data-hud-toolbar="true" className="pointer-events-auto mt-4 flex flex-col items-center gap-1.5">
            <div className="text-[11px] font-bold text-amber-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
              {state.focused.label}
            </div>
            <div className="flex items-center gap-2">
              {state.focused.secondaryHint && state.focused.type === 'door' && !state.focused.label.includes('电梯') && (
                <button
                  type="button"
                  onClick={onActionTestDoor}
                  className="btn-hardware px-3 py-1.5 rounded-full bg-amber-400/95 text-slate-950 font-black text-xs flex items-center gap-1 shadow-lg"
                >
                  <Hand className="w-3.5 h-3.5" />
                  T 试门温
                </button>
              )}
              <button
                type="button"
                onClick={onActionInteract}
                className="btn-hardware px-3 py-1.5 rounded-full bg-slate-950/92 border border-emerald-400/70 text-emerald-200 font-bold text-xs shadow-lg"
              >
                <span className="text-emerald-400 font-black mr-1">F</span>
                {state.focused.primaryHint.replace(/^按 F /, '')}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 底部：桌面端只留一行极轻提示（锁鼠标后淡隐，右下彻底清空！） · 手机端保留触控键 */}
      <div className="flex items-end justify-between gap-2">
        {/* 手机触控方向十字垫（仅小屏显示，补齐 onPointerCancel 防中断卡键） */}
        <div className="pointer-events-auto grid grid-cols-3 gap-1 md:hidden">
          <div />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchMove(1, 0);
            }}
            onPointerUp={() => onTouchMove(0, 0)}
            onPointerLeave={() => onTouchMove(0, 0)}
            onPointerCancel={() => onTouchMove(0, 0)}
            aria-label="前进"
            className="btn-hardware w-12 h-12 rounded-xl bg-slate-950/75 border border-white/20 text-white flex items-center justify-center"
          >
            <ArrowUp className="w-5 h-5" />
          </button>
          <div />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchMove(0, -1);
            }}
            onPointerUp={() => onTouchMove(0, 0)}
            onPointerLeave={() => onTouchMove(0, 0)}
            onPointerCancel={() => onTouchMove(0, 0)}
            aria-label="左移"
            className="btn-hardware w-12 h-12 rounded-xl bg-slate-950/75 border border-white/20 text-white flex items-center justify-center"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchMove(-1, 0);
            }}
            onPointerUp={() => onTouchMove(0, 0)}
            onPointerLeave={() => onTouchMove(0, 0)}
            onPointerCancel={() => onTouchMove(0, 0)}
            aria-label="后退"
            className="btn-hardware w-12 h-12 rounded-xl bg-slate-950/75 border border-white/20 text-white flex items-center justify-center"
          >
            <ArrowDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchMove(0, 1);
            }}
            onPointerUp={() => onTouchMove(0, 0)}
            onPointerLeave={() => onTouchMove(0, 0)}
            onPointerCancel={() => onTouchMove(0, 0)}
            aria-label="右移"
            className="btn-hardware w-12 h-12 rounded-xl bg-slate-950/75 border border-white/20 text-white flex items-center justify-center"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>

        {/* 桌面端：极细单行暗色按键微提示（居中底部，锁鼠标后自动淡化不打扰画面！） */}
        <div
          className={`hidden md:flex mx-auto items-center gap-2 px-3 py-1 rounded-full bg-slate-950/82 border border-white/15 text-[11px] text-slate-300 whitespace-nowrap transition-opacity ${
            pointerLocked ? 'opacity-45' : 'opacity-85'
          }`}
        >
          <span className={pointerLocked ? 'text-emerald-300 font-semibold' : 'text-sky-300 font-semibold'}>
            {pointerLocked ? 'FPS 自由视角 · Esc 暂停' : '拖拽/单击转视角 · Q/E 转向'}
          </span>
          <span className="opacity-40">|</span>
          <span>
            <strong className="text-white">WASD</strong> 走 · <strong className="text-white">Shift</strong> 跑 ·{' '}
            <strong className="text-emerald-300">C</strong> 低姿 · <strong className="text-yellow-200">L</strong> 手电 ·{' '}
            <strong className="text-amber-300">T</strong> 试温 · <strong className="text-sky-300">F</strong> 交互 ·{' '}
            <strong className="text-orange-300">Space</strong> 灭火 · <strong className="text-red-300">G</strong> 119 ·{' '}
            <strong className="text-purple-300">V</strong> AI舍友
          </span>
        </div>

        {/* 手机触控动作键（仅移动端/平板小屏显示，桌面端彻底隐藏不挡 3D 视野；底留空隙避开站点悬浮角标） */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5 mb-12 md:hidden">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onActionFlashlight}
              aria-label="手机手电筒"
              className={`btn-hardware h-11 px-3 rounded-xl font-black text-xs border shadow-lg flex items-center gap-1 ${
                p.flashlightOn
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-slate-950/80 text-slate-200 border-white/20'
              }`}
            >
              <Flashlight className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onActionCrouch}
              className={`btn-hardware h-11 px-3 rounded-xl font-black text-xs border shadow-lg whitespace-nowrap ${
                p.crouching
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                  : 'bg-slate-950/80 text-white border-white/20'
              }`}
            >
              {p.crouching ? '低姿中' : '弯腰低姿'}
            </button>
          </div>

          {p.hasExtinguisher && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                onActionSpray(true);
              }}
              onPointerUp={() => onActionSpray(false)}
              onPointerLeave={() => onActionSpray(false)}
              onPointerCancel={() => onActionSpray(false)}
              className="btn-hardware h-11 px-3.5 rounded-xl bg-amber-400 text-slate-950 font-black text-xs shadow-lg whitespace-nowrap"
            >
              🧯 喷射干粉
            </button>
          )}
        </div>
      </div>

      {/* 暂停遮罩 */}
      {paused && (
        <div className="pointer-events-auto fixed inset-0 z-30 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0b1019] border border-amber-400/40 p-6 shadow-2xl space-y-4">
            <div className="text-center">
              <div className="text-xs font-mono font-bold text-amber-400">DRILL PAUSED</div>
              <h2 className="text-2xl font-black text-white mt-1">演练已暂停</h2>
              <p className="text-xs text-slate-400 mt-1">{cfg.objectiveBrief}</p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="btn-hardware w-full h-12 rounded-xl bg-emerald-500 text-slate-950 font-black flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                继续火场演练
              </button>

              <button
                type="button"
                onClick={onRestart}
                className="btn-hardware w-full h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                重新开始本场景
              </button>

              <button
                type="button"
                onClick={onToggleVoiceRate}
                className="btn-hardware w-full h-11 rounded-xl bg-white/5 border border-white/10 text-slate-200 text-sm font-semibold flex items-center justify-between px-4"
              >
                <span>角色语音语速</span>
                <span className="text-sky-300 font-bold font-mono">
                  {voiceRate > 1.05 ? `紧凑 ${voiceRate.toFixed(1)}×` : '正常 1.0×'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleReduceMotion}
                className="btn-hardware w-full h-11 rounded-xl bg-white/5 border border-white/10 text-slate-200 text-sm font-semibold flex items-center justify-between px-4"
              >
                <span>减弱震动与闪烁</span>
                <span className={reduceMotion ? 'text-emerald-400 font-bold' : 'text-slate-400'}>
                  {reduceMotion ? '已开启' : '关闭'}
                </span>
              </button>

              <button
                type="button"
                onClick={onBackHome}
                className="btn-hardware w-full h-11 rounded-xl text-slate-400 hover:text-white text-sm font-semibold flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                返回首页
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
