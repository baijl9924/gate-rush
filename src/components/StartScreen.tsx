import React from 'react';
import { Flame, Play, Shuffle } from 'lucide-react';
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
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-4 sm:p-10 overflow-y-auto">
      <div className="fixed inset-0 bg-gradient-to-r from-[#090d14]/90 via-[#090d14]/40 to-transparent pointer-events-none" />

      <div className="pointer-events-auto relative w-full max-w-[440px] my-auto rounded-2xl border border-white/15 bg-[#0b1019]/90 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500" />

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between text-[11px] font-mono font-bold">
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              HACK4GOOD · 3D 火场实景演练
            </span>
            <span className="text-emerald-400">SMOKE ESCAPE 3D</span>
          </div>

          <div>
            <h1 className="text-3xl font-black tracking-tight text-white">
              3 分钟宿舍火场逃生
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
              凌晨 402 宿舍突发浓烟与跳闸断电。弯腰低姿、手背测门温、干粉灭火与盲盒盲演——把救命流程刻进肌肉记忆。
            </p>
          </div>

          {/* 4 大场景 2×2 卡片 */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              {SCENARIOS.map((sc) => {
                const active = sc.id === selectedScenario;
                const isMystery = sc.id === 'mystery_drill';
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => onSelectScenario(sc.id)}
                    className={`btn-hardware text-left rounded-xl p-2.5 border transition-all ${
                      active
                        ? isMystery
                          ? 'bg-purple-500/20 border-purple-400'
                          : 'bg-amber-500/20 border-amber-400'
                        : 'bg-slate-900/80 border-white/10 hover:bg-slate-800/85'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-0.5">
                      <span
                        className={`text-[10px] font-mono font-bold ${
                          active ? (isMystery ? 'text-purple-300' : 'text-amber-300') : 'text-slate-400'
                        }`}
                      >
                        {sc.clockText} · {sc.difficulty}
                      </span>
                      {isMystery ? (
                        <Shuffle className={`w-3.5 h-3.5 ${active ? 'text-purple-300' : 'text-slate-500'}`} />
                      ) : (
                        <Flame className={`w-3.5 h-3.5 ${active ? 'text-orange-400' : 'text-slate-500'}`} />
                      )}
                    </div>
                    <div className="text-xs font-bold text-white leading-snug">
                      {sc.name.replace(/^场景 \d · /, '')}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-slate-900/85 border border-white/10 px-3 py-2.5 text-xs text-slate-300 leading-relaxed">
              {current.summary}
            </div>
          </div>

          <button
            type="button"
            onClick={onStart}
            className="btn-hardware animate-pulse-gold w-full h-12 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 text-slate-950 font-black text-base tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_0_#065f46] hover:brightness-105"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>
              {selectedScenario === 'mystery_drill'
                ? '进入未知盲盒火场 · 开始盲演'
                : '进入 402 宿舍 · 开始演练'}
            </span>
          </button>

          {/* 极简一行快捷键脚注，告别 4 块大说明书！ */}
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400 pt-0.5">
            <span>
              <strong className="text-white">WASD</strong> 移动
            </span>
            <span>
              <strong className="text-emerald-300">C</strong> 低姿
            </span>
            <span>
              <strong className="text-amber-300">T</strong> 试门温
            </span>
            <span>
              <strong className="text-sky-300">F</strong> 交互
            </span>
            <span>
              <strong className="text-orange-300">Space</strong> 灭火
            </span>
            <span>
              <strong className="text-yellow-200">L</strong> 手电
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
