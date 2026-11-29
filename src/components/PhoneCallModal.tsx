import React, { useEffect, useMemo } from 'react';
import { Phone, X } from 'lucide-react';
import { Call119Quality } from '../sim/types';

interface PhoneCallModalProps {
  /** 用于打乱选项顺序（同一局固定） */
  seed: number;
  onChoose: (quality: Call119Quality) => void;
  onClose: () => void;
}

interface CallOption {
  quality: Call119Quality;
  text: string;
}

const OPTIONS: readonly CallOption[] = [
  {
    quality: 'precise',
    text: '“4 号宿舍楼 4 层 402，走廊里电瓶车着火了，烟很大，我们宿舍 2 个人。我的电话是 138xxxx。”',
  },
  { quality: 'vague', text: '“喂！宿舍着火了！快来救人啊！”' },
  { quality: 'vague', text: '“学校这边好像有地方冒烟了，你们快过来看看。”' },
];

/**
 * 掏手机拨打 119：选择你会怎么说。
 * 教学点：报警要讲清「几号楼 · 几层 · 几号房 · 什么东西着火 · 有没有人被困 · 联系电话」。
 */
export const PhoneCallModal: React.FC<PhoneCallModalProps> = ({ seed, onChoose, onClose }) => {
  const ordered = useMemo(() => {
    const rot = Math.abs(seed) % OPTIONS.length;
    return [...OPTIONS.slice(rot), ...OPTIONS.slice(0, rot)];
  }, [seed]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) % 3;
      if (idx >= 0 && ordered[idx]) {
        e.preventDefault();
        onChoose(ordered[idx].quality);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onChoose, onClose, ordered]);

  return (
    <div className="pointer-events-auto fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0b1019] border border-red-400/50 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 bg-red-600/90">
          <div className="flex items-center gap-2 text-white font-black">
            <Phone className="w-4 h-4" />
            正在拨打 119……
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="挂断"
            className="btn-hardware w-8 h-8 rounded-lg bg-black/25 text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-sm text-slate-200">
            <span className="text-red-300 font-bold">接警员：</span>“这里是 119，请讲。”
          </p>
          <p className="text-xs text-slate-400">你会怎么说？（按 1 / 2 / 3 选择，演练暂停中）</p>
          <div className="space-y-2">
            {ordered.map((opt, i) => (
              <button
                key={i}
                type="button"
                onClick={() => onChoose(opt.quality)}
                className="btn-hardware w-full text-left rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 hover:border-red-300/60 px-3.5 py-2.5 text-sm text-slate-100 flex gap-2.5"
              >
                <span className="shrink-0 w-6 h-6 rounded-md bg-red-500/80 text-white font-black text-xs flex items-center justify-center">
                  {i + 1}
                </span>
                <span>{opt.text}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
