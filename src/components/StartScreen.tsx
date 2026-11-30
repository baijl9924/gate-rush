import React from 'react';
import { Dice5, Eye, Film, Flame, Hand, Lock, Phone, Play, ShieldAlert, Sparkles, Trophy, Users } from 'lucide-react';
import { ENDING_CATALOG } from '../config/cinematics';

interface StartScreenProps {
  unlockedEndingCount: number;
  drillUnlocked: boolean;
  reduceMotion: boolean;
  onStart: () => void;
  onStartDrill: () => void;
  onOpenEndings: () => void;
  onReplayHomeVideo: () => void;
  onToggleReduceMotion: () => void;
}

export const StartScreen: React.FC<StartScreenProps> = ({
  unlockedEndingCount,
  drillUnlocked,
  reduceMotion,
  onStart,
  onStartDrill,
  onOpenEndings,
  onReplayHomeVideo,
  onToggleReduceMotion,
}) => {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center sm:justify-start p-4 sm:p-10 overflow-y-auto">
      <div className="fixed inset-0 bg-gradient-to-r from-[#090d14]/90 via-[#090d14]/45 to-transparent pointer-events-none" />

      <div className="cinema-start-enter pointer-events-auto relative w-full max-w-[440px] my-auto rounded-2xl border border-white/15 bg-[#0b1019]/95 shadow-[0_24px_60px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="h-1 w-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500" />

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between text-[11px] font-mono font-bold gap-2">
            <span className="inline-flex items-center gap-1.5 text-red-400">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              02:15 · 4 号宿舍楼 4F
            </span>
            <button
              type="button"
              onClick={onReplayHomeVideo}
              className="btn-hardware inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 text-amber-200 text-[10px] font-bold tracking-wide"
              title="重播 2.39:1 主页字符流消防科普片头"
            >
              <Film className="w-3 h-3 text-amber-300" />
              <span>重播科普片头</span>
            </button>
          </div>

          <div>
            <h1 className="text-3xl font-black tracking-tight text-white">3 分钟宿舍火场逃生</h1>
            <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-300">
              凌晨 02:15，楼道里违规充电的电瓶车起火，浓烟正在压下来。你只有一次机会做对选择——报警、试门、低姿，判断是撤离还是关门待援。
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <Phone className="w-4 h-4 text-red-300 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight flex items-center gap-1">
                  AI 119 接警 <Sparkles className="w-3 h-3 text-amber-300" />
                </div>
                <div className="text-[10px] text-slate-400">语音/自由口述六要素</div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <Users className="w-4 h-4 text-purple-300 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight flex items-center gap-1">
                  AI 舍友协作 <Sparkles className="w-3 h-3 text-amber-300" />
                </div>
                <div className="text-[10px] text-slate-400">劝阻冲动 · 指挥 3D 分工</div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <Hand className="w-4 h-4 text-amber-300 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight">试门 & 低姿</div>
                <div className="text-[10px] text-slate-400">门烫不开 · 弯腰避毒烟</div>
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/80 border border-white/10 p-2.5 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
              <div>
                <div className="font-bold text-white leading-tight flex items-center gap-1">
                  双生路平级 <Flame className="w-3 h-3 text-orange-400" />
                </div>
                <div className="text-[10px] text-slate-400">小火快跑 · 浓烟关门待援</div>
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

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={drillUnlocked ? onStartDrill : undefined}
              disabled={!drillUnlocked}
              title={drillUnlocked ? '每局随机火情，背不出标准答案' : '先在标准演练中生还一次即可解锁'}
              className={`btn-hardware h-10 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                drillUnlocked
                  ? 'bg-violet-500/20 hover:bg-violet-500/30 border-violet-300/50 text-violet-100'
                  : 'bg-white/5 border-white/10 text-slate-500 cursor-not-allowed'
              }`}
            >
              {drillUnlocked ? <Dice5 className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              {drillUnlocked ? '随机火情演练' : '随机演练（生还后解锁）'}
            </button>
            <button
              type="button"
              onClick={onOpenEndings}
              className="btn-hardware h-10 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-300" />
              结局图鉴 {unlockedEndingCount}/{ENDING_CATALOG.length}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-400 pt-0.5">
            <span>
              <strong className="text-white">WASD</strong> 移动
            </span>
            <span>
              <strong className="text-emerald-300">C</strong> 低姿
            </span>
            <span>
              <strong className="text-amber-300">T</strong> 试门
            </span>
            <span>
              <strong className="text-sky-300">F</strong> 交互
            </span>
            <span>
              <strong className="text-red-300">G</strong> AI 119
            </span>
            <span>
              <strong className="text-purple-300">V</strong> AI 舍友
            </span>
            <span>
              <strong className="text-orange-300">Space</strong> 灭火器
            </span>
            <span>
              <strong className="text-yellow-200">L</strong> 手电
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleReduceMotion}
            className="w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-[11px] text-slate-400 flex items-start gap-2 hover:bg-white/[0.06]"
          >
            <Eye className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-300" />
            <span>
              含火焰、闪光与倒地画面。光敏性癫痫或易眩晕者请开启「减弱闪烁与震动」：
              <strong className={reduceMotion ? 'text-emerald-400 ml-1' : 'text-slate-200 ml-1'}>
                {reduceMotion ? '已开启' : '点此开启'}
              </strong>
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
