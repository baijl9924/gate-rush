import React from 'react';
import { AlertTriangle, CheckCircle2, Film, Play, ShieldCheck, Video, X } from 'lucide-react';
import { SPECIAL_CG_CATALOG, SpecialCgId } from '../config/cinematics';

interface CgGalleryModalProps {
  unlockedIds: readonly string[];
  onPlayCg: (id: SpecialCgId) => void;
  onClose: () => void;
}

/**
 * 「火场 3D 实景 CG 放映室」：
 * - 记录玩家实操已解锁的结局/警示 CG（鼓励多周目探索）
 * - 同时允许评委与科普观众一键实时演算预览全部 8 段 3D WebGL 过场与昏迷动画！
 */
export const CgGalleryModal: React.FC<CgGalleryModalProps> = ({
  unlockedIds,
  onPlayCg,
  onClose,
}) => {
  const unlockedSet = new Set(unlockedIds);
  const unlockedCount = SPECIAL_CG_CATALOG.filter((c) => unlockedSet.has(c.id)).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md p-3 sm:p-6 flex items-center justify-center overflow-y-auto">
      <div className="w-full max-w-3xl rounded-2xl bg-[#0b111b] border border-white/15 shadow-[0_28px_80px_rgba(0,0,0,0.9)] overflow-hidden my-auto">
        <div className="h-1 bg-gradient-to-r from-amber-400 via-emerald-400 to-rose-500" />

        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-amber-300">
              <Film className="w-4 h-4" />
              <span>3D 实景 CG 档案放映室</span>
              <span className="px-2 py-0.5 rounded-full bg-white/10 text-emerald-300 text-[11px]">
                实操已解锁 {unlockedCount} / {SPECIAL_CG_CATALOG.length}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              全部 8 段均由实时 3D 引擎现场演算与多角色配音驱动——支持在实战中自然触发，也可点击下方随时直接放映体验。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭 CG 放映室"
            className="btn-hardware w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[68vh] overflow-y-auto">
          {SPECIAL_CG_CATALOG.map((item) => {
            const unlocked = unlockedSet.has(item.id);
            const toneClass =
              item.category === 'win'
                ? 'border-emerald-500/35 bg-emerald-950/25 hover:border-emerald-400/70'
                : item.category === 'intro'
                  ? 'border-sky-500/35 bg-sky-950/25 hover:border-sky-400/70'
                  : 'border-rose-500/30 bg-rose-950/20 hover:border-rose-400/70';
            const badgeClass =
              item.category === 'win'
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                : item.category === 'intro'
                  ? 'bg-sky-500/20 text-sky-300 border-sky-400/40'
                  : 'bg-rose-500/20 text-rose-300 border-rose-400/40';

            return (
              <div
                key={item.id}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${toneClass}`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${badgeClass}`}
                    >
                      {item.category === 'win' ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : item.category === 'intro' ? (
                        <Video className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {item.tag}
                    </span>

                    <div className="flex items-center gap-1.5 text-[10px] font-mono">
                      {unlocked && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-400 font-bold">
                          <CheckCircle2 className="w-3 h-3" /> 已解锁
                        </span>
                      )}
                      <span className="text-slate-400">{item.durationLabel}</span>
                    </div>
                  </div>

                  <div className="text-sm font-black text-white leading-snug">{item.title}</div>
                  <p className="text-[11px] text-slate-300/90 leading-relaxed">{item.triggerHint}</p>
                </div>

                <button
                  type="button"
                  onClick={() => onPlayCg(item.id)}
                  className="btn-hardware w-full h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white font-bold text-xs flex items-center justify-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>立即 3D 实景放映</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
