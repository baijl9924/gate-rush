import { ScenarioId } from '../config/scenarios';

export interface PlayerState {
  x: number;
  z: number;
  yaw: number; // 0 = 面向北 (-Z), +PI/2 = 面向西 (-X), -PI/2 = 面向东 (+X)
  pitch: number; // 仰俯角（弧度）
  eyeY: number; // 当前真实摄像机眼高（在 0.78m 低姿 与 1.62m 直立间平滑过渡）
  crouching: boolean;
  movingSpeed: number;
  oxygen: number; // 0..100
  health: number; // 0..100
  inSmoke: boolean; // 当前眼高是否浸没于浓烟层内
  smokeExposure: number; // 0..1 视觉烟雾窒息遮挡强度
  hasWetTowel: boolean;
  hasExtinguisher: boolean;
  extinguisherAmmo: number; // 0..100
  spraying: boolean;
  handActionTimer: number; // 抬手测门温/挥手动画倒计时
  handActionType: 'none' | 'test_cool' | 'test_hot' | 'seal' | 'wave';
}

export interface DoorState {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  axis: 'x' | 'z';
  isHot: boolean;
  hotTempC: number;
  role: 'dorm' | 'east_exit' | 'west_exit' | 'elevator';
  tested: boolean;
  openProgress: number; // 0=闭合, 1=敞开
  isOpen: boolean;
  sealedWithWetTowel: boolean; // 场景 3：用湿布封堵门缝阻止浓烟渗入！
}

export interface FireState {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  intensity: number; // 0..1 (降到 0 即彻底扑灭)
  extinguishable: boolean;
}

export interface InteractableState {
  id: string;
  kind: 'sink_towel' | 'alarm_box' | 'extinguisher' | 'balcony_window';
  label: string;
  x: number;
  z: number;
  y: number;
  used: boolean;
}

export interface FocusedTarget {
  id: string;
  type: 'door' | 'interactable';
  label: string;
  primaryHint: string; // 例如 "按 F 打开" 或 "按 F 浸湿毛巾"
  secondaryHint?: string; // 例如 "按 T 用手背先试门温（强烈建议！）"
  isHotKnown?: boolean;
  distance: number;
}

export interface DecisionRecord {
  id: string;
  timeSec: number;
  good: boolean;
  fatal?: boolean;
  title: string;
  detail: string;
}

export interface EscapeInput {
  forward: number; // -1..+1
  strafe: number; // -1 (左)..+1 (右)
  turnYaw: number; // 本帧鼠标/键盘水平视角增量（弧度）
  turnPitch: number; // 本帧俯仰视角增量（弧度）
  crouchTogglePressed: boolean;
  interactPressed: boolean; // F 键 / 主交互按钮
  testDoorPressed: boolean; // T 键 / 用手背测门温
  sprayHeld: boolean; // Space / 喷射灭火器
}

export type SimEventType =
  | 'wet_towel'
  | 'door_test_cool'
  | 'door_test_hot'
  | 'door_open'
  | 'door_seal'
  | 'backdraft'
  | 'elevator_trap'
  | 'alarm_pull'
  | 'pickup_extinguisher'
  | 'fire_extinguished'
  | 'window_call_119'
  | 'cough'
  | 'burn'
  | 'escape_win'
  | 'rescue_win'
  | 'fail_asphyxia'
  | 'fail_burn'
  | 'fail_timeout';

export interface SimEvent {
  type: SimEventType;
  x: number;
  y: number;
  z: number;
  label: string;
}

export interface EscapeMetrics {
  scenarioId: ScenarioId;
  seed: number;
  survived: boolean;
  failReason: string | null;
  elapsedSec: number;
  remainingSec: number;
  survivalScore: number; // 0..100
  finalOxygen: number;
  finalHealth: number;
  crouchRatioPct: number; // 烟雾中低姿弯腰时间占比
  usedWetTowel: boolean;
  doorsTestedCount: number;
  hotDoorsAvoided: number;
  backdraftTriggered: number;
  elevatorTrapped: number;
  alarmPulled: boolean;
  firesExtinguished: number;
  doorSealed: boolean;
  called119: boolean;
  goodDecisions: number;
  fatalMistakes: number;
}

export interface SurvivalTitle {
  id: string;
  title: string;
  tagline: string;
  badgeColor: string;
  accentBg: string;
  match: (m: EscapeMetrics) => boolean;
}

export interface FullEscapeReport {
  metrics: EscapeMetrics;
  titleRule: SurvivalTitle;
  decisions: DecisionRecord[];
  coachingSummary: string;
  shareText: string;
}

export interface SimState {
  scenarioId: ScenarioId;
  seed: number;
  rngState: number;
  tick: number;
  elapsedSec: number;
  remainingSec: number;
  smokeCeilingY: number; // 实时分层烟雾下沿高度（米）
  alarmActive: boolean;
  balconyWindowOpen: boolean;
  called119: boolean;
  rescueTimerSec: number; // 场景 3 呼救后等待消防云梯抵达倒计时
  finished: boolean;
  survived: boolean;
  failReason: string | null;
  player: PlayerState;
  doors: DoorState[];
  fires: FireState[];
  interactables: InteractableState[];
  focused: FocusedTarget | null;
  decisions: DecisionRecord[];
  // 统计
  smokeTicksTotal: number;
  smokeTicksCrouched: number;
  doorsTestedCount: number;
  hotDoorsAvoided: number;
  backdraftTriggered: number;
  elevatorTrapped: number;
  firesExtinguished: number;
  coughCooldown: number;
  toast: {
    id: number;
    text: string;
    subtext?: string;
    tone: 'emerald' | 'amber' | 'rose' | 'cyan';
    ttl: number;
  } | null;
  toastSeq: number;
  events: SimEvent[];
}
