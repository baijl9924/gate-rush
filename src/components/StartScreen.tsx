import React from 'react';
import { CloudLightning, Cpu, Flame, Play, Shield, Sparkles, Zap } from 'lucide-react';
import { LEVELS, LevelId } from '../config/levels';

interface StartScreenProps {
  selectedLevel: LevelId;
  onSelectLevel: (id: LevelId) => void;
  onStart: () => void;
}

const LEVEL_ICONS: Record<LevelId, React.ReactNode> = {
  greenbus: <Cpu className="w-4 h-4 text-[#76b900]" />,
  cyberstorm: <CloudLightning className="w-4 h-4 text-fuchsia-400" />,
  overheat: <Flame className="w-4 h-4 text-orange-400" />,
};

export const StartScreen: React.FC<StartScreenProps> = ({
  selectedLevel,
  onSelectLevel,
  onStart,
}) => {
  const current = LEVELS.find((l) => l.id === selectedLevel) ?? LEVELS[0];

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-4 sm:p-8 lg:p-12">
      <div className="fixed inset-0 bg-gradient-to-r from-[#030711]/90 via-[#030711]/45 to-transparent pointer-events-none" />

      {/* 高对比度黑曜石全息控制台卡片（使用标准 Tailwind v3 /95 透明度确保 100% 实感暗底） */}
      <div className="pointer-events-auto relative w-full max-w-[448px] rounded-2xl border border-[#76b900]/45 bg-[#060b16]/95 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.8)] overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#76b900] via-cyan-400 to-fuchsia-400" />

        <div className="p-5 sm:p-6 space-y-4">
          {/* 顶部赛事与音画实验徽标 */}
          <div className="flex items-center justify-between text-xs font-mono font-bold tracking-wide">
            <span className="inline-flex items-center gap-1.5 text-[#a3e635]">
              <span className="w-2 h-2 rounded-full bg-[#76b900] animate-ping" />
              SYNTHWAVE AUDIO-VISUAL 3D
            </span>
            <span className="text-cyan-300/90">TOKEN RUSH</span>
          </div>

          {/* 主标题 */}
          <div>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
              光速 Token · 算力突围
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-300">
              你是一个失控逃逸的高维 AI Token 光梭！在随电音底鼓脉动的 <strong className="text-[#a3e635]">3D GPU 光纤总线</strong> 中贴墙闪避防火墙与 Bug 无人机，抢在 <strong className="text-cyan-300">HTTP 504 超时前</strong> 冲破 <strong className="text-[#a3e635]">200 OK</strong> 量子端口！
            </p>
          </div>

          {/* 3 大赛博芯片维度实时切换 */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-400">
              选择算力芯片扇区（点击实时切换 3D 赛博视效）
            </div>
            <div className="grid grid-cols-3 gap-2">
              {LEVELS.map((lv) => {
                const active = lv.id === selectedLevel;
                return (
                  <button
                    key={lv.id}
                    type="button"
                    onClick={() => onSelectLevel(lv.id)}
                    className={`btn-hardware text-left rounded-xl p-2.5 border transition-all ${
                      active
                        ? 'bg-[#76b900]/20 border-[#76b900] shadow-[0_0_18px_rgba(118,185,0,0.28)]'
                        : 'bg-slate-900/90 border-white/10 hover:bg-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className={`text-[10px] font-mono font-bold ${
                          active ? 'text-[#a3e635]' : 'text-slate-400'
                        }`}
                      >
                        SEC-0{lv.index}
                      </span>
                      {LEVEL_ICONS[lv.id]}
                    </div>
                    <div className="text-xs font-bold text-white leading-snug line-clamp-2">
                      {lv.name}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400 truncate">{lv.subtitle}</div>
                  </button>
                );
              })}
            </div>

            <div className="rounded-xl bg-slate-900/90 border border-white/10 px-3 py-2 text-xs text-slate-200 leading-relaxed">
              {current.description}
            </div>
          </div>

          {/* 主启动按钮 */}
          <button
            type="button"
            onClick={onStart}
            className="btn-hardware animate-pulse-gold w-full h-14 rounded-xl bg-gradient-to-r from-[#76b900] via-lime-400 to-cyan-400 text-slate-950 font-black text-lg tracking-wide flex items-center justify-center gap-2.5 shadow-[0_6px_0_#3f6212] hover:brightness-105"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>超频点火 · 启动传输</span>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-slate-950/20">
              {current.name.slice(0, 4)}
            </span>
          </button>

          {/* 4 项核心机制速览（实色深底保证 100% 清晰可读） */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <Flame className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">贴墙零延迟共振</div>
                <div className="text-[11px] text-slate-300">A/D 贴防火墙擦肩攒超频</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">跃过死循环电猫</div>
                <div className="text-[11px] text-slate-300">Space 脉冲跳过激光/电猫</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <Zap className="w-4 h-4 text-[#a3e635] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">液冷超频推进</div>
                <div className="text-[11px] text-slate-300">Shift 狂飙 160+ TOK/S</div>
              </div>
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-900/95 p-2.5 border border-white/10">
              <Shield className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-white">429 抢关 · ROOT盾</div>
                <div className="text-[11px] text-slate-300">穿代理后门或直接破墙</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
