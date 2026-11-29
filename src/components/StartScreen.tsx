import React from 'react';
import { AlertTriangle, Flame, Hand, Play, ShieldAlert, Wind } from 'lucide-react';
import { SCENARIOS, ScenarioId } from '../config/scenarios';

interface StartScreenProps {
  selectedScenario: ScenarioId;
  onSelectScenario: (id: ScenarioId) => void;
  onStart: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  selectedScenario,
  onSelectScenario,
  onStart,
}) => {
  const current = SCENARIOS.find((s) => s.id === selectedScenario) ?? SCENARIOS[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-3 sm:p-8 lg:p-12 overflow-y-auto">
      <div className="fixed inset-0 bg-gradient-to-r from-[#090d14]/90 via-[#090d14]/45 to-transparent pointer-events-none" />

      <div className="pointer-events-auto relative w-full max-w-[468px] my-auto rounded-2xl border border-amber-500/40 bg-[#0b1019]/95 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* 顶部应急警示消防红 + 安全出口绿装饰条 */}
        <div className="h-1.5 w-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500" />

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between text-xs font-mono font-bold">
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              HACK4GOOD 防灾应急 · 3D 实景演练
            </span>
            <span className="text-emerald-400">SMOKE ESCAPE 3D</span>
          </div>

          <div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              3 分钟宿舍火场逃生
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              凌晨 402 宿舍楼突发浓烟火灾！这不是游戏套皮，而是一次<strong className="text-amber-300">真实第一人称 3D 火场演练</strong>：亲历浓烟压顶弯腰低姿、手背试门温防轰燃、干粉灭火器实战与烈火封门固守待援。
            </p>
          </div>

          {/* 3 大真实高校宿舍火情演练场景 */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-400">
              选择真实高校火情演练场景（点击实时预览走廊火情）
            </div>
            <div className="grid grid-cols-3 gap-2">
              {SCENARIOS.map((sc) => {
                const active = sc.id === selectedScenario;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onSelectScenario(sc.id)}
                    className={`btn-hardware text-left rounded-xl p-2.5 border transition-all ${
                      active
                        ? 'bg-amber-500/20 border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                        : 'bg-slate-900/90 border-white/10 hover:bg-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-[10px] font-mono font-bold ${
                          active ? 'text-amber-300' : 'text-slate-400'
                        }`}
                      >
                        {sc.clockText}
                      </span>
                      <Flame className={`w-3.5 h-3.5 ${active ? 'text-orange-400' : 'text-slate-500'}`} />
                    </div>
                    <div className="text-xs font-bold text-white leading-snug line-clamp-2">
                      {sc.name.replace(/^场景 \d · /, '')}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">{sc.difficulty}</div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-slate-900/95 border border-white/10 p-3 space-y-1">
              <div className="text-xs text-slate-200 leading-relaxed">{current.summary}</div>
              <div className="text-[11px] font-bold text-emerald-300">{current.realLesson}</div>
            </div>
          </div>

          {/* 主开始按钮 */}
          <button
            type="button"
            onClick={onStart}
            className="btn-hardware animate-pulse-gold w-full h-14 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 text-slate-950 font-black text-lg tracking-wide flex items-center justify-center gap-2.5 shadow-[0_5px_0_#065f46] hover:brightness-105"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>进入 402 宿舍 · 开始演练</span>
          </button>

          {/* 4 项关键救命动作指引 */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <Wind className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">C 键 · 弯腰低姿贴地</div>
                <div className="text-[11px] text-slate-300">避开顶部毒烟看清绿灯</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <Hand className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">T 键 · 手背试门温</div>
                <div className="text-[11px] text-slate-300">盲推高温门会触发轰燃</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">F 键 · 湿巾/开门/呼救</div>
                <div className="text-[11px] text-slate-300">Space 喷射干粉灭火器</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">拖拽 / Q E 转视角</div>
                <div className="text-[11px] text-slate-300">WASD 移动 · 严禁乘电梯</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
