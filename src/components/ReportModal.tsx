import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import { Check, ChevronRight, Copy, Download, Home, RotateCcw, Trophy } from 'lucide-react';
import { LEVELS, LevelId } from '../config/levels';
import { renderReportCardDataUrl } from '../render/reportCardCanvas';
import { FullReport } from '../sim/types';

interface ReportModalProps {
  report: FullReport;
  onReplay: () => void;
  onNextLevel: (nextId: LevelId) => void;
  onBackHome: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  report,
  onReplay,
  onNextLevel,
  onBackHome,
}) => {
  const [copied, setCopied] = useState(false);

  const posterDataUrl = useMemo(() => renderReportCardDataUrl(report), [report]);
  const { metrics, titleRule } = report;

  const currentIdx = LEVELS.findIndex((l) => l.id === metrics.levelId);
  const nextLevel = LEVELS[(currentIdx + 1) % LEVELS.length];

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
    a.download = `TokenRush算力压测单-${titleRule.title}.png`;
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
    <div className="fixed inset-0 z-40 bg-slate-950/85 backdrop-blur-md overflow-y-auto p-3 sm:p-6 flex items-center justify-center">
      <div className="w-full max-w-4xl rounded-2xl bg-[#070d1a] border border-[#76b900]/35 shadow-2xl overflow-hidden my-auto">
        <div className="grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-6 bg-[#040812] p-4 sm:p-5 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-white/10">
            <img
              src={posterDataUrl}
              alt={`光速 Token 算力压测体检单 - ${titleRule.title}`}
              className="w-full max-w-[360px] rounded-xl shadow-2xl border border-white/10"
            />
            <p className="mt-2.5 text-[11px] text-slate-400">
              电脑点击右侧下载，手机/微信长按上方图片即可直接保存晒单
            </p>
          </div>

          <div className="md:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-4">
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
                  <div className="text-[11px] text-slate-400">贴墙擦肩</div>
                  <div className="font-mono font-black text-lg text-cyan-300">
                    {metrics.nearMisses} 次
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.04] border border-white/10 p-2.5">
                  <div className="text-[11px] text-slate-400">最高共振</div>
                  <div className="font-mono font-black text-lg text-fuchsia-300">
                    ×{metrics.maxCombo}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 text-xs text-slate-300 leading-relaxed">
                {report.shareText}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-hardware h-12 rounded-xl bg-[#76b900] text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 shadow-[0_4px_0_#3f6212]"
                >
                  <Download className="w-4 h-4" />
                  保存压测单
                </button>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="btn-hardware h-12 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-4 h-4 text-[#a3e635]" /> : <Copy className="w-4 h-4" />}
                  {copied ? '已复制战报' : '复制炫耀文案'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onReplay}
                  className="btn-hardware h-11 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" />
                  再压测一局
                </button>
                <button
                  type="button"
                  onClick={() => onNextLevel(nextLevel.id)}
                  className="btn-hardware h-11 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/40 text-fuchsia-200 font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  <span>切换：{nextLevel.name.slice(0, 4)}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={onBackHome}
                className="btn-hardware w-full h-10 rounded-xl text-slate-400 hover:text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <Home className="w-3.5 h-3.5" />
                返回芯片扇区选择
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
