import { EscapeMetrics, SurvivalTitle } from '../sim/types';

/**
 * 7 个贴近真实消防演练结果的评定称号与生存科普评价。
 */
export const SURVIVAL_TITLES: readonly SurvivalTitle[] = [
  {
    id: 'textbook_commander',
    title: '火场冷静教科书',
    tagline: '零致命失误！测温、湿巾、低姿、灭火/避险一气呵成，堪比消防示范片！',
    badgeColor: '#22C55E',
    accentBg: '#092616',
    match: (m: EscapeMetrics) => m.survived && m.fatalMistakes === 0 && m.survivalScore >= 90,
  },
  {
    id: 'shelter_strategist',
    title: '固守待援智多星',
    tagline: '面对滚烫高温门没有盲目硬冲，用湿布封门缝并在阳台上风口精准呼救获救！',
    badgeColor: '#38BDF8',
    accentBg: '#0A2233',
    match: (m: EscapeMetrics) =>
      m.survived &&
      (m.scenarioId === 'shelter_in_place' || m.activeWinGoal === 'shelter_rescue') &&
      m.doorSealed &&
      m.called119,
  },
  {
    id: 'extinguisher_hero',
    title: '干粉灭火先锋',
    tagline: '沉着拔销对准火源根部扑灭初火，为整层宿舍打开了生路！',
    badgeColor: '#F59E0B',
    accentBg: '#2B1B08',
    match: (m: EscapeMetrics) => m.survived && m.firesExtinguished > 0 && m.fatalMistakes === 0,
  },
  {
    id: 'narrow_survivor',
    title: '惊险逃生幸存者',
    tagline: '虽然冲出了火场，但中途有高危动作——请务必看一眼下方的致命复盘！',
    badgeColor: '#FB923C',
    accentBg: '#2B150A',
    match: (m: EscapeMetrics) => m.survived,
  },
  {
    id: 'backdraft_warning',
    title: '盲目开门轰燃警示',
    tagline: '门后已剧烈燃烧！推门前永远先用手背轻触门把测温，这一秒能救命。',
    badgeColor: '#EF4444',
    accentBg: '#2C0E12',
    match: (m: EscapeMetrics) => !m.survived && m.backdraftTriggered > 0,
  },
  {
    id: 'elevator_warning',
    title: '电梯陷阱警示者',
    tagline: '火场中电梯井就是巨型烟囱且随时断电，宁可慢跑楼梯也绝不按电梯！',
    badgeColor: '#F43F5E',
    accentBg: '#2C0E18',
    match: (m: EscapeMetrics) => !m.survived && m.elevatorTrapped > 0,
  },
  {
    id: 'smoke_inhalation',
    title: '浓烟直立窒息警示',
    tagline: '火场 80% 伤亡来自有毒浓烟而非明火！按 C 弯腰低姿贴地是保命第一铁律。',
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
