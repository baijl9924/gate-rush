import type { LevelId } from '../sim/types';

export interface LevelConfig {
  id: LevelId;
  index: number;
  name: string;
  subtitle: string;
  badge: string;
  description: string;
  difficultyLabel: string;
  /** 各类交通流基础每秒生成速率（随 7:40->8:00 压力曲线放大） */
  spawnRates: {
    car: number;
    taxi: number;
    delivery: number;
    student: number;
    ebike: number;
  };
  /** 速度倍率 */
  vehicleSpeedMultiplier: number;
  pedestrianSpeedMultiplier: number;
  /** 行人及电动车方向是否反转（第3关：从校内拖拉杆箱涌出到公交站/地铁口） */
  reversePedestrianFlow: boolean;
  /** 校巴计划到达时间点（秒，确保每局稳定出现且新手引导第1辆可预期） */
  busScheduleSec: number[];
  /** 校园猫计划触发时间点（秒） */
  catScheduleSec: number[];
  /** 地铁/离校波次每次额外涌出人数 */
  waveStudentBurst: number;
  waveEbikeBurst: number;
  /** 视觉主题参数 */
  theme: 'sunny' | 'rainy' | 'holiday';
  /** 指标文案微调 */
  commuterOnTimeLabel: string;
  commuterLateLabel: string;
  /** 固定默认种子（确保同一关卡首次体验节奏极佳） */
  defaultSeed: number;
}

export const LEVEL_CONFIGS: Record<LevelId, LevelConfig> = {
  regular: {
    id: 'regular',
    index: 1,
    name: '常规早八',
    subtitle: '7:40 - 8:00 · 暖阳早高峰',
    badge: '第 1 关',
    description:
      '经典的早八南门现场：地铁出站一波接一波，电动车大军与校巴抢道，还有橘猫随时来晒太阳。',
    difficultyLabel: '标准强度',
    spawnRates: {
      car: 0.28,
      taxi: 0.06,
      delivery: 0.24,
      student: 0.62,
      ebike: 0.34,
    },
    vehicleSpeedMultiplier: 1.0,
    pedestrianSpeedMultiplier: 1.0,
    reversePedestrianFlow: false,
    busScheduleSec: [12, 46, 84, 122, 154],
    catScheduleSec: [36, 94, 142],
    waveStudentBurst: 5,
    waveEbikeBurst: 3,
    theme: 'sunny',
    commuterOnTimeLabel: '准时进校人数',
    commuterLateLabel: '早八迟到人数',
    defaultSeed: 20260801,
  },
  rainy: {
    id: 'rainy',
    index: 2,
    name: '下雨天外卖暴增',
    subtitle: '外卖车 ×2 · 全车降速 20%',
    badge: '第 2 关',
    description:
      '早八突降大雨！没人愿意出门吃早饭，外卖电动车直接翻倍，路面湿滑全车变慢，学生撑伞缓慢过街。',
    difficultyLabel: '进阶挑战',
    spawnRates: {
      car: 0.3,
      taxi: 0.1,
      delivery: 0.48, // 外卖车生成率 ×2
      student: 0.56,
      ebike: 0.28,
    },
    vehicleSpeedMultiplier: 0.8, // 所有车辆速度 -20%
    pedestrianSpeedMultiplier: 0.9,
    reversePedestrianFlow: false,
    busScheduleSec: [18, 52, 90, 128, 158],
    catScheduleSec: [42, 102, 146],
    waveStudentBurst: 5,
    waveEbikeBurst: 2,
    theme: 'rainy',
    commuterOnTimeLabel: '准时进校人数',
    commuterLateLabel: '淋雨迟到人数',
    defaultSeed: 20260802,
  },
  holiday: {
    id: 'holiday',
    index: 3,
    name: '放假前拉杆箱迁徙',
    subtitle: '人流反转 · 拖箱降速 40% · 出租车暴增',
    badge: '第 3 关',
    description:
      '小长假前最后一节课刚下课！同学们拖着巨型拉杆箱从校内反向涌向地铁和公交站，路边塞满来接单的出租车。',
    difficultyLabel: '巅峰大考',
    spawnRates: {
      car: 0.16,
      taxi: 0.34, // 出租车大幅增多
      delivery: 0.18,
      student: 0.58,
      ebike: 0.24,
    },
    vehicleSpeedMultiplier: 0.95,
    pedestrianSpeedMultiplier: 0.6, // 行人速度 -40%（拖拉杆箱）
    reversePedestrianFlow: true, // 人流方向反转（校内 -> 公交/地铁）
    busScheduleSec: [20, 56, 94, 132, 160],
    catScheduleSec: [45, 106, 148],
    waveStudentBurst: 5,
    waveEbikeBurst: 2,
    theme: 'holiday',
    commuterOnTimeLabel: '准时赶车人数',
    commuterLateLabel: '误车遗憾人数',
    defaultSeed: 20260803,
  },
};

export const LEVEL_LIST: LevelConfig[] = [
  LEVEL_CONFIGS.regular,
  LEVEL_CONFIGS.rainy,
  LEVEL_CONFIGS.holiday,
];
