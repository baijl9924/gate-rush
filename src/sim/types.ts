export type DirectionAxis = 'EW' | 'NS';

export type LaneId =
  | 'EW_WB_DELIVERY'
  | 'EW_WB_CAR'
  | 'EW_EB_CAR'
  | 'EW_EB_DELIVERY'
  | 'NS_PED'
  | 'NS_EBIKE'
  | 'NS_TIDAL';

export type EntityKind = 'car' | 'taxi' | 'bus' | 'delivery' | 'ebike' | 'student';

export type LevelId = 'regular' | 'rainy' | 'holiday';

export type SignalPhase =
  | 'EW_GREEN'
  | 'EW_YELLOW'
  | 'NS_GREEN'
  | 'NS_YELLOW'
  | 'ALL_RED';

export type RequestedSignal = 'EW_GREEN' | 'NS_GREEN' | 'ALL_RED';

export interface SimEntity {
  id: string;
  kind: EntityKind;
  lane: LaneId;
  axis: DirectionAxis;
  dir: 1 | -1;
  /** 沿车道方向中心坐标（EW为x，NS为y） */
  pos: number;
  /** 垂直方向轻微偏移（仅行人视觉丰富度） */
  lateralOffset: number;
  speed: number;
  maxSpeed: number;
  length: number;
  width: number;
  minGap: number;
  waitTime: number;
  inConflict: boolean;
  hasPassedStopLine: boolean;
  priorityGranted: boolean;
  colorVariant: number;
  hasSuitcase: boolean;
  hasUmbrella: boolean;
  lateMarked: boolean;
}

export interface SignalState {
  phase: SignalPhase;
  targetPhase: RequestedSignal;
  yellowRemaining: number;
  /** 校巴优先绿波正在护航的校巴 ID */
  busOverrideBusId: string | null;
}

export interface ConflictZoneState {
  owner: 'NONE' | DirectionAxis;
  occupantIds: string[];
}

export interface TidalLaneState {
  activeRemaining: number;
  cooldownRemaining: number;
  timesActivated: number;
}

export interface CatState {
  id: string;
  lane: LaneId;
  axis: DirectionAxis;
  /** 猫咪坐定阻挡的车道坐标（EW为x，NS为y） */
  blockCoord: number;
  /** 猫咪当前屏幕坐标 */
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  phase: 'entering' | 'sitting' | 'fleeing';
  phaseTimer: number;
}

export interface FloatingToast {
  id: string;
  text: string;
  x: number;
  y: number;
  color: string;
  ttl: number;
  maxTtl: number;
}

export type SimEventType =
  | 'SIGNAL_SWITCH'
  | 'TIDAL_OPEN'
  | 'BUS_APPROACH'
  | 'BUS_PRIORITY'
  | 'BUS_PASSED_ONTIME'
  | 'CAT_APPEAR'
  | 'CAT_SHOOED'
  | 'SUBWAY_WAVE'
  | 'DEADLOCK_CLEARED'
  | 'GAME_FINISHED';

export interface SimEvent {
  type: SimEventType;
  label?: string;
}

export interface SimMetrics {
  onTimeCommuters: number;
  lateCommuters: number;
  totalWaitSec: number;
  completedCount: number;
  maxQueueLength: number;
  deadlockCount: number;
  busesPassed: number;
  busesOnTime: number;
  busPriorityUsed: number;
  catsShooed: number;
  vehiclesPassed: number;
}

export interface ReportMetrics extends SimMetrics {
  avgWaitSec: number;
  busOnTimeRate: number;
  levelId: LevelId;
  seed: number;
}

export type TutorialStep = 'switch_signal' | 'open_tidal' | 'bus_priority' | 'done';

export interface SimState {
  levelId: LevelId;
  seed: number;
  rngState: number;
  tick: number;
  elapsedSec: number;
  finished: boolean;
  nextEntitySeq: number;
  nextToastSeq: number;
  signal: SignalState;
  conflictZone: ConflictZoneState;
  tidal: TidalLaneState;
  busPriorityUsesLeft: number;
  entities: SimEntity[];
  cat: CatState | null;
  /** 已经触发过计划校巴/校园猫的索引 */
  spawnedBusIndices: number[];
  spawnedCatIndices: number[];
  nextWaveSec: number;
  /** 各类连续生成累加器（避免概率抖动并保证确定性） */
  spawnAccum: {
    car: number;
    taxi: number;
    delivery: number;
    student: number;
    ebike: number;
  };
  deadlockTimer: number;
  securityUncleTimer: number;
  laneQueueCounts: Record<LaneId, number>;
  metrics: SimMetrics;
  toasts: FloatingToast[];
  /** 当前这一帧新产生的领域事件（供音频和 UI 播报消费） */
  events: SimEvent[];
  tutorialStep: TutorialStep;
  tutorialEnabled: boolean;
  announcement: {
    text: string;
    tone: 'info' | 'warn' | 'success' | 'danger';
    ttl: number;
  } | null;
}

export type SimInput =
  | { type: 'SET_SIGNAL'; target: RequestedSignal }
  | { type: 'TOGGLE_SIGNAL' }
  | { type: 'ACTIVATE_TIDAL' }
  | { type: 'TRIGGER_BUS_PRIORITY'; entityId?: string }
  | { type: 'SHOO_CAT' }
  | { type: 'SKIP_TUTORIAL' };
