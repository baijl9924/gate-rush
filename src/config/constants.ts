import type { EntityKind, LaneId, DirectionAxis } from '../sim/types';

/** 逻辑世界尺寸（正方形，桌面端与手机竖屏等比适配） */
export const WORLD_SIZE = 800;

/** 固定模拟步频：每秒 30 步 */
export const SIM_HZ = 30;
export const FIXED_DT = 1 / SIM_HZ;

/** 单局总时长：3 分钟 = 180 秒，对应游戏时钟 07:40 -> 08:00 */
export const GAME_DURATION_SEC = 180;
export const CLOCK_START_MINUTES = 7 * 60 + 40; // 07:40
export const CLOCK_SPAN_MINUTES = 20; // 20 分钟早高峰

/** 信号灯参数 */
export const YELLOW_DURATION_SEC = 2.0;

/** 潮汐通道参数 */
export const TIDAL_DURATION_SEC = 20.0;
export const TIDAL_COOLDOWN_SEC = 30.0;
export const TIDAL_SPEED_MULTIPLIER = 1.35;

/** 校巴优先绿波参数 */
export const BUS_PRIORITY_MAX_USES = 3;
export const BUS_PRIORITY_SPEED_MULTIPLIER = 1.38;
export const BUS_ONTIME_WAIT_LIMIT_SEC = 11.0;

/** 迟到判定：学生/进校电动车等待超过该时长即视为早八迟到 */
export const STUDENT_LATE_WAIT_SEC = 22.0;

/** 死锁与保安大叔参数 */
export const DEADLOCK_THRESHOLD_SEC = 5.0;
export const DEADLOCK_TIME_PENALTY_SEC = 10.0;
export const SECURITY_UNCLE_ANIM_SEC = 3.2;
export const DUAL_GRIDLOCK_EW_QUEUE = 7;
export const DUAL_GRIDLOCK_NS_QUEUE = 9;
export const SINGLE_AXIS_OVERFLOW_EW = 16;
export const SINGLE_AXIS_OVERFLOW_NS = 24;
export const STALL_SPEED_EPSILON = 6.0;

/** 校园猫参数 */
export const CAT_ENTER_DURATION_SEC = 1.2;
export const CAT_FLEE_DURATION_SEC = 0.85;
export const CAT_HIT_RADIUS = 56; // 慷慨的触控半径，手机端一戳即中
export const CAT_BLOCK_CLEARANCE = 24;

/** 路口核心冲突区（同一时刻仅允许 EW 或 NS 一个方向占用） */
export const CONFLICT_BOX = {
  minX: 274,
  maxX: 526,
  minY: 274,
  maxY: 526,
} as const;

/** 道路绘制边界 */
export const ROAD_GEOMETRY = {
  ewRoadTop: 280,
  ewRoadBottom: 520,
  ewCenterY: 400,
  nsCorridorLeft: 294,
  nsCorridorRight: 516,
  gateY: 165,
  securityBooth: { x: 576, y: 122, w: 66, h: 56 },
  trafficPoleHitCenter: { x: 244, y: 244, radius: 42 },
} as const;

export interface LaneDefinition {
  id: LaneId;
  axis: DirectionAxis;
  /** 垂直于行驶方向的固定坐标（EW为y，NS为x） */
  fixedCoord: number;
  /** 默认行进方向：+1 为坐标递增，-1 为坐标递减 */
  defaultDir: 1 | -1;
  /** 默认出生点坐标（沿行驶轴） */
  spawnPos: number;
  /** 默认离开地图坐标（沿行驶轴） */
  despawnPos: number;
  /** 默认停车线（实体车头/前沿停在此线外侧，严格在 CONFLICT_BOX 之外） */
  stopLine: number;
  /** 拥堵红闪阈值（该车道等待人数/车数） */
  congestionWarnCount: number;
  /** 车道宽度 */
  width: number;
  label: string;
}

export const LANE_DEFS: Record<LaneId, LaneDefinition> = {
  EW_WB_DELIVERY: {
    id: 'EW_WB_DELIVERY',
    axis: 'EW',
    fixedCoord: 310,
    defaultDir: -1,
    spawnPos: 848,
    despawnPos: -60,
    stopLine: 534,
    congestionWarnCount: 4,
    width: 44,
    label: '西行外卖道',
  },
  EW_WB_CAR: {
    id: 'EW_WB_CAR',
    axis: 'EW',
    fixedCoord: 358,
    defaultDir: -1,
    spawnPos: 860,
    despawnPos: -85,
    stopLine: 534,
    congestionWarnCount: 4,
    width: 48,
    label: '西行机动车道',
  },
  EW_EB_CAR: {
    id: 'EW_EB_CAR',
    axis: 'EW',
    fixedCoord: 442,
    defaultDir: 1,
    spawnPos: -60,
    despawnPos: 885,
    stopLine: 266,
    congestionWarnCount: 4,
    width: 48,
    label: '东行机动车道',
  },
  EW_EB_DELIVERY: {
    id: 'EW_EB_DELIVERY',
    axis: 'EW',
    fixedCoord: 490,
    defaultDir: 1,
    spawnPos: -48,
    despawnPos: 860,
    stopLine: 266,
    congestionWarnCount: 4,
    width: 44,
    label: '东行外卖道',
  },
  NS_PED: {
    id: 'NS_PED',
    axis: 'NS',
    fixedCoord: 345,
    defaultDir: -1,
    spawnPos: 825,
    despawnPos: 120,
    stopLine: 538,
    congestionWarnCount: 6,
    width: 72,
    label: '学生斑马线',
  },
  NS_EBIKE: {
    id: 'NS_EBIKE',
    axis: 'NS',
    fixedCoord: 430,
    defaultDir: -1,
    spawnPos: 830,
    despawnPos: 120,
    stopLine: 538,
    congestionWarnCount: 4,
    width: 46,
    label: '电动车进校道',
  },
  NS_TIDAL: {
    id: 'NS_TIDAL',
    axis: 'NS',
    fixedCoord: 488,
    defaultDir: -1,
    spawnPos: 830,
    despawnPos: 120,
    stopLine: 538,
    congestionWarnCount: 4,
    width: 44,
    label: '潮汐电动车通道',
  },
};

export interface EntitySpec {
  kind: EntityKind;
  length: number;
  width: number;
  baseSpeed: number;
  accel: number;
  decel: number;
  minGap: number;
  isCommuter: boolean; // 是否计入早八学生/进出校人数统计
}

export const ENTITY_SPECS: Record<EntityKind, EntitySpec> = {
  car: {
    kind: 'car',
    length: 44,
    width: 24,
    baseSpeed: 120,
    accel: 150,
    decel: 270,
    minGap: 14,
    isCommuter: false,
  },
  taxi: {
    kind: 'taxi',
    length: 44,
    width: 24,
    baseSpeed: 128,
    accel: 165,
    decel: 280,
    minGap: 14,
    isCommuter: false,
  },
  bus: {
    kind: 'bus',
    length: 78,
    width: 28,
    baseSpeed: 98,
    accel: 110,
    decel: 220,
    minGap: 18,
    isCommuter: false,
  },
  delivery: {
    kind: 'delivery',
    length: 28,
    width: 16,
    baseSpeed: 148,
    accel: 210,
    decel: 320,
    minGap: 12,
    isCommuter: false,
  },
  ebike: {
    kind: 'ebike',
    length: 26,
    width: 15,
    baseSpeed: 120,
    accel: 195,
    decel: 300,
    minGap: 11,
    isCommuter: true,
  },
  student: {
    kind: 'student',
    length: 16,
    width: 16,
    baseSpeed: 82,
    accel: 185,
    decel: 310,
    minGap: 9,
    isCommuter: true,
  },
};

/** 地铁出站波次间隔与新手引导关键时刻 */
export const SUBWAY_WAVE_INTERVAL_SEC = 26;
export const TUTORIAL_MAX_DURATION_SEC = 18;

/** 车队生成时的安全边界检查距离 */
export const SPAWN_SAFE_CLEARANCE = 16;
