import React from 'react';
import {
  Bus,
  Cat,
  CloudRain,
  Luggage,
  Play,
  Sun,
  TrafficCone,
  Zap,
  Award,
} from 'lucide-react';
import { LEVEL_LIST } from '../config/levels';
import type { LevelId } from '../sim/types';

interface StartOverlayProps {
  selectedLevel: LevelId;
  onSelectLevel: (level: LevelId) => void;
  onStart: (level: LevelId) => void;
  bestTitles: Partial<Record<LevelId, string>>;
}

const LEVEL_ICONS = {
  sunny: Sun,
  rainy: CloudRain,
  holiday: Luggage,
} as const;

const CONTROL_ITEMS = [
  { icon: TrafficCone, label: '切换相位', desc: '东西车与南北人车交替放行，含 2 秒黄灯清空', color: 'text-[#16C47F]' },
  { icon: Zap, label: '潮汐通道', desc: '开启 20 秒电动车双道提速，冷却 30 秒', color: 'text-teal-300' },
  { icon: Bus, label: '校巴绿波', desc: '点 3D 校巴或绿波键直通，每局限 3 次', color: 'text-[#F5B700]' },
  { icon: Cat, label: '驱离橘猫', desc: '点击占道橘猫让路，卡死超 5 秒保安扣 10 秒', color: 'text-orange-400' },
] as const;

/**
 * 悬浮在实时 3D 校园南门沙盘之上的「交通导视牌」开场覆盖层。
 * 遵循 frontend-design 原则：开屏即呈现真实的 3D 活路口，切换关卡时背景实时换景（晴天/雨天/放假）。
 */
export const StartOverlay: React.FC<StartOverlayProps> = React.memo(
  ({ selectedLevel, onSelectLevel, onStart, bestTitles }) => {
    const activeLevel = LEVEL_LIST.find((l) => l.id === selectedLevel) ?? LEVEL_LIST[0];

    return (
      <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-end lg:justify-center lg:items-start p-3 sm:p-6 bg-gradient-to-t from-[#12161E]/95 via-[#12161E]/45 to-transparent lg:bg-gradient-to-r lg:from-[#12161E]/95 lg:via-[#12161E]/70 lg:to-transparent">
        <section
          aria-label="早八南门指挥官开始菜单"
          className="pointer-events-auto w-full max-w-[460px] bg-[#161B24]/92 backdrop-blur-xl text-[#F5F2EA] rounded-2xl border border-[#2D3648] shadow-2xl overflow-hidden"
        >
          {/* 实体南门交通标牌顶部红砖色带 */}
          <div className="h-1.5 w-full bg-[#B94533]" />

          <div className="p-5 sm:p-6 space-y-5">
            <header className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F5B700]">
                  <span className="inline-block w-2 h-2 rounded-full bg-[#16C47F]" />
                  07:40 至 08:00 早高峰模拟
                </span>
                <span className="text-xs text-[#9BA5B7]">3 分钟一局</span>
              </div>
              <h1 className="text-3xl sm:text-[34px] font-black tracking-tight leading-none text-[#F5F2EA]">
                早八南门指挥官
              </h1>
              <p className="text-sm text-[#C4CCD9] leading-relaxed">
                接管大学南门唯一主路口：切红绿灯、开潮汐通道、给校巴开绿波、赶走占道橘猫，撑到上课铃响领取你的《南门交通体检单》。
              </p>
            </header>

            {/* 关卡路线切换（点击即实时切换背后 3D 沙盘场景！） */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#9BA5B7]">
                <span className="font-bold text-[#D7DFEB]">选择执勤场景（点击实时预览 3D 场景）</span>
              </div>
              <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="关卡选择">
                {LEVEL_LIST.map((lvl) => {
                  const active = lvl.id === selectedLevel;
                  const Icon = LEVEL_ICONS[lvl.theme];
                  const best = bestTitles[lvl.id];

                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => onSelectLevel(lvl.id)}
                      className={`btn-hardware text-left p-2.5 sm:p-3 rounded-xl border transition-colors ${
                        active
                          ? 'bg-[#232B3A] border-[#F5B700] text-[#F5F2EA]'
                          : 'bg-[#12161E]/85 border-[#2A3242] text-[#9BA5B7] hover:border-[#475569] hover:text-[#E2E8F0]'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span
                          className={`text-[11px] font-extrabold ${
                            active ? 'text-[#F5B700]' : 'text-[#7A8599]'
                          }`}
                        >
                          {lvl.badge}
                        </span>
                        <Icon
                          className={`w-4 h-4 ${
                            active ? 'text-[#F5B700]' : 'text-[#64748B]'
                          }`}
                        />
                      </div>
                      <div className="font-extrabold text-xs sm:text-[13px] leading-snug text-[#F5F2EA]">
                        {lvl.name}
                      </div>
                      {best ? (
                        <div className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-[#16C47F] truncate max-w-full">
                          <Award className="w-3 h-3 shrink-0" />
                          <span className="truncate">{best}</span>
                        </div>
                      ) : (
                        <div className="mt-1 text-[10px] text-[#7F8B9F] leading-tight line-clamp-2">
                          {lvl.difficultyLabel}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-[#9BA5B7] leading-relaxed bg-[#12161E]/75 px-3 py-2 rounded-lg border border-[#242C3B]">
                {activeLevel.description}
              </p>
            </div>

            {/* 公路标牌黄主行动按钮 */}
            <button
              type="button"
              autoFocus
              onClick={() => onStart(selectedLevel)}
              className="btn-hardware w-full min-h-[56px] rounded-xl bg-[#F5B700] hover:bg-[#FFC724] text-[#12161E] font-black text-lg shadow-[0_4px_0_#A17400] active:shadow-none active:translate-y-[3px] flex items-center justify-center gap-2.5 px-5"
            >
              <Play className="w-5 h-5 fill-[#12161E]" />
              <span>开始早八</span>
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-md bg-[#12161E]/15">
                {activeLevel.name}
              </span>
            </button>

            {/* 紧凑操作图例 */}
            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-[#242C3B] text-xs">
              {CONTROL_ITEMS.map(({ icon: Icon, label, desc, color }) => (
                <div key={label} className="flex items-start gap-2">
                  <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${color}`} />
                  <div className="min-w-0">
                    <div className="font-bold text-[#E2E8F0] leading-tight">{label}</div>
                    <div className="text-[11px] text-[#8B95A8] leading-snug mt-0.5">{desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    );
  }
);
StartOverlay.displayName = 'StartOverlay';
