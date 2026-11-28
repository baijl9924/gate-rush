import React, { useState } from 'react';
import { BookOpen, CloudLightning, Cpu, Flame, Play, Sliders, X } from 'lucide-react';
import {
  BATCH_SPECS,
  BatchSizeMode,
  estimateVramUsageGb,
  InferenceConfig,
  LLM_CONCEPT_CARDS,
  PRECISION_SPECS,
  PrecisionMode,
} from '../config/inferenceLab';
import { LEVELS, LevelId } from '../config/levels';

interface StartScreenProps {
  selectedLevel: LevelId;
  inference: InferenceConfig;
  onSelectLevel: (id: LevelId) => void;
  onChangeInference: (cfg: InferenceConfig) => void;
  onStart: () => void;
}

const LEVEL_ICONS: Record<LevelId, React.ReactNode> = {
  greenbus: <Cpu className="w-4 h-4 text-[#76b900]" />,
  cyberstorm: <CloudLightning className="w-4 h-4 text-fuchsia-400" />,
  overheat: <Flame className="w-4 h-4 text-orange-400" />,
};

const PRECISION_LIST: PrecisionMode[] = ['fp16', 'int8', 'int4'];
const BATCH_LIST: BatchSizeMode[] = [1, 4, 8];

export const StartScreen: React.FC<StartScreenProps> = ({
  selectedLevel,
  inference,
  onSelectLevel,
  onChangeInference,
  onStart,
}) => {
  const [showEncyclopedia, setShowEncyclopedia] = useState(false);

  const current = LEVELS.find((l) => l.id === selectedLevel) ?? LEVELS[0];
  const pSpec = PRECISION_SPECS[inference.precision];
  const bSpec = BATCH_SPECS[inference.batchSize];
  const vramGb = estimateVramUsageGb(inference);
  const vramPct = Math.min(100, Math.round((vramGb / 24) * 100));

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-3 sm:p-6 lg:p-10 overflow-y-auto">
      <div className="fixed inset-0 bg-gradient-to-r from-[#030711]/90 via-[#030711]/45 to-transparent pointer-events-none" />

      {/* 黑曜石高对比度实验控制台卡片 */}
      <div className="pointer-events-auto relative w-full max-w-[464px] my-auto rounded-2xl border border-[#76b900]/45 bg-[#060b16]/95 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#76b900] via-cyan-400 to-fuchsia-400" />

        <div className="p-4 sm:p-5 space-y-3.5">
          {/* 顶部标识 + 原理图鉴入口 */}
          <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold">
            <span className="inline-flex items-center gap-1.5 text-[#a3e635]">
              <span className="w-2 h-2 rounded-full bg-[#76b900] animate-ping" />
              LLM 推理原理 3D 游乐场
            </span>
            <button
              type="button"
              onClick={() => setShowEncyclopedia(true)}
              className="btn-hardware inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[11px]"
            >
              <BookOpen className="w-3.5 h-3.5" />
              6 大原理图鉴
            </button>
          </div>

          {/* 主标题与价值主张 */}
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              光速 Token · 算力突围
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-slate-300">
              化身一粒正在推理的 AI Token！亲手调节 <strong className="text-[#a3e635]">FP16/INT4 量化</strong> 与 <strong className="text-cyan-300">Batch 并发</strong>，在 3D GPU 总线里体感 <strong className="text-white">KV Cache、OOM 显存墙与投机解码</strong>，3 分钟玩懂大模型推理！
            </p>
          </div>

          {/* 3 大芯片扇区 */}
          <div className="grid grid-cols-3 gap-2">
            {LEVELS.map((lv) => {
              const active = lv.id === selectedLevel;
              return (
                <button
                  key={lv.id}
                  type="button"
                  onClick={() => onSelectLevel(lv.id)}
                  className={`btn-hardware text-left rounded-xl p-2 border transition-all ${
                    active
                      ? 'bg-[#76b900]/20 border-[#76b900] shadow-[0_0_16px_rgba(118,185,0,0.28)]'
                      : 'bg-slate-900/90 border-white/10 hover:bg-slate-800/90'
                  }`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span
                      className={`text-[10px] font-mono font-bold ${
                        active ? 'text-[#a3e635]' : 'text-slate-400'
                      }`}
                    >
                      SEC-0{lv.index}
                    </span>
                    {LEVEL_ICONS[lv.id]}
                  </div>
                  <div className="text-xs font-bold text-white leading-snug truncate">
                    {lv.name}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{lv.subtitle}</div>
                </button>
              );
            })}
          </div>

          {/* 核心深意亮点：真实 LLM 推理参数实验沙盒 */}
          <div className="rounded-xl bg-slate-900/95 border border-cyan-400/25 p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[11px] font-mono font-bold">
              <span className="inline-flex items-center gap-1.5 text-cyan-300">
                <Sliders className="w-3.5 h-3.5" />
                推理架构参数沙盒（实时影响物理手感）
              </span>
              <span
                className={
                  vramGb >= 18
                    ? 'text-rose-400'
                    : vramGb >= 12
                      ? 'text-amber-300'
                      : 'text-[#a3e635]'
                }
              >
                VRAM {vramGb} / 24 GB
              </span>
            </div>

            {/* VRAM 显存水位预览条 */}
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-200 ${
                  vramGb >= 18
                    ? 'bg-gradient-to-r from-amber-400 to-rose-500'
                    : 'bg-gradient-to-r from-[#76b900] to-cyan-400'
                }`}
                style={{ width: `${vramPct}%` }}
              />
            </div>

            {/* 精度量化切换：FP16 / INT8 / INT4 */}
            <div className="grid grid-cols-3 gap-1.5">
              {PRECISION_LIST.map((mode) => {
                const spec = PRECISION_SPECS[mode];
                const active = inference.precision === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeInference({ ...inference, precision: mode })}
                    className={`btn-hardware rounded-lg px-2 py-1.5 border text-left transition-all ${
                      active
                        ? 'bg-[#76b900]/25 border-[#76b900] text-white'
                        : 'bg-slate-950/80 border-white/10 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-mono font-black text-xs flex items-center justify-between">
                      <span>{spec.label}</span>
                      <span className="text-[10px] text-[#a3e635]">
                        {Math.round(spec.speedScale * 100)}%速
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{spec.tag}</div>
                  </button>
                );
              })}
            </div>

            {/* Batch Size 并发切换：B=1 / B=4 / B=8 */}
            <div className="grid grid-cols-3 gap-1.5">
              {BATCH_LIST.map((bs) => {
                const spec = BATCH_SPECS[bs];
                const active = inference.batchSize === bs;
                return (
                  <button
                    key={bs}
                    type="button"
                    onClick={() => onChangeInference({ ...inference, batchSize: bs })}
                    className={`btn-hardware rounded-lg px-2 py-1.5 border text-left transition-all ${
                      active
                        ? 'bg-cyan-500/25 border-cyan-400 text-white'
                        : 'bg-slate-950/80 border-white/10 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <div className="font-mono font-black text-xs flex items-center justify-between">
                      <span>{spec.label}</span>
                      <span className="text-[10px] text-cyan-300">×{spec.scoreMultiplier}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">{spec.tag}</div>
                  </button>
                );
              })}
            </div>

            {/* 实时原理权衡提示 */}
            <div className="text-[11px] leading-snug text-slate-300 bg-slate-950/75 rounded-lg px-2.5 py-1.5 border border-white/5">
              <strong className="text-[#a3e635]">{pSpec.label}</strong>：{pSpec.tradeoffNote}
              <br />
              <strong className="text-cyan-300">{bSpec.label}</strong>：{bSpec.tradeoffNote}
            </div>
          </div>

          {/* 主启动按钮 */}
          <button
            type="button"
            onClick={onStart}
            className="btn-hardware animate-pulse-gold w-full h-13 py-3 rounded-xl bg-gradient-to-r from-[#76b900] via-lime-400 to-cyan-400 text-slate-950 font-black text-base sm:text-lg tracking-wide flex items-center justify-center gap-2 shadow-[0_5px_0_#3f6212] hover:brightness-105"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>
              以 {pSpec.label} · {bSpec.label} 启动推理实验
            </span>
          </button>

          {/* 精简 1 行机制对应速览 */}
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-300 pt-0.5 font-mono">
            <span>💎 晶体=KV Cache</span>
            <span>🛡 密钥=PagedAttention</span>
            <span>⚡ Shift=投机解码</span>
            <span>🐱 跃过=跳出复读</span>
          </div>
          <div className="text-[11px] text-slate-400 leading-snug">
            当前扇区：{current.description}
          </div>
        </div>
      </div>

      {/* 可随时查阅的 6 大 LLM 推理原理图鉴弹窗 */}
      {showEncyclopedia && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md p-4 overflow-y-auto flex items-center justify-center">
          <div className="w-full max-w-3xl rounded-2xl bg-[#070d1a] border border-cyan-400/40 shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-slate-900/90">
              <div>
                <div className="text-[11px] font-mono font-bold text-[#a3e635]">
                  LLM INFERENCE ARCHITECTURE FIELD GUIDE
                </div>
                <h2 className="text-lg sm:text-xl font-black text-white">
                  6 大真实大模型推理原理 · 游戏机制 1:1 映射
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowEncyclopedia(false)}
                aria-label="关闭图鉴"
                className="btn-hardware w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[70vh] overflow-y-auto">
              {LLM_CONCEPT_CARDS.map((card) => (
                <div
                  key={card.id}
                  className="rounded-xl bg-slate-900/90 border border-white/10 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-black text-sm" style={{ color: card.accentHex }}>
                      {card.title}
                    </h3>
                    <span className="text-[10px] font-mono text-slate-400">{card.english}</span>
                  </div>
                  <div className="text-[11px] font-bold text-cyan-200 bg-cyan-950/60 border border-cyan-400/20 rounded px-2 py-1">
                    🎮 游戏体验：{card.gameMapping}
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{card.plainExplanation}</p>
                  <div className="text-[10px] font-mono text-slate-400 pt-0.5">
                    工业界落地：{card.realWorldTech}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 border-t border-white/10 bg-slate-900/80 flex justify-end">
              <button
                type="button"
                onClick={() => setShowEncyclopedia(false)}
                className="btn-hardware px-5 h-10 rounded-xl bg-[#76b900] text-slate-950 font-black text-sm"
              >
                懂了，去赛道实测体感！
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
