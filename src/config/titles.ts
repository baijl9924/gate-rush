import type { ReportMetrics } from '../sim/types';

export interface TitleRule {
  id: string;
  title: string;
  stamp: string;
  accentColor: string;
  bgTint: string;
  summary: string;
  diagnosis: (m: ReportMetrics) => string;
  /** 返回 true 表示命中该称号（按数组先后优先级判定） */
  match: (m: ReportMetrics) => boolean;
}

/**
 * 搞笑称号规则表（按优先级从高到低匹配，所有阈值集中在此便于调整）
 */
export const TITLE_RULES: TitleRule[] = [
  {
    id: 'early_bodhisattva',
    title: '早八活菩萨',
    stamp: 'S+ 传说',
    accentColor: '#D97706',
    bgTint: '#FEF3C7',
    summary: '全校早八人联名给你送锦旗，教务处都想请你管排课！',
    diagnosis: (m) =>
      `护送 ${m.onTimeCommuters} 位同学丝滑进出南门，校巴准点率高达 ${m.busOnTimeRate}%，0 次死锁，功德圆满！`,
    match: (m) =>
      m.deadlockCount === 0 &&
      m.lateCommuters <= 6 &&
      m.busOnTimeRate >= 90 &&
      m.onTimeCommuters >= 70,
  },
  {
    id: 'south_gate_anchor',
    title: '南门定海神针',
    stamp: 'S 卓越',
    accentColor: '#059669',
    bgTint: '#D1FAE5',
    summary: '任凭地铁出站潮多凶猛，南门路口照样丝滑如德芙。',
    diagnosis: (m) =>
      `平均等待仅 ${m.avgWaitSec.toFixed(1)} 秒且全程零死锁，稳稳接住了整场早高峰流量！`,
    match: (m) =>
      m.deadlockCount === 0 && m.lateCommuters <= 15 && m.avgWaitSec <= 9.5 && m.onTimeCommuters >= 45,
  },
  {
    id: 'bus_vip_escort',
    title: '校巴御用开道官',
    stamp: 'A+ 专列',
    accentColor: '#2563EB',
    bgTint: '#DBEAFE',
    summary: '校巴司机每次过南门都对你按双闪致敬，准点率拉满！',
    diagnosis: (m) =>
      `校巴准点率 ${m.busOnTimeRate}%（共调度 ${m.busesPassed} 班），绿波给得恰到好处，司机感动哭了。`,
    match: (m) =>
      m.busesPassed >= 3 &&
      m.busOnTimeRate >= 95 &&
      m.busPriorityUsed >= 1 &&
      m.deadlockCount <= 1 &&
      m.onTimeCommuters >= 40,
  },
  {
    id: 'cat_whisperer',
    title: '南门兼职铲屎交警',
    stamp: 'A 萌系',
    accentColor: '#EA580C',
    bgTint: '#FFEDD5',
    summary: '指挥交通是副业，哄走晒太阳的校猫才是主业。',
    diagnosis: (m) =>
      `单局成功请走 ${m.catsShooed} 只躺平大橘，既没堵死路口，又保住了校园猫的尊严！`,
    match: (m) => m.catsShooed >= 3 && m.deadlockCount <= 1 && m.lateCommuters <= 24,
  },
  {
    id: 'photo_finish_king',
    title: '早八极限卡点王',
    stamp: 'A- 惊险',
    accentColor: '#7C3AED',
    bgTint: '#EDE9FE',
    summary: '每一秒都在 7:59:59 的边缘疯狂试探，心跳比早八铃声还响。',
    diagnosis: (m) =>
      `${m.onTimeCommuters} 人压哨冲线，${m.lateCommuters} 人遗憾吃面，南门长跑队感谢你的体能特训！`,
    match: (m) => m.onTimeCommuters >= 55 && m.deadlockCount <= 1 && m.lateCommuters <= 32,
  },
  {
    id: 'traffic_jam_god',
    title: '南门堵神',
    stamp: 'C 史诗拥堵',
    accentColor: '#DC2626',
    bgTint: '#FEE2E2',
    summary: '恭喜解锁“南门大型露天停车场”成就，导航地图已深红发紫。',
    diagnosis: (m) =>
      `最长排队飙到 ${m.maxQueueLength} 辆/人，触发 ${m.deadlockCount} 次大堵车，全校微信群都在问“南门怎么了”！`,
    match: (m) => m.deadlockCount >= 3 || m.maxQueueLength >= 15 || m.avgWaitSec >= 16.5,
  },
  {
    id: 'security_uncle_bff',
    title: '保安大叔最佳拍档',
    stamp: 'B 合作愉快',
    accentColor: '#B45309',
    bgTint: '#FEF3C7',
    summary: '哨子吹冒烟了，保安大叔今天微信步数直接冲上全校第一。',
    diagnosis: (m) =>
      `保安大叔被迫出动 ${m.deadlockCount} 次救急，建议赛后请大叔喝两杯冰美式。`,
    match: (m) => m.deadlockCount >= 2,
  },
  {
    id: 'rookie_commander',
    title: '南门见习指挥员',
    stamp: 'B+ 稳健',
    accentColor: '#0D9488',
    bgTint: '#CCFBF1',
    summary: '虽有小插曲，但整体没让南门彻底瘫痪，再练一把冲击活菩萨！',
    diagnosis: (m) =>
      `护送 ${m.onTimeCommuters} 位同学顺利通过，平均等待 ${m.avgWaitSec.toFixed(1)} 秒，手感正在觉醒中！`,
    match: () => true,
  },
];

export function evaluateTitle(metrics: ReportMetrics): TitleRule {
  for (const rule of TITLE_RULES) {
    if (rule.match(metrics)) {
      return rule;
    }
  }
  return TITLE_RULES[TITLE_RULES.length - 1];
}
