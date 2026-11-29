import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Film,
  Home,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import { ENDING_CATALOG, resolveEndingItem } from '../config/cinematics';
import { getScenarioConfig } from '../config/scenarios';
import { renderEscapeReportDataUrl } from '../render/reportCardCanvas';
import { FullEscapeReport } from '../sim/types';

interface ReportModalProps {
  report: FullEscapeReport;
  unlockedEndingIds?: readonly string[];
  onReplay: () => void;
  onReplayCase?: () => void;
  onOpenEndings?: () => void;
  onBackHome: () => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  report,
  unlockedEndingIds = [],
  onReplay,
  onReplayCase,
  onOpenEndings,
  onBackHome,
}) => {
  const [copied, setCopied] = useState(false);

  const posterDataUrl = useMemo(() => renderEscapeReportDataUrl(report), [report]);
  const { metrics, decisions, missedPoints, coachingSummary } = report;
  const cfg = getScenarioConfig(metrics.scenarioId);
  const achievedEnding = useMemo(() => resolveEndingItem(metrics), [metrics]);
  const unlockedSet = useMemo(() => new Set(unlockedEndingIds), [unlockedEndingIds]);
  const unlockedEndingCount = useMemo(
    () => ENDING_CATALOG.filter((e) => unlockedSet.has(e.id)).length,
    [unlockedSet]
  );
  const nextUndiscovered = useMemo(() => {
    const locked = ENDING_CATALOG.filter((e) => !unlockedSet.has(e.id));
    if (locked.length === 0) return null;
    if (metrics.survived) {
      const hiddenWin = locked.find((e) => e.id === 'outro_win_shelter');
      if (hiddenWin) return hiddenWin;
    } else {
      const mainWin = locked.find((e) => e.id === 'outro_win_escape');
      if (mainWin) return mainWin;
    }
    return locked[0];
  }, [metrics.survived, unlockedSet]);

  useEffect(() => {
    if (metrics.survived) {
      confetti({
        particleCount: 55,
        spread: 60,
        origin: { y: 0.55 },
        colors: ['#15803d', '#0369a1', '#b91c1c'],
      });
    }
  }, [metrics.survived]);

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = posterDataUrl;
    a.download = `4F火场勘验档案-${metrics.elapsedSec}s.png`;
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
    <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-md overflow-y-auto p-3 sm:p-6 flex items-center justify-center">
      <div className="w-full max-w-5xl rounded-2xl bg-[#F5F0E6] text-[#1C1917] border border-stone-400/50 shadow-[0_28px_80px_rgba(0,0,0,0.8)] overflow-hidden my-auto">
        {/* 顶部勘验档案双道红黑装订条 */}
        <div className="h-2 bg-[#B91C1C]" />
        <div className="h-0.5 bg-[#1C1917]" />

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* 左侧：纸质勘验复盘档案图（含你的真实 4F 轨迹平面图 + O2 血氧曲线 + 朱红印章） */}
          <div className="md:col-span-5 bg-[#E7DFD1] p-4 sm:p-5 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-stone-300">
            <img
              src={posterDataUrl}
              alt="4F 宿舍火场演练勘验档案"
              className="w-full max-w-[345px] rounded-md shadow-[0_12px_32px_rgba(28,25,23,0.28)] border border-stone-400/60"
            />
            <p className="mt-2.5 text-[11px] text-stone-600 font-medium">
              电脑点击下载高清档案图 · 手机长按上方档案直接转发室友对比轨迹
            </p>
          </div>

          {/* 右侧：真实消防出动实景档案图 + 真人教官复盘 + 与轨迹图编号①②③对应的简洁时间轴 */}
          <div className="md:col-span-7 p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              {/* 真实消防救援现场实拍纪实横幅（CC Wikimedia Commons 实景素材，彻底摆脱扁平 AI 感！） */}
              <div className="relative h-24 sm:h-28 rounded-xl overflow-hidden border border-stone-400/50 shadow-sm">
                <img
                  src={`${import.meta.env.BASE_URL}images/fire_rescue_real.jpg`}
                  alt="消防救援现场实景档案"
                  className="w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#1C1917]/90 via-[#1C1917]/65 to-[#1C1917]/20" />
                <div className="absolute inset-0 p-3.5 flex items-end justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono font-bold">
                      <span
                        className={`px-1.5 py-0.5 rounded ${
                          achievedEnding.category === 'win'
                            ? 'bg-emerald-500/25 border border-emerald-400/50 text-emerald-200'
                            : 'bg-rose-500/25 border border-rose-400/50 text-rose-200'
                        }`}
                      >
                        {achievedEnding.code} · {achievedEnding.tag}
                      </span>
                      <span className="text-stone-300 uppercase tracking-wider">
                        {cfg.name} · 勘验档案
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2.5 mt-0.5">
                      <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white drop-shadow">
                        {metrics.survived ? `平安脱险 · ${metrics.elapsedSec}s` : `演练遇险 · ${metrics.elapsedSec}s`}
                      </h2>
                      <span
                        className={`font-mono font-black text-lg ${
                          metrics.survived ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {metrics.survivalScore}
                        <span className="text-xs text-stone-300 font-bold">/100</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-1.5">
                      {onReplayCase && (
                        <button
                          type="button"
                          onClick={onReplayCase}
                          className="btn-hardware px-2.5 py-1.5 rounded-lg bg-[#F5F0E6]/95 hover:bg-white text-[#1C1917] font-bold text-xs inline-flex items-center gap-1 shadow"
                        >
                          <Film className="w-3.5 h-3.5 text-[#B91C1C]" />
                          重看本局结局
                        </button>
                      )}
                      {onOpenEndings && (
                        <button
                          type="button"
                          onClick={onOpenEndings}
                          className="btn-hardware px-2.5 py-1.5 rounded-lg bg-[#1C1917]/90 hover:bg-stone-900 border border-amber-400/50 text-amber-200 font-bold text-xs inline-flex items-center gap-1 shadow"
                        >
                          <Trophy className="w-3.5 h-3.5 text-amber-300" />
                          结局图鉴 ({unlockedEndingCount}/{ENDING_CATALOG.length})
                        </button>
                      )}
                    </div>
                    <span className="text-[9px] font-mono text-stone-300/80">
                      实景消防档案图 · CC Wikimedia
                    </span>
                  </div>
                </div>
              </div>

              {/* 教官简评 + 实操可补细节 */}
              <div className="border-l-4 border-[#B91C1C] pl-3.5 space-y-2">
                <p className="text-sm font-semibold text-stone-800 leading-relaxed">
                  {coachingSummary}
                </p>
                {missedPoints.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {missedPoints.map((mp) => (
                      <span
                        key={mp}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-900/10 border border-amber-800/25 text-[11px] font-bold text-amber-950"
                      >
                        <AlertTriangle className="w-3 h-3 text-amber-700 shrink-0" />
                        {mp}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* 编号动作时间轴（与左侧轨迹图 ①②③ 坐标针一一对应，干练不啰嗦） */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-stone-600">
                  <span>关键动作时间轴（对应左侧平面图编号）</span>
                  <span className="font-mono text-[11px] text-stone-500">共 {decisions.length} 项</span>
                </div>

                <div className="max-h-[215px] overflow-y-auto divide-y divide-stone-300/70 border border-stone-300 rounded-lg bg-[#FBF8F2] px-3">
                  {decisions.length === 0 ? (
                    <div className="py-4 text-xs text-stone-500">
                      未记录到消防设施交互。记住进走廊前先浸湿毛巾、按 T 试门温、按 C 弯腰低姿。
                    </div>
                  ) : (
                    decisions.map((d, idx) => (
                      <div key={d.id} className="py-2 flex items-start gap-2.5 text-xs">
                        <span
                          className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center font-mono font-bold text-[10px] text-white mt-0.5 ${
                            d.good ? 'bg-[#15803D]' : 'bg-[#B91C1C]'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className={`font-bold ${d.good ? 'text-stone-900' : 'text-[#B91C1C]'}`}>
                              {d.title}
                            </span>
                            <span className="font-mono text-[11px] text-stone-500 shrink-0">
                              {d.timeSec.toFixed(1)}s
                            </span>
                          </div>
                          {!d.good && (
                            <div className="text-[11px] text-red-900/80 mt-0.5">{d.detail}</div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* 火场 7 大结局探索进度条 + 下一条隐藏/警示结局探索线索 */}
            <div className="rounded-xl bg-[#ECE5D8] border border-stone-300/90 px-3.5 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-stone-800">
                  <Trophy className="w-3.5 h-3.5 text-amber-700" />
                  <span>
                    火场多结局收集：{unlockedEndingCount} / {ENDING_CATALOG.length}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {ENDING_CATALOG.map((item) => {
                    const done = unlockedSet.has(item.id);
                    const isCurrent = item.id === achievedEnding.id;
                    return (
                      <span
                        key={item.id}
                        title={`${item.code} ${item.tag}`}
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold border ${
                          done
                            ? item.category === 'win'
                              ? 'bg-emerald-700 text-white border-emerald-800'
                              : 'bg-[#B91C1C] text-white border-red-900'
                            : 'bg-stone-200/70 text-stone-400 border-stone-300 border-dashed'
                        } ${isCurrent ? 'ring-2 ring-amber-500 ring-offset-1 ring-offset-[#ECE5D8]' : ''}`}
                      >
                        {item.code}
                      </span>
                    );
                  })}
                </div>
              </div>

              {nextUndiscovered ? (
                <div className="flex items-center justify-between gap-2 text-[11px] text-stone-700 leading-snug">
                  <span className="truncate">
                    <strong className="text-[#991B1B]">
                      待解锁线索（{nextUndiscovered.code} {nextUndiscovered.tag}）：
                    </strong>
                    {nextUndiscovered.triggerHint}
                  </span>
                  {onOpenEndings && (
                    <button
                      type="button"
                      onClick={onOpenEndings}
                      className="shrink-0 font-bold text-[#B91C1C] hover:underline"
                    >
                      打开图鉴 →
                    </button>
                  )}
                </div>
              ) : (
                <div className="text-[11px] font-bold text-emerald-800">
                  🏆 已集齐全部 7/7 火场实景结局！你已掌握高校宿舍火灾全场景自救铁律。
                </div>
              )}
            </div>

            {/* 底部行动按钮组 */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-hardware h-11 rounded-xl bg-[#B91C1C] hover:bg-red-800 text-white font-black text-sm flex items-center justify-center gap-1.5 shadow"
                >
                  <Download className="w-4 h-4" />
                  保存勘验档案 PNG
                </button>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="btn-hardware h-11 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-[#F5F0E6] font-bold text-sm flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copied ? '已复制分享文案' : '复制分享给室友'}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onReplay}
                  className="btn-hardware h-10 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {metrics.survived ? '再练一次（冲击满分）' : '立即重练（规避致命失误）'}
                </button>
                <button
                  type="button"
                  onClick={onBackHome}
                  className="btn-hardware h-10 rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Home className="w-3.5 h-3.5" />
                  返回首页
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
