import { EscapeMetrics, SurvivalTitle } from '../sim/types';

/**
 * 贴近真实消防演练结果的评定称号（按顺序匹配，先命中先得）。
 */
export const SURVIVAL_TITLES: readonly SurvivalTitle[] = [
  {
    id: 'textbook_commander',
    title: '火场冷静教科书',
    tagline: '报警、试门、低姿、判断火势一气呵成，零致命失误。',
    badgeColor: '#22C55E',
    accentBg: '#092616',
    match: (m: EscapeMetrics) =>
      m.survived && m.fatalMistakes === 0 && m.called119 && m.survivalScore >= 90,
  },
  {
    id: 'shelter_strategist',
    title: '封门待援明白人',
    tagline: '路被封死时没有硬冲：关门封缝、报警，在阳台示意位置等到救援。',
    badgeColor: '#38BDF8',
    accentBg: '#0A2233',
    match: (m: EscapeMetrics) =>
      m.survived &&
      (m.scenarioId === 'shelter_in_place' || m.activeWinGoal === 'shelter_rescue') &&
      m.doorSealed &&
      m.called119,
  },
  {
    id: 'big_fire_runner',
    title: '大火快逃清醒派',
    tagline: '火势已经失控，没有恋战，果断改道撤离。',
    badgeColor: '#A78BFA',
    accentBg: '#1E1533',
    match: (m: EscapeMetrics) =>
      m.survived && m.fireOutOfControl && !m.futileFirefight && m.fatalMistakes === 0,
  },
  {
    id: 'extinguisher_hero',
    title: '小火快灭先锋',
    tagline: '趁火还小先断电、再用干粉对准根部扑灭，为整层打开了生路。',
    badgeColor: '#F59E0B',
    accentBg: '#2B1B08',
    match: (m: EscapeMetrics) => m.survived && m.firesExtinguished > 0 && m.fatalMistakes === 0,
  },
  {
    id: 'narrow_survivor',
    title: '惊险逃生幸存者',
    tagline: '虽然脱险了，但中途有高危动作——请看下方复盘。',
    badgeColor: '#FB923C',
    accentBg: '#2B150A',
    match: (m: EscapeMetrics) => m.survived,
  },
  {
    id: 'backdraft_warning',
    title: '盲目开门警示',
    tagline: '门后已在剧烈燃烧！开门前永远先用手背碰一下门把手，这一秒能救命。',
    badgeColor: '#EF4444',
    accentBg: '#2C0E12',
    match: (m: EscapeMetrics) => !m.survived && m.backdraftTriggered > 0,
  },
  {
    id: 'elevator_warning',
    title: '电梯陷阱警示者',
    tagline: '火灾时电梯随时可能断电，电梯井还会灌入浓烟，必须走疏散楼梯。',
    badgeColor: '#F43F5E',
    accentBg: '#2C0E18',
    match: (m: EscapeMetrics) => !m.survived && m.elevatorTrapped > 0,
  },
  {
    id: 'smoke_inhalation',
    title: '浓烟窒息警示',
    tagline: '火灾中多数伤亡由有毒烟气造成，而不是明火。弯腰低姿是保命第一步。',
    badgeColor: '#94A3B8',
    accentBg: '#171E2E',
    match: () => true,
  },
];

export function evaluateSurvivalTitle(metrics: EscapeMetrics): SurvivalTitle {
  for (const t of SURVIVAL_TITLES) {
    if (t.match(metrics)) return t;
  }
  return SURVIVAL_TITLES[SURVIVAL_TITLES.length - 1];
}
