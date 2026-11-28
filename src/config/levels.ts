export type LevelId = 'greenbus' | 'cyberstorm' | 'overheat';

export interface PacingBeat {
  name: string;
  type: 'teach' | 'build' | 'rest' | 'gauntlet' | 'climax';
  startRatio: number;
  endRatio: number;
  intensity: number;
}

export interface LevelConfig {
  id: LevelId;
  index: number;
  name: string;
  subtitle: string;
  description: string;
  badgeText: string;
  defaultSeed: number;
  targetDistance: number; // 抵达 200 OK 输出端口距离（米）
  baseCruiseSpeed: number;
  trafficDensity: number;
  waveMinGapMeters: number;
  waveMaxGapMeters: number;
  droneRate: number; // 飘移 Bug 无人机占比
  droneLaneChangeChance: number; // Bug 无人机预警变道概率
  firewallRate: number; // 巨型红色防火墙块权重
  gcRate: number; // GC 内存回收块权重
  glitchCatChance: number; // 死循环全息电猫出现概率
  heatZoneChance: number; // 显卡过热降频区出现概率
  ddosChance: number; // DDoS 慢速碎片方阵概率
  pickupChance: number; // 液冷算力晶体 / ROOT 密钥概率
  gripMultiplier: number;
  realm: 'emerald' | 'neonrain' | 'inferno';
  theme: {
    skyTop: string;
    skyBottom: string;
    fogColor: string;
    accentHex: string;
    gridHex: number;
    secondaryHex: number;
    roadTint: number;
  };
  beats: PacingBeat[];
}

const STANDARD_BEATS: PacingBeat[] = [
  { name: '总线冷启动', type: 'teach', startRatio: 0.0, endRatio: 0.14, intensity: 0.28 },
  { name: '光纤并行提速', type: 'build', startRatio: 0.14, endRatio: 0.42, intensity: 0.62 },
  { name: '缓存平滑区', type: 'rest', startRatio: 0.42, endRatio: 0.52, intensity: 0.34 },
  { name: '防火墙密集拦截', type: 'gauntlet', startRatio: 0.52, endRatio: 0.78, intensity: 0.84 },
  { name: '超频前充能', type: 'rest', startRatio: 0.78, endRatio: 0.84, intensity: 0.4 },
  { name: '200 OK 终极冲刺', type: 'climax', startRatio: 0.84, endRatio: 1.0, intensity: 1.0 },
];

export const LEVELS: readonly LevelConfig[] = [
  {
    id: 'greenbus',
    index: 1,
    name: '翠绿算力总线',
    subtitle: '标准吞吐 · 2200m',
    description: '深入 3D 翠绿 GPU 光纤主干网！贴脸掠过巨型红色防火墙、跃过死循环全息电猫，赶在 504 超时前冲出 200 OK 端口！',
    badgeText: 'SECTOR 01 · 极速上手',
    defaultSeed: 20260801,
    targetDistance: 2200,
    baseCruiseSpeed: 28.0,
    trafficDensity: 1.0,
    waveMinGapMeters: 32,
    waveMaxGapMeters: 46,
    droneRate: 0.32,
    droneLaneChangeChance: 0.36,
    firewallRate: 0.24,
    gcRate: 0.18,
    glitchCatChance: 0.24,
    heatZoneChance: 0.0,
    ddosChance: 0.0,
    pickupChance: 0.46,
    gripMultiplier: 1.0,
    realm: 'emerald',
    theme: {
      skyTop: '#030b12',
      skyBottom: '#08332c',
      fogColor: '#051c1d',
      accentHex: '#76b900', // 致敬 GPU 翠绿
      gridHex: 0x10b981,
      secondaryHex: 0x22d3ee,
      roadTint: 0x09131c,
    },
    beats: STANDARD_BEATS,
  },
  {
    id: 'cyberstorm',
    index: 2,
    name: '赛博电弧数据雨',
    subtitle: '高能漂移 · 2350m',
    description: '霓虹蓝紫电弧雨暴席卷芯片！Bug 无人机数量翻倍且疯狂预告切线，地面出现过热降频区，踩准节拍脉冲飞跃！',
    badgeText: 'SECTOR 02 · 电弧风暴',
    defaultSeed: 20260802,
    targetDistance: 2350,
    baseCruiseSpeed: 29.2,
    trafficDensity: 1.12,
    waveMinGapMeters: 29,
    waveMaxGapMeters: 42,
    droneRate: 0.54,
    droneLaneChangeChance: 0.56,
    firewallRate: 0.22,
    gcRate: 0.14,
    glitchCatChance: 0.16,
    heatZoneChance: 0.34,
    ddosChance: 0.0,
    pickupChance: 0.48,
    gripMultiplier: 0.84,
    realm: 'neonrain',
    theme: {
      skyTop: '#09051a',
      skyBottom: '#2d1254',
      fogColor: '#190b36',
      accentHex: '#e879f9',
      gridHex: 0x38bdf8,
      secondaryHex: 0xf472b6,
      roadTint: 0x0c0a20,
    },
    beats: STANDARD_BEATS,
  },
  {
    id: 'overheat',
    index: 3,
    name: '满载超频熔炉',
    subtitle: '极限压测 · 2500m',
    description: 'GPU 温度飙升至 98°C！漫天火星与 DDoS 慢速碎片堵满总线，GC 回收块与防火墙交错封锁，拧满液冷超频杀出重围！',
    badgeText: 'SECTOR 03 · 极限压测',
    defaultSeed: 20260803,
    targetDistance: 2500,
    baseCruiseSpeed: 30.5,
    trafficDensity: 1.18,
    waveMinGapMeters: 28,
    waveMaxGapMeters: 40,
    droneRate: 0.28,
    droneLaneChangeChance: 0.48,
    firewallRate: 0.24,
    gcRate: 0.36,
    glitchCatChance: 0.18,
    heatZoneChance: 0.0,
    ddosChance: 0.36,
    pickupChance: 0.52,
    gripMultiplier: 0.94,
    realm: 'inferno',
    theme: {
      skyTop: '#16060b',
      skyBottom: '#4a180d',
      fogColor: '#2b0f0c',
      accentHex: '#fb923c',
      gridHex: 0xf59e0b,
      secondaryHex: 0xf43f5e,
      roadTint: 0x170b0f,
    },
    beats: STANDARD_BEATS,
  },
];

export function getLevelConfig(id: LevelId): LevelConfig {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

export function getIntensityAtProgress(level: LevelConfig, progressRatio: number): PacingBeat {
  const r = Math.max(0, Math.min(1, progressRatio));
  for (const beat of level.beats) {
    if (r >= beat.startRatio && r <= beat.endRatio) return beat;
  }
  return level.beats[level.beats.length - 1];
}
