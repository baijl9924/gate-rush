import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Circle,
  Clock,
  Droplets,
  Flame,
  Flashlight,
  Hand,
  Heart,
  Home,
  Pause,
  Play,
  RotateCcw,
  Users,
  Volume2,
  VolumeX,
  Wind,
  ZapOff,
} from 'lucide-react';
import { getScenarioConfig } from '../config/scenarios';
import { computeObjectives, formatEscapeClock } from '../sim/metrics';
import { SimState } from '../sim/types';

interface GameHudProps {
  state: SimState;
  paused: boolean;
  muted: boolean;
  pointerLocked: boolean;
  reduceMotion: boolean;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onToggleReduceMotion: () => void;
  onRestart: () => void;
  onBackHome: () => void;
  onActionCrouch: () => void;
  onActionFlashlight: () => void;
  onActionInteract: () => void;
  onActionTestDoor: () => void;
  onActionSpray: (held: boolean) => void;
  onTouchMove: (forward: number, strafe: number) => void;
}

/**
 * 贴在每扇高校宿舍门后的经典荧光绿《4F 楼层疏散示意图》实时小地图：
 * 展示 402 寝室、下铺室友、洗手台、电梯（禁）、已发现的高温/堵门标、实时火点与玩家朝向！
 */
const EvacuationMinimap: React.FC<{ state: SimState }> = ({ state }) => {
  const mapX = (wx: number) => ((wx + 16) / 32) * 164 + 2;
  const mapY = (wz: number) => ((wz + 4) / 14.5) * 78 + 3;

  const px = mapX(state.player.x);
  const py = mapY(state.player.z);
  const rotDeg = (-state.player.yaw * 180) / Math.PI;

  const eastDoor = state.doors.find((d) => d.role === 'east_exit');
  const westDoor = state.doors.find((d) => d.role === 'west_exit');

  return (
    <div className="rounded-xl bg-[#071612]/90 border border-emerald-500/45 backdrop-blur-md p-2 shadow-xl">
      <div className="flex items-center justify-between text-[10px] font-mono font-bold text-emerald-300 mb-1">
        <span>4F 疏散示意图</span>
        <span className={state.powerOut ? 'text-amber-300 animate-pulse' : 'text-slate-400'}>
          {state.powerOut ? '⚡ 断电中' : '你在 402层'}
        </span>
      </div>
      <svg width="168" height="84" viewBox="0 0 168 84" className="block">
        {/* 主疏散走廊 */}
        <rect
          x={mapX(-15.2)}
          y={mapY(-2.4)}
          width={mapX(15.2) - mapX(-15.2)}
          height={mapY(2.2) - mapY(-2.4)}
          fill="#0f2922"
          stroke="#34d399"
          strokeWidth="1.2"
        />
        {/* 402 宿舍房间 */}
        <rect
          x={mapX(-4.5)}
          y={mapY(2.2)}
          width={mapX(4.5) - mapX(-4.5)}
          height={mapY(9.8) - mapY(2.2)}
          fill="#10222e"
          stroke="#38bdf8"
          strokeWidth="1.2"
        />
        <text x={mapX(0)} y={mapY(6.3)} textAnchor="middle" fill="#94a3b8" fontSize="8" fontWeight="bold">
          402 室
        </text>
        {/* 电梯禁区 */}
        <rect x={mapX(-1.3)} y={mapY(-3.7)} width={14} height={8} fill="#7f1d1d" stroke="#ef4444" strokeWidth="1" />
        <text x={mapX(0)} y={mapY(-2.8)} textAnchor="middle" fill="#fca5a5" fontSize="6">
          禁梯
        </text>
        {/* 西安全出口状态（已知堵门/高温时实时变色标注！） */}
        <text
          x={mapX(-14.6)}
          y={mapY(0.3)}
          textAnchor="start"
          fill={westDoor?.tested && westDoor.isHot ? '#f87171' : westDoor?.tested && westDoor.blockedByClutter ? '#facc15' : '#4ade80'}
          fontSize="7"
          fontWeight="bold"
        >
          {westDoor?.tested && westDoor.isHot ? '烫✕' : westDoor?.tested && westDoor.blockedByClutter ? '堵✕' : 'EXIT'}
        </text>
        {/* 东安全出口状态 */}
        <text
          x={mapX(14.6)}
          y={mapY(0.3)}
          textAnchor="end"
          fill={eastDoor?.tested && eastDoor.isHot ? '#f87171' : eastDoor?.tested && eastDoor.blockedByClutter ? '#facc15' : '#4ade80'}
          fontSize="7"
          fontWeight="bold"
        >
          {eastDoor?.tested && eastDoor.isHot ? '烫✕' : eastDoor?.tested && eastDoor.blockedByClutter ? '堵✕' : 'EXIT'}
        </text>

        {/* 未使用的消防设施与室友（紫=室友，蓝=洗手台，黄=灭火器，红=手报） */}
        {state.interactables.map((it) => {
          if (it.used && it.kind !== 'balcony_window') return null;
          const col =
            it.kind === 'roommate'
              ? '#c084fc'
              : it.kind === 'sink_towel'
                ? '#38bdf8'
                : it.kind === 'extinguisher'
                  ? '#facc15'
                  : it.kind === 'alarm_box'
                    ? '#f87171'
                    : '#34d399';
          return <circle key={it.id} cx={mapX(it.x)} cy={mapY(it.z)} r={it.kind === 'roommate' ? 3.2 : 2.6} fill={col} />;
        })}

        {/* 活跃起火点（非剧透：盲盒场景在未出门且门温未测前隐藏走廊火点位置） */}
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
              r={2.5 + f.intensity * 2.2}
              fill="#f97316"
              opacity="0.92"
            />
          );
        })}

        {/* 玩家实时位置与朝向箭头 */}
        <g transform={`translate(${px}, ${py}) rotate(${rotDeg})`}>
          <polygon points="0,-5.5 3.8,4.2 0,2 -3.8,4.2" fill="#ffffff" stroke="#22c55e" strokeWidth="1" />
        </g>
      </svg>
    </div>
  );
};

export const GameHud: React.FC<GameHudProps> = ({
  state,
  paused,
  muted,
  pointerLocked,
  reduceMotion,
  onTogglePause,
  onToggleMute,
  onToggleReduceMotion,
  onRestart,
  onBackHome,
  onActionCrouch,
  onActionFlashlight,
  onActionInteract,
  onActionTestDoor,
  onActionSpray,
  onTouchMove,
}) => {
  const cfg = getScenarioConfig(state.scenarioId);
  const p = state.player;
  const lowO2 = p.oxygen < 45;
  const objectives = computeObjectives(state);

  const toastStyle =
    state.toast?.tone === 'emerald'
      ? 'border-emerald-400/80 bg-emerald-950/90 text-emerald-100'
      : state.toast?.tone === 'amber'
        ? 'border-amber-400/80 bg-amber-950/90 text-amber-100'
        : state.toast?.tone === 'cyan'
          ? 'border-cyan-400/80 bg-cyan-950/90 text-cyan-100'
          : 'border-rose-500/85 bg-rose-950/90 text-rose-100';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-2.5 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.65rem,env(safe-area-inset-top))]">
      {/* 顶部区域：生理体征 + 任务清单 + 倒计时 + 实时楼层疏散图 */}
      <div className="flex items-start justify-between gap-2">
        {/* 左上：暂停 + 血氧/生命值/姿态监测 + 实时应急任务清单 */}
        <div className="flex flex-col gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePause}
              aria-label="暂停演练"
              className="btn-hardware w-11 h-11 rounded-xl bg-[#0b1019]/90 border border-white/20 backdrop-blur-md flex items-center justify-center text-white"
            >
              {paused ? <Play className="w-5 h-5" /> : <Pause className="w-5 h-5" />}
            </button>

            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0b1019]/90 border border-white/20 backdrop-blur-md text-white tabular-nums">
              <Clock className="w-4 h-4 text-amber-400" />
              <span className="font-mono font-black text-base sm:text-lg">
                {formatEscapeClock(state.remainingSec)}
              </span>
              <span className="hidden md:inline text-[11px] font-bold text-slate-300">
                {cfg.name}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? '开启声音' : '静音'}
              className="btn-hardware w-11 h-11 rounded-xl bg-[#0b1019]/90 border border-white/20 backdrop-blur-md flex items-center justify-center text-white"
            >
              {muted ? <VolumeX className="w-5 h-5 text-slate-400" /> : <Volume2 className="w-5 h-5 text-amber-400" />}
            </button>
          </div>

          {/* 生理血氧 + 生命值 + 姿态装备卡 */}
          <div className="rounded-xl bg-[#0b1019]/90 border border-white/15 backdrop-blur-md px-3 py-2.5 w-[235px] sm:w-[278px] space-y-2">
            <div>
              <div className="flex items-center justify-between text-[11px] font-bold mb-0.5">
                <span className={`inline-flex items-center gap-1 ${lowO2 ? 'text-rose-400 animate-pulse' : 'text-sky-300'}`}>
                  <Wind className="w-3.5 h-3.5" />
                  血氧浓度 O₂
                </span>
                <span className="font-mono text-white tabular-nums">{Math.round(p.oxygen)}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-100 ${
                    lowO2 ? 'bg-rose-500' : 'bg-gradient-to-r from-sky-500 to-cyan-300'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, p.oxygen))}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[11px] font-bold mb-0.5">
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <Heart className="w-3.5 h-3.5" />
                  身体状况 HP
                </span>
                <span className="font-mono text-white tabular-nums">{Math.round(p.health)}%</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-[width] duration-100 ${
                    p.health < 45 ? 'bg-red-500' : 'bg-emerald-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, p.health))}%` }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-bold">
              <span
                className={`px-2 py-0.5 rounded-md ${
                  p.crouching
                    ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                    : p.inSmoke
                      ? 'bg-rose-500/30 text-rose-200 border border-rose-400 animate-pulse'
                      : p.sprinting
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-white/10 text-slate-300'
                }`}
              >
                {p.crouching
                  ? '✓ 低姿贴地 (0.78m)'
                  : p.inSmoke
                    ? '⚠ 站立吸烟！按 C 弯腰'
                    : p.sprinting
                      ? '⚡ 疾跑中 (耗氧↑)'
                      : '直立姿态 (1.62m)'}
              </span>

              {state.roommateWoken && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-200 border border-purple-400/40">
                  <Users className="w-3 h-3" />
                  已叫室友
                </span>
              )}

              {p.hasWetTowel && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-200 border border-sky-400/40">
                  <Droplets className="w-3 h-3" />
                  湿毛巾
                </span>
              )}

              {p.hasExtinguisher && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-200 border border-amber-400/40 font-mono">
                  <Flame className="w-3 h-3" />
                  干粉 {Math.round(p.extinguisherAmmo)}%
                </span>
              )}

              {state.powerOut && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/20 text-red-200 border border-red-400/40">
                  <ZapOff className="w-3 h-3" />
                  跳闸断电
                </span>
              )}
            </div>
          </div>

          {/* 实时应急行动清单（桌面端常驻，不挡视线，随时看清下一步救命动作！） */}
          <div className="hidden md:block rounded-xl bg-[#0b1019]/85 border border-white/15 backdrop-blur-md px-3 py-2 w-[278px] space-y-1">
            <div className="text-[10px] font-mono font-bold text-amber-300 tracking-wide">
              应急处置清单 · LIVE CHECKLIST
            </div>
            {objectives.map((obj) => (
              <div
                key={obj.id}
                className={`flex items-center gap-1.5 text-[11px] leading-snug ${
                  obj.done
                    ? 'text-emerald-400/80 line-through'
                    : obj.critical
                      ? 'text-amber-200 font-bold'
                      : 'text-slate-200'
                }`}
              >
                {obj.done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <Circle className={`w-3.5 h-3.5 shrink-0 ${obj.critical ? 'text-amber-400' : 'text-slate-500'}`} />
                )}
                <span>{obj.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* 顶部中央：实时消防反馈与场景 3 救援倒计时 */}
        <div className="hidden sm:flex flex-col items-center gap-1.5 max-w-md">
          {state.called119 && state.activeWinGoal === 'shelter_rescue' && (
            <div className="px-4 py-1.5 rounded-full bg-emerald-950/90 border border-emerald-400 text-emerald-200 font-black text-sm shadow-lg animate-pulse">
              🚒 119 消防云梯抵达倒计时：{Math.ceil(state.rescueTimerSec)} 秒（按 F 挥手引梯加速！）
            </div>
          )}

          {state.toast && (
            <div key={state.toast.id} className={`px-4 py-2 rounded-xl border backdrop-blur-md text-center shadow-xl ${toastStyle}`}>
              <div className="font-black text-sm">{state.toast.text}</div>
              {state.toast.subtext && <div className="text-[11px] opacity-90 mt-0.5">{state.toast.subtext}</div>}
            </div>
          )}
        </div>

        {/* 右上：宿舍门后同款绿色疏散小地图 */}
        <div className="hidden sm:block">
          <EvacuationMinimap state={state} />
        </div>
      </div>

      {/* 屏幕正中央：灭火瞄准压制条 + 战术准星 + 可直接点击的上下文交互卡片 */}
      <div className="fixed inset-0 pointer-events-none flex flex-col items-center justify-center">
        {/* 实时火焰根部压制进度条（对准明火时动态浮现，彻底解决灭火手感和复燃反馈！） */}
        {state.aimedFire && (
          <div className="mb-4 w-64 rounded-xl bg-[#0b1019]/90 border border-orange-400/60 backdrop-blur-md px-3.5 py-2 shadow-2xl">
            <div className="flex items-center justify-between text-[11px] font-bold mb-1">
              <span className="inline-flex items-center gap-1 text-orange-300">
                <Flame className="w-3.5 h-3.5" />
                {state.aimedFire.label}
              </span>
              <span className="font-mono text-white">{Math.round(state.aimedFire.intensity * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-75 ${
                  state.aimedFire.sprayingHit
                    ? 'bg-gradient-to-r from-emerald-400 to-sky-300'
                    : 'bg-gradient-to-r from-red-500 to-amber-400'
                }`}
                style={{ width: `${Math.max(4, Math.round(state.aimedFire.intensity * 100))}%` }}
              />
            </div>
            <div
              className={`mt-1 text-[10px] font-bold text-center ${
                state.aimedFire.sprayingHit
                  ? 'text-emerald-300'
                  : p.hasExtinguisher
                    ? 'text-amber-200'
                    : 'text-rose-300'
              }`}
            >
              {state.aimedFire.sprayingHit
                ? '✓ 命中火焰根部！持续按住 Space 彻底扑灭（停手会复燃！）'
                : p.hasExtinguisher
                  ? state.aimedFire.inRange
                    ? '已进入射程！按住 Space 喷射干粉压制根部'
                    : `距离 ${state.aimedFire.distance.toFixed(1)}m · 靠近至 5m 内按住 Space 喷射`
                  : '前方明火挡路！先去走廊消防箱取干粉灭火器 (F)'}
            </div>
          </div>
        )}

        <div
          className={`w-2.5 h-2.5 rounded-full border-2 transition-transform ${
            state.aimedFire?.sprayingHit
              ? 'border-emerald-300 bg-emerald-400 scale-150'
              : state.focused
                ? 'border-amber-300 bg-amber-400/75 scale-125'
                : 'border-white/75 bg-white/20'
          }`}
        />

        {state.focused && (
          <div className="pointer-events-auto mt-5 rounded-xl bg-[#0b1019]/90 border border-amber-400/55 backdrop-blur-md px-4 py-2.5 text-center shadow-2xl max-w-xs space-y-2">
            <div className="text-xs font-mono font-bold text-amber-300">{state.focused.label}</div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {state.focused.secondaryHint && state.focused.type === 'door' && !state.focused.label.includes('电梯') && (
                <button
                  type="button"
                  onClick={onActionTestDoor}
                  className="btn-hardware px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1 shadow"
                >
                  <Hand className="w-3.5 h-3.5" />
                  [T] 手背试门温
                </button>
              )}
              <button
                type="button"
                onClick={onActionInteract}
                className="btn-hardware px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-black text-xs shadow"
              >
                [F] {state.focused.primaryHint.replace(/^按 F /, '')}
              </button>
            </div>
            {state.focused.secondaryHint && (
              <div className="text-[11px] text-slate-300">{state.focused.secondaryHint}</div>
            )}
          </div>
        )}
      </div>

      {/* 底部：桌面快捷操作条 + 手机端触控移动与动作大按键 */}
      <div className="flex items-end justify-between gap-2">
        {/* 手机触控方向十字垫（48px 大触控靶区，留足右侧动作键间距） */}
        <div className="pointer-events-auto grid grid-cols-3 gap-1 sm:hidden">
          <div />
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchMove(1, 0);
            }}
            onPointerUp={() => onTouchMove(0, 0)}
            onPointerLeave={() => onTouchMove(0, 0)}
            aria-label="前进"
            className="btn-hardware w-12 h-12 rounded-xl bg-[#0b1019]/85 border border-white/25 text-white flex items-center justify-center"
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
            aria-label="左移"
            className="btn-hardware w-12 h-12 rounded-xl bg-[#0b1019]/85 border border-white/25 text-white flex items-center justify-center"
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
            aria-label="后退"
            className="btn-hardware w-12 h-12 rounded-xl bg-[#0b1019]/85 border border-white/25 text-white flex items-center justify-center"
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
            aria-label="右移"
            className="btn-hardware w-12 h-12 rounded-xl bg-[#0b1019]/85 border border-white/25 text-white flex items-center justify-center"
          >
            <ArrowRight className="w-5 h-5" />
          </button>
        </div>

        {/* 桌面端底部操作提示条（动态反映鼠标锁定状态，单行利落不折行） */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-2 rounded-xl bg-[#0b1019]/85 border border-white/15 backdrop-blur-md text-[11px] text-slate-300 whitespace-nowrap">
          <span
            className={`px-2 py-0.5 rounded-md font-bold shrink-0 ${
              pointerLocked
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-amber-500/15 text-amber-200 border border-amber-400/30'
            }`}
          >
            {pointerLocked ? '自由鼠标视角 (Esc 释放)' : '点画面锁鼠标 / Q E 转向'}
          </span>
          <span>
            <strong className="text-white">WASD</strong> 移动 ·{' '}
            <strong className="text-white">Shift</strong> 疾跑 ·{' '}
            <strong className="text-emerald-300">C</strong> 低姿 ·{' '}
            <strong className="text-yellow-300">L</strong> 手电 ·{' '}
            <strong className="text-amber-300">T</strong> 测温 ·{' '}
            <strong className="text-sky-300">F</strong> 交互 ·{' '}
            <strong className="text-orange-300">Space</strong> 灭火
          </span>
        </div>

        {/* 右下：手电 + 弯腰 + 灭火器喷射（手机端自动竖向分组，绝不与方向垫重叠！） */}
        <div className="pointer-events-auto flex flex-col sm:flex-row items-end sm:items-center gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={onActionFlashlight}
              aria-label="手机手电筒"
              className={`btn-hardware h-11 sm:h-14 px-3 sm:px-3.5 rounded-xl font-black text-xs sm:text-sm border shadow-lg flex items-center gap-1.5 ${
                p.flashlightOn
                  ? 'bg-amber-400 text-slate-950 border-amber-200'
                  : 'bg-[#0b1019]/90 text-slate-200 border-white/25'
              }`}
            >
              <Flashlight className="w-4 h-4" />
              <span className="hidden sm:inline">{p.flashlightOn ? '手电开 (L)' : '手电 (L)'}</span>
            </button>

            <button
              type="button"
              onClick={onActionCrouch}
              className={`btn-hardware h-11 sm:h-14 px-3 sm:px-4 rounded-xl font-black text-xs sm:text-sm border shadow-lg whitespace-nowrap ${
                p.crouching
                  ? 'bg-emerald-500 text-slate-950 border-emerald-200'
                  : 'bg-[#0b1019]/90 text-white border-white/25'
              }`}
            >
              {p.crouching ? '低姿中 (C)' : '弯腰低姿 (C)'}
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
              className="btn-hardware h-11 sm:h-14 px-3.5 sm:px-4 rounded-xl bg-amber-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg whitespace-nowrap"
            >
              🧯 喷射干粉 (Space)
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
                返回场景选择
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
