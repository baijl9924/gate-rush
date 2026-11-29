import React from 'react';
import { Flame, Flashlight, Hand, Play, ShieldAlert, Shuffle, Wind } from 'lucide-react';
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
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-3 sm:p-8 lg:p-10 overflow-y-auto">
      <div className="fixed inset-0 bg-gradient-to-r from-[#090d14]/90 via-[#090d14]/45 to-transparent pointer-events-none" />

      <div className="pointer-events-auto relative w-full max-w-[492px] my-auto rounded-2xl border border-amber-500/40 bg-[#0b1019]/95 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        {/* 顶部应急警示消防红 + 安全出口绿装饰条 */}
        <div className="h-1.5 w-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500" />

        <div className="p-5 sm:p-6 space-y-3.5">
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
            <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
              凌晨 402 宿舍突发浓烟与跳闸断电！亲历<strong className="text-amber-300">叫醒熟睡室友、手背试门温防轰燃、弯腰低姿穿烟、干粉灭火与盲盒未知火情考场</strong>。
            </p>
          </div>

          {/* 4 大真实高校宿舍火情演练场景（2×2 清晰布局，新增随机盲演！） */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-400">
              选择真实高校火情演练场景（支持真 FPS 点击锁鼠标视角）
            </div>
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
                          ? 'bg-purple-500/20 border-purple-400 shadow-[0_0_16px_rgba(168,85,247,0.3)]'
                          : 'bg-amber-500/20 border-amber-400 shadow-[0_0_16px_rgba(245,158,11,0.28)]'
                        : 'bg-slate-900/90 border-white/10 hover:bg-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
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

            <div className="rounded-xl bg-slate-900/95 border border-white/10 p-3 space-y-1">
              <div className="text-xs text-slate-200 leading-relaxed">{current.summary}</div>
              <div className="text-[11px] font-bold text-emerald-300">{current.realLesson}</div>
            </div>
          </div>

          {/* 主开始按钮 */}
          <button
            type="button"
            onClick={onStart}
            className="btn-hardware animate-pulse-gold w-full h-12 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 text-slate-950 font-black text-base sm:text-lg tracking-wide flex items-center justify-center gap-2.5 shadow-[0_5px_0_#065f46] hover:brightness-105"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>
              {selectedScenario === 'mystery_drill'
                ? '进入未知盲盒火场 · 开始盲演'
                : '进入 402 宿舍 · 开始演练'}
            </span>
          </button>

          {/* 4 项关键救命动作指引 */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2 border border-white/10">
              <Wind className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">C 低姿 · Shift 疾跑</div>
                <div className="text-[11px] text-slate-300">进烟必弯腰，疾跑耗氧剧增</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2 border border-white/10">
              <Hand className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">T 键 · 手背试门温</div>
                <div className="text-[11px] text-slate-300">盲推高温门会触发轰燃</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2 border border-white/10">
              <ShieldAlert className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">F 叫室友/关门/湿巾</div>
                <div className="text-[11px] text-slate-300">Space 持续喷干粉防复燃</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2 border border-white/10">
              <Flashlight className="w-4 h-4 text-yellow-300 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">点画面锁视角 · L 手电</div>
                <div className="text-[11px] text-slate-300">断电自动亮手电 · 禁乘电梯</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
