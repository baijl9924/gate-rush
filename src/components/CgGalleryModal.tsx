import React from 'react';
import { AlertTriangle, CheckCircle2, Lock, Play, ShieldCheck, Trophy, X } from 'lucide-react';
import { ENDING_CATALOG, EndingCatalogItem, EndingId } from '../config/cinematics';

interface CgGalleryModalProps {
  unlockedIds: readonly string[];
  /** 评委模式（URL ?judge=1 或弹窗内一键开启）：所有结局可直接放映 */
  judgeMode?: boolean;
  onToggleJudgeMode?: () => void;
  onPlayEnding: (id: EndingId) => void;
  onClose: () => void;
}

/**
 * 「火场 7 大结局图鉴」（2 个生还结局 + 5 个死亡警示结局）：
 * - 玩家只能重看自己在演练中达成过的结局，未达成的只显示线索（鼓励亲自去试，而不是看片）
 * - 评委模式（?judge=1 或右上角切换）可直接放映全部结局并解锁随机火情演练
 */
export const CgGalleryModal: React.FC<CgGalleryModalProps> = ({
  unlockedIds,
  judgeMode = false,
  onToggleJudgeMode,
  onPlayEnding,
  onClose,
}) => {
  const unlockedSet = new Set(unlockedIds);
  const winEndings = ENDING_CATALOG.filter((e) => e.category === 'win');
  const failEndings = ENDING_CATALOG.filter((e) => e.category === 'fail');
  const unlockedCount = ENDING_CATALOG.filter((e) => unlockedSet.has(e.id)).length;

  const renderCard = (item: EndingCatalogItem) => {
    const unlocked = unlockedSet.has(item.id);
    const isWin = item.category === 'win';
    const toneClass = isWin
      ? 'border-emerald-500/35 bg-emerald-950/25 hover:border-emerald-400/75'
      : 'border-rose-500/30 bg-rose-950/20 hover:border-rose-400/75';
    const badgeClass = isWin
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
      : 'bg-rose-500/20 text-rose-300 border-rose-400/40';

    return (
      <div
        key={item.id}
        className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${toneClass}`}
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-black/50 text-slate-200 border border-white/10 shrink-0">
                {item.code}
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold truncate ${badgeClass}`}
              >
                {isWin ? <ShieldCheck className="w-3 h-3 shrink-0" /> : <AlertTriangle className="w-3 h-3 shrink-0" />}
                {item.tag}
              </span>
            </div>

            <div className="flex items-center gap-1.5 text-[10px] font-mono shrink-0">
              {unlocked && (
                <span className="inline-flex items-center gap-0.5 text-emerald-400 font-bold">
                  <CheckCircle2 className="w-3 h-3" /> 已达成
                </span>
              )}
              <span className="text-slate-400">{item.durationLabel}</span>
            </div>
          </div>

          <div className="text-sm font-black text-white leading-snug">
            {unlocked || judgeMode ? item.title : '？？？（尚未在演练中达成）'}
          </div>
          <p className="text-[11px] text-slate-300/90 leading-relaxed">
            {!unlocked && !judgeMode && <span className="text-amber-300 font-bold">线索：</span>}
            {item.triggerHint}
          </p>
        </div>

        <button
          type="button"
          onClick={() => (unlocked || judgeMode) && onPlayEnding(item.id)}
          disabled={!unlocked && !judgeMode}
          className={`btn-hardware w-full h-9 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 ${
            unlocked || judgeMode
              ? 'bg-white/10 hover:bg-white/20 text-white'
              : 'bg-white/[0.03] text-slate-500 cursor-not-allowed'
          }`}
        >
          {unlocked || judgeMode ? <Play className="w-3.5 h-3.5 fill-white" /> : <Lock className="w-3.5 h-3.5" />}
          <span>{unlocked ? '重看 3D 结局' : judgeMode ? '评委模式 · 直接放映' : '在演练中达成后解锁'}</span>
        </button>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md p-3 sm:p-6 flex items-center justify-center overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-[#0b111b] border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.9)] overflow-hidden my-auto">
        <div className="h-1 bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500" />

        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-amber-300">
              <Trophy className="w-4 h-4" />
              <span>火场 7 大结局图鉴</span>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-emerald-300 text-[11px]">
                实操已达成 {unlockedCount} / {ENDING_CATALOG.length}
              </span>
              {onToggleJudgeMode && (
                <button
                  type="button"
                  onClick={onToggleJudgeMode}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
                    judgeMode
                      ? 'bg-sky-500/25 border-sky-400/60 text-sky-200'
                      : 'bg-white/5 hover:bg-white/15 border-white/15 text-slate-300'
                  }`}
                >
                  {judgeMode ? '✓ 评委演示模式已开' : '评委/教官演示解锁'}
                </button>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-1">
              2 个生还结局 + 5 个死亡警示结局。在演练中达成过的结局可以重看；没达成的只给线索——去演练里亲自试一次。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭结局图鉴"
            className="btn-hardware w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[68vh] overflow-y-auto">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-300 tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>生还结局 · HAPPY ENDINGS ({winEndings.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {winEndings.map(renderCard)}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold text-rose-300 tracking-wide">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>死亡警示结局 · BAD ENDINGS ({failEndings.length})</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {failEndings.map(renderCard)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
