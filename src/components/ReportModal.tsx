import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertOctagon,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  Film,
  Home,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { SCENARIOS, ScenarioId } from '../config/scenarios';
import { renderEscapeReportDataUrl } from '../render/reportCardCanvas';
import { FullEscapeReport } from '../sim/types';

interface ReportModalProps {
  report: FullEscapeReport;
  onReplay: () => void;
  onReplayCase?: () => void;
  onNextScenario: (nextId: ScenarioId) => void;
  onBackHome: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  report,
  onReplay,
  onReplayCase,
  onNextScenario,
  onBackHome,
}) => {
  const [copied, setCopied] = useState(false);

  const posterDataUrl = useMemo(() => renderEscapeReportDataUrl(report), [report]);
  const { metrics, titleRule, decisions } = report;

  const currentIdx = SCENARIOS.findIndex((s) => s.id === metrics.scenarioId);
  const nextScenario = SCENARIOS[(currentIdx + 1) % SCENARIOS.length];

  useEffect(() => {
    if (metrics.survived) {
      confetti({
        particleCount: 75,
        spread: 70,
        origin: { y: 0.55 },
        colors: ['#22c55e', '#38bdf8', '#f59e0b'],
      });
    }
  }, [metrics.survived]);

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = posterDataUrl;
    a.download = `火场逃生体检单-${titleRule.title}.png`;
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
      <div className="w-full max-w-5xl rounded-2xl bg-[#0b1019] border border-white/15 shadow-2xl overflow-hidden my-auto">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* 左侧高清可保存火场体检单 PNG */}
          <div className="md:col-span-5 bg-[#060910] p-4 sm:p-5 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-white/10">
            <img
              src={posterDataUrl}
              alt={`高校宿舍火场逃生实战体检单 - ${titleRule.title}`}
              className="w-full max-w-[330px] rounded-xl shadow-2xl border border-white/10"
            />
            <p className="mt-2.5 text-[11px] text-slate-400">
              电脑点右侧下载，手机/微信长按上方图片即可转发室友
            </p>
          </div>

          {/* 右侧：逐项生死决策复盘清单（真正带走救命知识！） */}
          <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full ${
                    metrics.survived
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/50'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {metrics.survived
                    ? `成功脱险 · 规范分 ${metrics.survivalScore}/100`
                    : `演练遇险 · ${metrics.failReason}`}
                </span>
                <div className="flex items-center gap-2">
                  {onReplayCase && (
                    <button
                      type="button"
                      onClick={onReplayCase}
                      className="btn-hardware px-2.5 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 font-bold text-[11px] inline-flex items-center gap-1"
                    >
                      <Film className="w-3.5 h-3.5" />
                      重看案例动画
                    </button>
                  )}
                  <span className="text-xs font-mono text-slate-400">用时 {metrics.elapsedSec}s</span>
                </div>
              </div>

              <div>
                <h2 className="text-2xl sm:text-3xl font-black" style={{ color: titleRule.badgeColor }}>
                  {titleRule.title}
                </h2>
                <p className="text-sm text-slate-300 mt-1 leading-relaxed">{report.coachingSummary}</p>
              </div>

              {/* 逐项火场行为审计清单 */}
              <div className="space-y-1.5">
                <div className="text-xs font-bold text-amber-300">
                  本次火场关键生死动作审计（{decisions.length} 项记录）
                </div>
                <div className="max-h-[240px] overflow-y-auto space-y-2 pr-1">
                  {decisions.length === 0 ? (
                    <div className="rounded-xl bg-slate-900/90 border border-white/10 p-3 text-xs text-slate-400">
                      本局尚未记录到关键消防设施交互。记住：进走廊先浸湿毛巾、推门前先按 T 试门温、弯腰低姿贴地撤离！
                    </div>
                  ) : (
                    decisions.map((d) => (
                      <div
                        key={d.id}
                        className={`rounded-xl p-3 border text-xs ${
                          d.good
                            ? 'bg-emerald-950/50 border-emerald-500/35 text-emerald-100'
                            : 'bg-rose-950/60 border-rose-500/45 text-rose-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-bold">
                          <span className="flex items-center gap-1.5">
                            {d.good ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0" />
                            )}
                            {d.title}
                          </span>
                          <span className="font-mono text-[10px] opacity-75">{d.timeSec}s</span>
                        </div>
                        <p className="mt-1 text-[11px] opacity-90 leading-relaxed">{d.detail}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* 底部行动按钮组 */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-hardware h-11 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm flex items-center justify-center gap-1.5 shadow-[0_4px_0_#065f46]"
                >
                  <Download className="w-4 h-4" />
                  保存逃生体检单
                </button>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="btn-hardware h-11 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copied ? '已复制科普文案' : '复制分享给室友'}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={onReplay}
                  className="btn-hardware h-10 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  再练一次
                </button>
                <button
                  type="button"
                  onClick={() => onNextScenario(nextScenario.id)}
                  className="btn-hardware h-10 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-bold text-xs flex items-center justify-center gap-1"
                >
                  <span>下一场景</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onBackHome}
                  className="btn-hardware h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 font-bold text-xs flex items-center justify-center gap-1"
                >
                  <Home className="w-3.5 h-3.5" />
                  换场景
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
