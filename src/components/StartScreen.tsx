import React from 'react';
import { Film, Flame, Hand, Play, ShieldAlert, Users } from 'lucide-react';
import { SPECIAL_CG_CATALOG } from '../config/cinematics';

interface StartScreenProps {
  unlockedCgCount: number;
  onStart: () => void;
  onOpenCgGallery: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  unlockedCgCount,
  onStart,
  onOpenCgGallery,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-4 sm:p-10 overflow-y-auto">
      <div className="fixed inset-0 bg-gradient-to-r from-[#090d14]/90 via-[#090d14]/45 to-transparent pointer-events-none" />

      <div className="pointer-events-auto relative w-full max-w-[430px] my-auto rounded-2xl border border-white/15 bg-[#0b1019]/90 backdrop-blur-md shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500" />

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between text-[11px] font-mono font-bold">
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              02:15 · 4号宿舍楼 4F 实景
            </span>
            <span className="text-emerald-400">SMOKE ESCAPE 3D</span>
          </div>

          <div>
            <h1 className="text-3xl font-black tracking-tight text-white">
              3 分钟宿舍火场逃生
            </h1>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
              凌晨 02:15，402 门外违规飞线电瓶爆燃断电。有毒黑烟急剧压顶——站立吸烟数秒即会缺氧昏迷，盲推火门、误乘电梯或泼水灭带电火皆会瞬间致命。
            </p>
          </div>

          {/* 4 项核心生死流程速览（紧凑一体，告别重复的多场景切换卡片！） */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-300 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight">叫醒室友 &amp; 湿巾</div>
                <div className="text-[10px] text-slate-400">结伴撤离 · 过滤烟尘</div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <Hand className="w-4 h-4 text-amber-300 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight">手背试温防轰燃</div>
                <div className="text-[10px] text-slate-400">避开 94°C 404 火门</div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-400 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight">先拉总闸再灭火</div>
                <div className="text-[10px] text-slate-400">严禁泼水 · 干粉压根</div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight">弯腰下 1F 楼梯</div>
                <div className="text-[10px] text-slate-400">拒乘电梯 · 驰援 403</div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onStart}
            className="btn-hardware animate-pulse-gold w-full h-12 rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 text-slate-950 font-black text-base tracking-wide flex items-center justify-center gap-2 shadow-[0_4px_0_#065f46] hover:brightness-105"
          >
            <Play className="w-5 h-5 fill-slate-950" />
            <span>进入 402 宿舍 · 开始演练</span>
          </button>

          <button
            type="button"
            onClick={onOpenCgGallery}
            className="btn-hardware w-full h-9 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5"
          >
            <Film className="w-3.5 h-3.5 text-amber-300" />
            <span>3D 实景 CG 档案放映室（已解锁 {unlockedCgCount}/{SPECIAL_CG_CATALOG.length}）</span>
          </button>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400 pt-0.5">
            <span>
              <strong className="text-white">WASD</strong> 移动
            </span>
            <span>
              <strong className="text-emerald-300">C</strong> 低姿
            </span>
            <span>
              <strong className="text-amber-300">T</strong> 试门温
            </span>
            <span>
              <strong className="text-sky-300">F</strong> 交互
            </span>
            <span>
              <strong className="text-orange-300">Space</strong> 灭火
            </span>
            <span>
              <strong className="text-yellow-200">L</strong> 手电
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
