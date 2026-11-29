import React from 'react';
import { Film, RotateCcw, Undo2 } from 'lucide-react';

interface DeathCardProps {
  title: string;
  lesson: string;
  /** 回溯点距离开局的秒数；null 表示没有可用回溯点 */
  checkpointSec: number | null;
  onRetryCheckpoint: () => void;
  onRestart: () => void;
  onContinue: () => void;
}

/**
 * 死亡后 3 秒关键镜头 → 一句话教训 → 立即从犯错前重试（完整过场可在图鉴/复盘里看）。
 */
export const DeathCard: React.FC<DeathCardProps> = ({
  title,
  lesson,
  checkpointSec,
  onRetryCheckpoint,
  onRestart,
  onContinue,
}) => {
  return (
    <div className="pointer-events-auto fixed inset-0 z-40 flex items-end sm:items-center justify-center p-4 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
      <div className="w-full max-w-md rounded-2xl bg-[#14070a]/95 border border-rose-500/50 shadow-2xl p-5 space-y-4">
        <div>
          <div className="text-[11px] font-mono font-bold text-rose-400 tracking-wider">演练中断</div>
          <h2 className="text-xl font-black text-white mt-1 leading-snug">{title}</h2>
          <p className="text-sm text-rose-100/90 mt-2 leading-relaxed">{lesson}</p>
        </div>
        <div className="space-y-2">
          {checkpointSec !== null && (
            <button
              type="button"
              onClick={onRetryCheckpoint}
              className="btn-hardware w-full h-12 rounded-xl bg-emerald-500 text-slate-950 font-black flex items-center justify-center gap-2"
            >
              <Undo2 className="w-4 h-4" />
              回到 {Math.floor(checkpointSec)} 秒处重试（R）
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onRestart}
              className="btn-hardware h-10 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" />
              整局重来
            </button>
            <button
              type="button"
              onClick={onContinue}
              className="btn-hardware h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-sm font-bold flex items-center justify-center gap-1.5"
            >
              <Film className="w-4 h-4" />
              看完整复盘（Enter）
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
