import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  BookOpen,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FlaskConical,
  Home,
  Image as ImageIcon,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import {
  BATCH_SPECS,
  ConceptId,
  InferenceConfig,
  LLM_CONCEPT_CARDS,
  PRECISION_SPECS,
} from '../config/inferenceLab';
import { LEVELS, LevelId } from '../config/levels';
import { renderReportCardDataUrl } from '../render/reportCardCanvas';
import { FullReport } from '../sim/types';

interface ReportModalProps {
  report: FullReport;
  onReplay: () => void;
  onReplayWithConfig: (nextCfg: InferenceConfig) => void;
  onNextLevel: (nextId: LevelId) => void;
  onBackHome: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  report,
  onReplay,
  onReplayWithConfig,
  onNextLevel,
  onBackHome,
}) => {
  const [activeTab, setActiveTab] = useState<'poster' | 'review'>('poster');
  const [copied, setCopied] = useState(false);

  const posterDataUrl = useMemo(() => renderReportCardDataUrl(report), [report]);
  const { metrics, titleRule } = report;

  const currentIdx = LEVELS.findIndex((l) => l.id === metrics.levelId);
  const nextLevel = LEVELS[(currentIdx + 1) % LEVELS.length];

  // 计算本局实际触发/亲身验证的真实 LLM 原理统计
  const conceptObservations = useMemo<Record<ConceptId, { unlocked: boolean; stat: string }>>(
    () => ({
      quantization: {
        unlocked: true,
        stat: `本局配置 ${PRECISION_SPECS[metrics.inference.precision].label}（估算显存 ${metrics.estimatedVramGb}GB）`,
      },
      kv_cache: {
        unlocked: metrics.crystalsCollected > 0,
        stat:
          metrics.crystalsCollected > 0
            ? `成功命中 ${metrics.crystalsCollected} 次 KV Cache 晶体提速`
            : '本局未拾取蓝色晶体，下局吃晶体体验免重算加速！',
      },
      speculative: {
        unlocked: metrics.speculativeBoosts > 0,
        stat:
          metrics.speculativeBoosts > 0
            ? `启动 ${metrics.speculativeBoosts} 次投机解码，峰值飙到 ${metrics.topTokPerSec} TOK/S`
            : '按住 Shift 启动投机解码，体验 160+ TOK/S 超频快感！',
      },
      paged_attention: {
        unlocked: metrics.rootKeysCollected > 0 || metrics.crashes > 0 || metrics.nearMisses > 0,
        stat:
          metrics.rootKeysCollected > 0
            ? `激活 ${metrics.rootKeysCollected} 次 PagedAttention 护盾，擦肩 ${metrics.nearMisses} 次`
            : `贴近 OOM 显存墙 ${metrics.nearMisses} 次，触发异常 ${metrics.crashes} 次`,
      },
      flash_attention: {
        unlocked: metrics.obstaclesVaulted > 0 || metrics.glitchCatsVaulted > 0,
        stat: `跃过 ${metrics.obstaclesVaulted} 道 O(n²) 障碍、跳出 ${metrics.glitchCatsVaulted} 次复读死循环`,
      },
      batching: {
        unlocked: true,
        stat: `本局并发 ${BATCH_SPECS[metrics.inference.batchSize].label}（倍率 ×${BATCH_SPECS[metrics.inference.batchSize].scoreMultiplier}）`,
      },
    }),
    [metrics]
  );

  // 推荐一个一键 A/B 对比实验配置（例如 FP16 → INT4 或 B=4 → B=8）
  const abExperimentConfig: InferenceConfig =
    metrics.inference.precision !== 'int4'
      ? { precision: 'int4', batchSize: metrics.inference.batchSize }
      : metrics.inference.batchSize !== 8
        ? { precision: 'int4', batchSize: 8 }
        : { precision: 'fp16', batchSize: 1 };

  const abLabel =
    metrics.inference.precision !== 'int4'
      ? 'A/B 实验：切 INT4 量化对比钻缝提速'
      : metrics.inference.batchSize !== 8
        ? 'A/B 实验：切 B=8 满载并发冲高分'
        : 'A/B 实验：切 FP16 · B=1 对比稳健低延迟';

  useEffect(() => {
    if (metrics.finishedOnTime) {
      confetti({
        particleCount: 85,
        spread: 75,
        origin: { y: 0.55 },
        colors: ['#76b900', '#22d3ee', '#e879f9', '#f59e0b'],
      });
    }
  }, [metrics.finishedOnTime]);

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = posterDataUrl;
    a.download = `TokenRush压测单-${titleRule.title}.png`;
    a.click();
  };

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(report.shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-slate-950/85 backdrop-blur-md overflow-y-auto p-3 sm:p-5 flex items-center justify-center">
      <div className="w-full max-w-4xl rounded-2xl bg-[#070d1a] border border-[#76b900]/40 shadow-2xl overflow-hidden my-auto">
        {/* 顶部双标签切换栏：压测海报 PNG vs LLM 原理复盘实验室 */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-3 bg-slate-900/95 border-b border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('poster')}
              className={`btn-hardware px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 transition-all ${
                activeTab === 'poster'
                  ? 'bg-[#76b900] text-slate-950 shadow'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              <ImageIcon className="w-4 h-4" />
              算力压测战报 PNG
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className={`btn-hardware px-3.5 py-2 rounded-xl text-xs sm:text-sm font-black flex items-center gap-1.5 transition-all ${
                activeTab === 'review'
                  ? 'bg-cyan-400 text-slate-950 shadow'
                  : 'bg-cyan-500/15 text-cyan-200 border border-cyan-400/35 hover:bg-cyan-500/25'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              LLM 原理复盘图鉴
            </button>
          </div>

          <span className="text-xs font-mono text-slate-400">
            {PRECISION_SPECS[metrics.inference.precision].label} · B={metrics.inference.batchSize} · VRAM{' '}
            {metrics.estimatedVramGb}GB
          </span>
        </div>

        {activeTab === 'poster' ? (
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="md:col-span-6 bg-[#040812] p-4 sm:p-5 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-white/10">
              <img
                src={posterDataUrl}
                alt={`光速 Token 算力压测体检单 - ${titleRule.title}`}
                className="w-full max-w-[340px] rounded-xl shadow-2xl border border-white/10"
              />
              <p className="mt-2 text-[11px] text-slate-400">
                电脑点右侧下载，手机/微信长按图片直接保存晒单
              </p>
            </div>

            <div className="md:col-span-6 p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-mono font-bold px-2.5 py-1 rounded-full ${
                      metrics.finishedOnTime
                        ? 'bg-[#76b900]/20 text-[#a3e635] border border-[#76b900]/50'
                        : 'bg-rose-500/15 text-rose-300 border border-rose-400/40'
                    }`}
                  >
                    <Trophy className="w-3.5 h-3.5" />
                    {metrics.statusCodeText}
                  </span>
                  <span className="text-xs font-mono text-slate-400">
                    SCORE {metrics.score.toLocaleString()}
                  </span>
                </div>

                <div>
                  <div className="text-xs font-mono text-slate-400">BENCHMARK TITLE // 获评称号</div>
                  <h2 className="text-3xl font-black mt-0.5" style={{ color: titleRule.badgeColor }}>
                    {titleRule.title}
                  </h2>
                  <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">{report.diagnosis}</p>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[11px] text-slate-400">峰值算力</div>
                    <div className="font-mono font-black text-base text-[#a3e635]">
                      {metrics.topTokPerSec} <span className="text-[10px]">T/S</span>
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[11px] text-slate-400">KV Cache</div>
                    <div className="font-mono font-black text-lg text-cyan-300">
                      {metrics.crystalsCollected} 次
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                    <div className="text-[11px] text-slate-400">投机超频</div>
                    <div className="font-mono font-black text-lg text-fuchsia-300">
                      {metrics.speculativeBoosts} 次
                    </div>
                  </div>
                </div>

                {/* 一键引导查看本局原理复盘 */}
                <button
                  type="button"
                  onClick={() => setActiveTab('review')}
                  className="btn-hardware w-full rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 px-3.5 py-2.5 text-left flex items-center justify-between text-xs text-cyan-100"
                >
                  <span className="flex items-center gap-2 font-bold">
                    <BookOpen className="w-4 h-4 text-cyan-300 shrink-0" />
                    查看本局遇到的真实 LLM 推理瓶颈与原理科普
                  </span>
                  <ChevronRight className="w-4 h-4 text-cyan-300 shrink-0" />
                </button>

                <div className="rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-[11px] text-slate-300 leading-relaxed">
                  {report.shareText}
                </div>
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="btn-hardware h-11 rounded-xl bg-[#76b900] text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 shadow-[0_4px_0_#3f6212]"
                  >
                    <Download className="w-4 h-4" />
                    保存压测单
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyShare}
                    className="btn-hardware h-11 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-bold text-sm flex items-center justify-center gap-1.5"
                  >
                    {copied ? <Check className="w-4 h-4 text-[#a3e635]" /> : <Copy className="w-4 h-4" />}
                    {copied ? '已复制战报' : '复制炫耀文案'}
                  </button>
                </div>

                {/* 一键 A/B 架构参数对比实验按钮！ */}
                <button
                  type="button"
                  onClick={() => onReplayWithConfig(abExperimentConfig)}
                  className="btn-hardware w-full h-11 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 text-fuchsia-200 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>{abLabel}</span>
                </button>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={onReplay}
                    className="btn-hardware h-10 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    同配重测
                  </button>
                  <button
                    type="button"
                    onClick={() => onNextLevel(nextLevel.id)}
                    className="btn-hardware h-10 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    下一扇区
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onBackHome}
                    className="btn-hardware h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <Home className="w-3.5 h-3.5" />
                    回沙盒
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Tab 2：LLM 推理原理可视化复盘图鉴（把 3 分钟游戏体感转化为真实 AI 工程认知！） */
          <div className="p-5 sm:p-6 space-y-4">
            <div className="rounded-xl bg-[#76b900]/10 border border-[#76b900]/40 p-4">
              <div className="text-xs font-mono font-bold text-[#a3e635]">
                PERSONALIZED ARCHITECTURE DIAGNOSIS // 本局推理架构复盘
              </div>
              <p className="text-sm text-slate-100 mt-1.5 leading-relaxed">{report.diagnosis}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[52vh] overflow-y-auto pr-1">
              {LLM_CONCEPT_CARDS.map((card) => {
                const obs = conceptObservations[card.id];
                return (
                  <div
                    key={card.id}
                    className={`rounded-xl p-3.5 border space-y-1.5 ${
                      obs.unlocked
                        ? 'bg-slate-900/95 border-white/15'
                        : 'bg-slate-950/70 border-white/5 opacity-80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-black text-sm flex items-center gap-1.5" style={{ color: card.accentHex }}>
                        {obs.unlocked && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        {card.title}
                      </h3>
                      <span className="text-[10px] font-mono text-slate-400">{card.english}</span>
                    </div>
                    <div className="text-[11px] font-bold text-cyan-200 bg-cyan-950/70 border border-cyan-400/25 rounded px-2 py-1">
                      📊 本局实测：{obs.stat}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{card.plainExplanation}</p>
                    <div className="text-[10px] font-mono text-slate-400">
                      真实工业框架：{card.realWorldTech}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => onReplayWithConfig(abExperimentConfig)}
                className="btn-hardware px-4 h-11 rounded-xl bg-gradient-to-r from-[#76b900] to-cyan-400 text-slate-950 font-black text-sm flex items-center gap-2"
              >
                <FlaskConical className="w-4 h-4" />
                {abLabel}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('poster')}
                  className="btn-hardware px-4 h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm"
                >
                  返回保存海报
                </button>
                <button
                  type="button"
                  onClick={onBackHome}
                  className="btn-hardware px-4 h-11 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold text-sm"
                >
                  回首页调参
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
