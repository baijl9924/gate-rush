import { InferenceConfig } from '../config/inferenceLab';
import { LevelId } from '../config/levels';

export type EntityKind =
  | 'firewall'   // 巨型红色防火墙块（不可跳，高大压迫感）
  | 'memleak'    // 内存泄漏数据块
  | 'gcblock'    // GC 垃圾回收压路块
  | 'bugdrone'   // 飘移 Bug 无人机（提前 0.85s 预警切线）
  | 'glitchcat'  // 躺平死循环全息电猫（可起跳飞跃！）
  | 'laserbar'   // 语法报错低空激光栏（可跳/超频撞碎！）
  | 'lagstrip'   // 延迟抖动脉冲带（可跳）
  | 'heatzone'   // 显卡过热降频区（可跳）
  | 'ddos'       // DDoS 慢速碎片方阵（可跳）
  | 'crystal'    // 液冷算力晶体（补给：+38% 超频能量）
  | 'rootkey';   // ROOT 权限密钥（补给：4.8s 绿波护盾）

export type EntityCategory = 'traffic' | 'hazard' | 'pickup';

export interface RoadEntity {
  id: number;
  kind: EntityKind;
  category: EntityCategory;
  lane: number;
  targetLane: number;
  laneChangeTelegraph: number;
  laneChangeProgress: number;
  x: number;
  z: number;
  speed: number;
  width: number;
  length: number;
  height: number;
  jumpable: boolean;
  colorIndex: number;
  nearMissed: boolean;
  vaulted: boolean;
  consumed: boolean;
  smashed: boolean;
  smashVx: number;
  smashVy: number;
}

export type SignalColor = 'green' | 'yellow' | 'red'; // 200 OK | 429 WARN | 503 BLOCK

export interface IntersectionGate {
  id: number;
  z: number;
  cycleOffset: number;
  currentSignal: SignalColor;
  passed: boolean;
  openLaneOnRed: number; // 503 拦截时开放的青色代理后门通道
}

export interface PlayerInput {
  steer: number;
  jumpPressed: boolean;
  boostHeld: boolean;
  brakeHeld: boolean;
}

export interface PlayerState {
  x: number;
  vx: number;
  y: number;
  vy: number;
  z: number;
  speed: number;
  leanAngle: number;
  pitchAngle: number;
  nitro: number;
  boosting: boolean;
  shieldTimer: number;
  invulnTimer: number;
  stumbleTimer: number;
  slipTimer: number;
  jumpBufferTimer: number;
  coyoteTimer: number;
  combo: number;
  maxCombo: number;
  comboTimer: number;
  feverActive: boolean;
}

export type SimEventType =
  | 'near_miss'
  | 'crash'
  | 'shield_smash'
  | 'barrier_smash'
  | 'jump'
  | 'land'
  | 'glitch_vault'
  | 'obstacle_vault'
  | 'lag_hit'
  | 'heat_hit'
  | 'pickup_crystal'
  | 'pickup_root'
  | 'boost_start'
  | 'fever_start'
  | 'rate_dash'
  | 'ok_pass'
  | 'block_penalty'
  | 'finish_win'
  | 'finish_timeout';

export interface SimEvent {
  type: SimEventType;
  label: string;
  points: number;
  x: number;
  y: number;
  z: number;
  combo?: number;
  entityKind?: EntityKind;
}

export interface MatchMetrics {
  levelId: LevelId;
  seed: number;
  inference: InferenceConfig;
  estimatedVramGb: number;
  finishedOnTime: boolean;
  distanceMeters: number;
  targetDistance: number;
  elapsedSec: number;
  remainingSec: number;
  statusCodeText: string; // 例如 "HTTP 200 OK (68.4s)" 或 "HTTP 504 TIMEOUT"
  score: number;
  topTokPerSec: number;
  avgTokPerSec: number;
  nearMisses: number;
  maxCombo: number;
  glitchCatsVaulted: number;
  obstaclesVaulted: number;
  crystalsCollected: number;
  rootKeysCollected: number;
  speculativeBoosts: number;
  rateDashes: number;
  crashes: number;
  blockPenalties: number;
}

export interface TitleRule {
  id: string;
  title: string;
  tagline: string;
  badgeColor: string;
  accentBg: string;
  match: (m: MatchMetrics) => boolean;
}

export interface FullReport {
  metrics: MatchMetrics;
  titleRule: TitleRule;
  diagnosis: string;
  shareText: string;
}

export interface SimState {
  levelId: LevelId;
  seed: number;
  inference: InferenceConfig;
  rngState: number;
  tick: number;
  elapsedSec: number;
  remainingSec: number;
  targetDistance: number;
  progressRatio: number;
  beatName: string;
  beatIntensity: number;
  finished: boolean;
  finishedOnTime: boolean;
  player: PlayerState;
  entities: RoadEntity[];
  gates: IntersectionGate[];
  nextEntityId: number;
  nextWaveZ: number;
  score: number;
  topSpeedMps: number;
  nearMisses: number;
  glitchCatsVaulted: number;
  obstaclesVaulted: number;
  crystalsCollected: number;
  rootKeysCollected: number;
  speculativeBoosts: number;
  rateDashes: number;
  crashes: number;
  blockPenalties: number;
  lastCallout: {
    id: number;
    text: string;
    subtext?: string;
    tone: 'gold' | 'cyan' | 'emerald' | 'rose';
    ttl: number;
  } | null;
  calloutSeq: number;
  events: SimEvent[];
}
