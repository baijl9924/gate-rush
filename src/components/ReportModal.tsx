import React, { useEffect, useMemo, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  Award,
  Check,
  Copy,
  Download,
  Home,
  RotateCcw,
  Smartphone,
} from 'lucide-react';
import { LEVEL_CONFIGS, LEVEL_LIST } from '../config/levels';
import { buildShareText, renderReportCardDataUrl } from '../render/reportCardCanvas';
import { buildFullReport } from '../sim/metrics';
import type { LevelId, SimState } from '../sim/types';

export interface ReportModalProps {
  state: SimState;
  reduceMotion: boolean;
  onReplay: () => void;
  onSelectLevel: (levelId: LevelId) => void;
  onGoHome: () => void;
}

const ReportModal: React.FC<ReportModalProps> = ({
  state,
  reduceMotion,
  onReplay,
  onSelectLevel,
  onGoHome,
}) => {
  const report = useMemo(() => buildFullReport(state), [state]);
  const [posterUrl, setPosterUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const level = LEVEL_CONFIGS[state.levelId];
  const shareText = useMemo(() => buildShareText(report), [report]);

  useEffect(() => {
    const url = renderReportCardDataUrl(report);
    setPosterUrl(url);
  }, [report]);

  useEffect(() => {
    if (typeof window === 'undefined' || reduceMotion) return;
    const isTopTier =
      report.titleRule.id === 'early_bodhisattva' ||
      report.titleRule.id === 'south_gate_anchor' ||
      report.titleRule.id === 'bus_vip_escort' ||
      report.titleRule.id === 'cat_whisperer';
    try {
      void confetti({
        particleCount: isTopTier ? 90 : 38,
        spread: isTopTier ? 74 : 52,
        origin: { y: 0.62 },
        colors: ['#F5B700', '#16C47F', '#F97316', '#38BDF8', '#FEF08A'],
      });
    } catch {
      // 无 canvas 环境安全降级
    }
  }, [report.titleRule.id, reduceMotion]);

  const handleDownload = () => {
    if (!posterUrl) return;
    const link = document.createElement('a');
    link.href = posterUrl;
    link.download = `南门交通体检单-${level.name}-${report.titleRule.title}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      className="fixed inset-0 z-50 bg-[#0B0E14]/80 backdrop-blur-md overflow-y-auto flex items-start sm:items-center justify-center p-3 sm:p-5"
    >
      <div className="w-full max-w-2xl bg-[#161B24] text-[#F5F2EA] rounded-2xl shadow-2xl border border-[#2D3648] overflow-hidden my-auto">
        <div className="h-1.5 w-full bg-[#B94533]" />
        <div className="px-5 py-4 bg-[#1A202C] flex items-center justify-between gap-3 border-b border-[#2D3648]">
          <div>
            <div className="text-xs font-bold text-[#F5B700]">08:00 上课铃响，早高峰执勤结束</div>
            <h2 id="report-modal-title" className="text-xl sm:text-2xl font-black text-[#F5F2EA]">
              《南门交通体检单》已生成
            </h2>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs sm:text-sm font-black bg-[#F5B700] text-[#12161E] shrink-0">
            <Award className="w-4 h-4" />
            {report.titleRule.title}
          </span>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* 左侧高清体检单海报 */}
          <div className="md:col-span-6 flex flex-col items-center">
            {posterUrl ? (
              <img
                src={posterUrl}
                alt={`南门交通体检单：${report.titleRule.title}`}
                className="w-full max-w-[320px] rounded-xl shadow-xl border border-[#2D3648] select-auto"
              />
            ) : (
              <div className="w-full max-w-[320px] aspect-[760/1040] rounded-xl bg-[#1A202C] animate-pulse" />
            )}
            <p className="inline-flex items-center gap-1.5 text-xs text-[#9BA5B7] mt-2.5 text-center">
              <Smartphone className="w-3.5 h-3.5 text-[#F5B700]" />
              <span>手机或微信长按上方图片即可保存到相册</span>
            </p>
          </div>

          {/* 右侧称号诊断与操作 */}
          <div className="md:col-span-6 space-y-3.5">
            <div
              className="rounded-xl p-4 border-2 text-slate-900"
              style={{
                backgroundColor: report.titleRule.bgTint,
                borderColor: report.titleRule.accentColor,
              }}
            >
              <div className="flex items-center justify-between">
                <span
                  className="text-xs font-black"
                  style={{ color: report.titleRule.accentColor }}
                >
                  综合称号评定
                </span>
                <span
                  className="text-xs font-black px-2 py-0.5 rounded bg-white/85"
                  style={{ color: report.titleRule.accentColor }}
                >
                  {report.titleRule.stamp}
                </span>
              </div>
              <div className="text-2xl font-black text-slate-900 mt-1">
                {report.titleRule.title}
              </div>
              <p className="text-xs sm:text-sm text-slate-700 mt-1.5 leading-relaxed">
                {report.diagnosis}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={handleDownload}
                className="btn-hardware min-h-[48px] rounded-xl bg-[#F5B700] hover:bg-[#FFC724] text-[#12161E] font-black text-sm px-3 shadow-[0_3px_0_#A17400] flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>保存体检单</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyShare()}
                className="btn-hardware min-h-[48px] rounded-xl bg-[#232B3A] hover:bg-[#2C3648] text-[#F5F2EA] font-extrabold text-sm px-3 border border-[#38445A] flex items-center justify-center gap-1.5"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-[#16C47F]" />
                ) : (
                  <Copy className="w-4 h-4 text-[#F5B700]" />
                )}
                <span>{copied ? '已复制文案' : '复制分享文案'}</span>
              </button>
            </div>

            <div className="bg-[#12161E] rounded-xl p-3 border border-[#242C3B] text-xs text-[#C4CCD9] leading-relaxed select-text">
              {shareText}
            </div>

            <div>
              <div className="text-xs font-bold text-[#9BA5B7] mb-1.5">切换其他关卡挑战</div>
              <div className="grid grid-cols-3 gap-1.5">
                {LEVEL_LIST.map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => onSelectLevel(lvl.id)}
                    className={`btn-hardware min-h-[46px] rounded-xl border text-xs font-extrabold px-1.5 py-1 ${
                      lvl.id === state.levelId
                        ? 'bg-[#232B3A] border-[#F5B700] text-[#F5B700]'
                        : 'bg-[#1A202C] border-[#2D3648] text-[#C4CCD9] hover:border-[#475569]'
                    }`}
                  >
                    <div>{lvl.badge}</div>
                    <div className="truncate font-bold">{lvl.name}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={onReplay}
                className="btn-hardware min-h-[48px] rounded-xl bg-[#16C47F] hover:bg-[#1AD98E] text-[#0B1F16] font-black text-sm shadow-[0_3px_0_#0D7D50] flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-4 h-4" />
                <span>再来一局</span>
              </button>
              <button
                type="button"
                onClick={onGoHome}
                className="btn-hardware min-h-[48px] rounded-xl bg-[#232B3A] hover:bg-[#2C3648] text-[#F5F2EA] font-extrabold text-sm border border-[#38445A] flex items-center justify-center gap-1.5"
              >
                <Home className="w-4 h-4" />
                <span>返回首页</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ReportModal;
