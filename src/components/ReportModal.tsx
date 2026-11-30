import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dice5,
  Download,
  Film,
  Home,
  Loader2,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
  Volume2,
  X,
  ZoomIn,
} from 'lucide-react';
import { askAiDebrief, requestAiTts } from '../ai/fireAiClient';
import { soundEngine } from '../audio/soundEngine';
import { ENDING_CATALOG, resolveEndingItem } from '../config/cinematics';
import { getScenarioConfig } from '../config/scenarios';
import { renderEscapeReportDataUrl } from '../render/reportCardCanvas';
import { FullEscapeReport } from '../sim/types';

interface ReportModalProps {
  report: FullEscapeReport;
  unlockedEndingIds?: readonly string[];
  drillUnlocked?: boolean;
  onStartDrill?: () => void;
  onReplay: () => void;
  onReplayCase?: () => void;
  onOpenEndings?: () => void;
  onBackHome: () => void;
}

const PREVENTION_ITEMS = [
  {
    title: '电瓶车严禁进楼、飞线充电',
    desc: '本局起火的直接原因。教育部《教育系统重大事故隐患判定指南》明确将其列为重大隐患；据公开报道，90% 电动车火灾伤亡发生在门厅、过道和楼梯间。',
  },
  {
    title: '绝不在楼梯间与安全出口堆放杂物',
    desc: '本局西侧楼梯门被纸箱堵死，直接断掉一条逃生路。平时看到楼道堆物应及时向宿管或保卫处反映。',
  },
  {
    title: '排查宿舍违规大功率电器与劣质排插',
    desc: '据国家消防救援局公布，2024 年全国高校火灾中宿舍占 46.9%，电气故障占 54.8%。人走断电、不用三无电器。',
  },
  {
    title: '两条生路同等正确，核心是先判断',
    desc: '「小火快跑、浓烟关门」：火小可控才断电扑救，路径畅通尽快下楼；一旦门烫或浓烟封路，立刻退回房间关门封缝、报警、阳台示意待援。',
  },
] as const;

export const ReportModal: React.FC<ReportModalProps> = ({
  report,
  unlockedEndingIds = [],
  drillUnlocked = true,
  onStartDrill,
  onReplay,
  onReplayCase,
  onOpenEndings,
  onBackHome,
}) => {
  const [copied, setCopied] = useState(false);
  const [preventionOpen, setPreventionOpen] = useState(true);
  const [posterZoomed, setPosterZoomed] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<{ text: string; meta: string } | null>(null);

  const handleAskDebrief = async (qRaw?: string) => {
    const q = (qRaw ?? aiQuestion).trim();
    if (!q || aiLoading) return;
    setAiOpen(true);
    setAiQuestion('');
    setAiLoading(true);
    const res = await askAiDebrief(q, report);
    setAiAnswer({
      text: res.reply,
      meta: res.source === 'llm' ? `AI 教官 · Qwen-Flash ${res.latencyMs}ms` : '本地官方规范复盘',
    });
    setAiLoading(false);
  };

  useEffect(() => {
    if (!posterZoomed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        setPosterZoomed(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [posterZoomed]);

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
      const otherWin = locked.find((e) => e.category === 'win');
      if (otherWin) return otherWin;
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
    <div className="fixed inset-0 z-40 bg-black/80 backdrop-blur-md overflow-y-auto p-3 sm:p-5 flex items-center justify-center">
      <div className="w-full max-w-6xl rounded-2xl bg-[#F5F0E6] text-[#1C1917] border border-stone-400/50 shadow-[0_28px_80px_rgba(0,0,0,0.8)] overflow-hidden my-auto">
        <div className="h-2 bg-[#B91C1C]" />
        <div className="h-0.5 bg-[#1C1917]" />

        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* 左侧：纸质勘验复盘档案图（加大显示面积 + 点击可全屏高清放大查看） */}
          <div className="md:col-span-6 bg-[#E7DFD1] p-4 sm:p-5 flex flex-col items-center justify-center border-b md:border-b-0 md:border-r border-stone-300">
            <button
              type="button"
              onClick={() => setPosterZoomed(true)}
              aria-label="放大查看高清勘验档案图"
              className="group relative w-full max-w-[520px] rounded-md overflow-hidden shadow-[0_12px_32px_rgba(28,25,23,0.28)] border border-stone-400/60 cursor-zoom-in focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
            >
              <img
                src={posterDataUrl}
                alt="4F 宿舍火场演练勘验档案"
                className="w-full h-auto block"
              />
              <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#1C1917]/85 text-[#F5F0E6] text-xs font-bold shadow group-hover:bg-[#B91C1C] transition-colors">
                <ZoomIn className="w-3.5 h-3.5" />
                点击放大查看
              </span>
            </button>
            <p className="mt-2.5 text-xs text-stone-600 font-medium text-center">
              点击档案图可高清放大 · 也可下载 PNG 或手机长按转发室友对比轨迹
            </p>
          </div>

          {/* 右侧：复盘、AI 消防教官追问、预防隐患、行动按钮 */}
          <div className="md:col-span-6 p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              {/* 纪实横幅 */}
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
                      <span className="text-stone-300 uppercase tracking-wider">{cfg.name}</span>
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
                          图鉴 ({unlockedEndingCount}/{ENDING_CATALOG.length})
                        </button>
                      )}
                    </div>
                    <span className="text-[9px] font-mono text-stone-300/80">
                      消防救援实景 · Wikimedia Commons
                    </span>
                  </div>
                </div>
              </div>

              {/* 教官简评 + 实操可补细节 */}
              <div className="border-l-4 border-[#B91C1C] pl-3.5 space-y-2">
                <p className="text-sm font-semibold text-stone-800 leading-relaxed">{coachingSummary}</p>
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

              {/* 编号动作时间轴 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs font-bold text-stone-600">
                  <span>关键动作时间轴（对应左侧平面图编号）</span>
                  <span className="font-mono text-[11px] text-stone-500">
                    共 {decisions.length} 项
                    {metrics.checkpointRetries > 0 ? ` · 回溯 ${metrics.checkpointRetries} 次` : ''}
                  </span>
                </div>

                <div className="max-h-[155px] overflow-y-auto divide-y divide-stone-300/70 border border-stone-300 rounded-lg bg-[#FBF8F2] px-3">
                  {decisions.length === 0 ? (
                    <div className="py-3 text-xs text-stone-500">
                      未记录到消防设施交互。记住进走廊前先报警（G）、浸湿毛巾、按 T 试门把手、按 C 弯腰低姿。
                    </div>
                  ) : (
                    decisions.map((d, idx) => (
                      <div key={d.id} className="py-1.5 flex items-start gap-2 text-xs">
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
                          {!d.good && <div className="text-[11px] text-red-900/80 mt-0.5">{d.detail}</div>}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* AI 消防教官结合本局遥测追问 */}
              <div className="rounded-xl bg-[#ECE5D8] border border-stone-300/90 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setAiOpen((v) => !v)}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-black text-stone-800 hover:bg-stone-300/40"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#B91C1C]" />
                    问问 AI 消防教官 · 结合本局轨迹与你的真实宿舍
                  </span>
                  {aiOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {aiOpen && (
                  <div className="px-3.5 pb-3 space-y-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        '复盘一下我这局最危险的一步是什么？',
                        '我现实住 6 楼而且宿舍没阳台，门外着火怎么自救？',
                        '凌晨 1 楼大厅电瓶车起火，楼上该跑还是关门待援？',
                      ].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          disabled={aiLoading}
                          onClick={() => void handleAskDebrief(preset)}
                          className="px-2 py-1 rounded-md bg-[#FBF8F2] hover:bg-white border border-stone-300 text-[11px] font-bold text-stone-700 text-left"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleAskDebrief();
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={aiQuestion}
                        onChange={(e) => setAiQuestion(e.target.value)}
                        placeholder="问任何真实宿舍消防问题…"
                        maxLength={120}
                        className="flex-1 h-8 rounded-lg bg-[#FBF8F2] border border-stone-300 px-2.5 text-xs text-stone-900 outline-none focus:border-[#B91C1C]"
                      />
                      <button
                        type="submit"
                        disabled={aiLoading || !aiQuestion.trim()}
                        className="btn-hardware h-8 px-2.5 rounded-lg bg-[#1C1917] text-[#F5F0E6] text-xs font-bold inline-flex items-center gap-1 disabled:opacity-45"
                      >
                        {aiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                        提问
                      </button>
                    </form>
                    {aiAnswer && (
                      <div className="rounded-lg bg-[#FBF8F2] border border-stone-300 p-2.5 space-y-1">
                        <div className="flex items-center justify-between text-[10px] font-mono text-stone-500">
                          <span className="inline-flex items-center gap-1 font-bold text-[#B91C1C]">
                            <MessageSquare className="w-3 h-3" />
                            消防教官答复
                          </span>
                          <div className="flex items-center gap-2">
                            <span>{aiAnswer.meta}</span>
                            <button
                              type="button"
                              onClick={() => {
                                void requestAiTts(aiAnswer.text, 'instructor').then((wav) => {
                                  if (wav) soundEngine.playDynamicWavBase64(wav, 'direct', 0.98, true, 1.05);
                                });
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-stone-200 hover:bg-stone-300 text-stone-800 font-sans font-bold"
                            >
                              <Volume2 className="w-3 h-3" />
                              朗读
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-stone-800 leading-relaxed">{aiAnswer.text}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 「这场火本可避免」预防复盘 */}
              <div className="rounded-xl bg-[#ECE5D8] border border-stone-300/90 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setPreventionOpen((v) => !v)}
                  className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-black text-stone-800 hover:bg-stone-300/40"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-800" />
                    这场火本可避免 · 宿舍防火与双生路复盘
                  </span>
                  {preventionOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                {preventionOpen && (
                  <div className="px-3.5 pb-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    {PREVENTION_ITEMS.map((item) => (
                      <div key={item.title} className="rounded-lg bg-[#FBF8F2] border border-stone-300/80 p-2">
                        <div className="font-black text-stone-900">{item.title}</div>
                        <div className="text-stone-600 mt-0.5 leading-snug">{item.desc}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 7 大结局探索进度条 */}
            <div className="rounded-xl bg-[#ECE5D8] border border-stone-300/90 px-3.5 py-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-black text-stone-800">
                  <Trophy className="w-3.5 h-3.5 text-amber-700" />
                  <span>
                    火场结局收集：{unlockedEndingCount} / {ENDING_CATALOG.length}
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
                      下一条线索（{nextUndiscovered.code} {nextUndiscovered.tag}）：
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
                  已达成全部 7/7 火场结局。建议进入「随机火情演练」测试临场判断。
                </div>
              )}
            </div>

            {/* 底部行动按钮组 */}
            <div className="space-y-2 pt-0.5">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="btn-hardware h-10 rounded-xl bg-[#B91C1C] hover:bg-red-800 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow"
                >
                  <Download className="w-4 h-4" />
                  保存勘验档案 PNG
                </button>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="btn-hardware h-10 rounded-xl bg-[#1C1917] hover:bg-stone-800 text-[#F5F0E6] font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  {copied ? '已复制分享文案' : '复制分享给室友'}
                </button>
              </div>

              <div className={`grid gap-2 ${drillUnlocked && onStartDrill ? 'grid-cols-3' : 'grid-cols-2'}`}>
                <button
                  type="button"
                  onClick={onReplay}
                  className="btn-hardware h-10 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  再练一次
                </button>
                {drillUnlocked && onStartDrill && (
                  <button
                    type="button"
                    onClick={onStartDrill}
                    className="btn-hardware h-10 rounded-xl bg-violet-800 hover:bg-violet-900 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                  >
                    <Dice5 className="w-3.5 h-3.5" />
                    随机火情演练
                  </button>
                )}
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

      {posterZoomed && (
        <div
          onClick={() => setPosterZoomed(false)}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex flex-col items-center"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[820px] flex items-center justify-between gap-2 mb-3 sticky top-0 z-10 bg-black/75 backdrop-blur-md px-3 py-2 rounded-xl border border-white/15"
          >
            <span className="text-xs sm:text-sm font-bold text-[#F5F0E6]">
              4F 宿舍火场演练勘验档案（高清原图 · Esc 关闭）
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownload}
                className="btn-hardware px-3 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-red-800 text-white text-xs font-bold inline-flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                下载 PNG
              </button>
              <button
                type="button"
                onClick={() => setPosterZoomed(false)}
                aria-label="关闭放大预览"
                className="btn-hardware w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          <img
            src={posterDataUrl}
            alt="4F 宿舍火场演练勘验档案高清预览"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[820px] h-auto rounded-lg shadow-2xl border border-stone-500/50 cursor-zoom-out"
          />
        </div>
      )}
    </div>
  );
};
