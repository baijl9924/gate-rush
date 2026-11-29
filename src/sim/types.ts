import { ScenarioId } from '../config/scenarios';

export interface PlayerState {
  x: number;
  z: number;
  yaw: number; // 0 = 面向北 (-Z), +PI/2 = 面向西 (-X), -PI/2 = 面向东 (+X)
  pitch: number; // 仰俯角（弧度）
  floorY: number; // 当前所处地面/楼梯阶梯海拔高度（4F=0 -> 1F=-2.55m）
  eyeY: number; // 当前相对地面眼高（在 0.78m 低姿 与 1.62m 直立间平滑过渡）
  crouching: boolean;
  sprinting: boolean;
  movingSpeed: number;
  oxygen: number; // 0..100
  health: number; // 0..100
  inSmoke: boolean; // 当前眼高是否浸没于浓烟层内
  smokeExposure: number; // 0..1 视觉烟雾窒息遮挡强度
  heatExposure: number; // 0..1 靠近明火时的热浪灼热感
  hasWetTowel: boolean;
  hasExtinguisher: boolean;
  extinguisherAmmo: number; // 0..100
  spraying: boolean;
  flashlightOn: boolean; // 手机手电筒（跳闸断电自动开启，可按 L 随时开关）
  handActionTimer: number; // 抬手测门温/挥手动画倒计时
  handActionType: 'none' | 'test_cool' | 'test_hot' | 'seal' | 'wave';
}

export interface CompanionState {
  active: boolean; // 叫醒后真正起身弯腰跟随玩家一起逃生！
  x: number;
  z: number;
  yaw: number;
  crouching: boolean;
  callout: string | null;
  calloutTtl: number;
}

export interface FallingHazardState {
  id: string;
  x: number;
  z: number;
  radius: number;
  phase: 'idle' | 'warning' | 'impacted';
  timerSec: number; // 预警倒计时 (1.8s -> 0) 或 落火余温持续时间
}

export interface TelemetryPoint {
  t: number;
  x: number;
  z: number;
  crouching: boolean;
  inSmoke: boolean;
  o2: number;
  hp: number;
  smokeY: number;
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
  role: 'dorm' | 'east_exit' | 'west_exit' | 'elevator' | 'hot_room';
  blockedByClutter?: boolean;
  tested: boolean;
  openProgress: number; // 0=闭合, 1=敞开
  isOpen: boolean;
  sealedWithWetTowel: boolean;
}

export interface FireState {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  intensity: number; // 0..1
  extinguishable: boolean;
  electrical?: boolean; // 是否为带电起火源（未拉电闸前复燃更快且严禁泼水！）
}

export interface InteractableState {
  id: string;
  kind:
    | 'sink_towel'
    | 'alarm_box'
    | 'extinguisher'
    | 'balcony_window'
    | 'roommate'
    | 'breaker_box'
    | 'water_bucket'
    | 'neighbor_403';
  label: string;
  x: number;
  z: number;
  y: number;
  used: boolean;
  /** 消防器材箱玻璃门是否已拉开解锁（干粉灭火器需先开箱门再取出拔销！） */
  cabinetOpened?: boolean;
}

export interface FocusedTarget {
  id: string;
  type: 'door' | 'interactable';
  label: string;
  primaryHint: string;
  secondaryHint?: string;
  isHotKnown?: boolean;
  isBlocked?: boolean;
  distance: number;
}

export interface AimedFireInfo {
  id: string;
  label: string;
  intensity: number; // 0..1
  distance: number;
  inRange: boolean;
  sprayingHit: boolean;
  electricalLive: boolean;
}

export interface ObjectiveStep {
  id: string;
  label: string;
  done: boolean;
  critical?: boolean;
}

export interface DecisionRecord {
  id: string;
  timeSec: number;
  good: boolean;
  fatal?: boolean;
  title: string;
  detail: string;
  x?: number;
  z?: number;
}

export interface EscapeInput {
  forward: number;
  strafe: number;
  turnYaw: number;
  turnPitch: number;
  sprintHeld?: boolean;
  crouchTogglePressed: boolean;
  interactPressed: boolean;
  testDoorPressed: boolean;
  flashlightTogglePressed?: boolean;
  sprayHeld: boolean;
}

export type SimEventType =
  | 'wet_towel'
  | 'wake_roommate'
  | 'wake_roommate_ready'
  | 'wake_roommate_hot'
  | 'roommate_corridor_notowel'
  | 'roommate_crouch_cue'
  | 'roommate_breaker_cue'
  | 'roommate_stairwell_cue'
  | 'roommate_low_o2_warn'
  | 'roommate_low_o2_critical'
  | 'neighbor_plea'
  | 'neighbor_warned'
  | 'stairwell_enter'
  | 'breaker_cut'
  | 'water_shock'
  | 'ceiling_warn'
  | 'ceiling_fall'
  | 'door_test_cool'
  | 'door_test_hot'
  | 'door_open'
  | 'door_close'
  | 'door_blocked'
  | 'door_seal'
  | 'backdraft'
  | 'elevator_trap'
  | 'alarm_pull'
  | 'cabinet_open'
  | 'pickup_extinguisher'
  | 'fire_extinguished'
  | 'power_outage'
  | 'flashlight_toggle'
  | 'balcony_open'
  | 'window_call_119'
  | 'wave_rescue'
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
  activeWinGoal: 'reach_exit' | 'shelter_rescue';
  mysteryVariant: string | null;
  survived: boolean;
  failReason: string | null;
  elapsedSec: number;
  remainingSec: number;
  survivalScore: number; // 0..100
  finalOxygen: number;
  finalHealth: number;
  crouchRatioPct: number;
  usedWetTowel: boolean;
  roommateWoken: boolean;
  neighborWarned: boolean;
  breakerCut: boolean;
  waterShocked: number;
  closedDoorBehind: boolean;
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
  telemetry: TelemetryPoint[];
  coachingSummary: string;
  missedPoints: string[];
  shareText: string;
}

export interface SimState {
  scenarioId: ScenarioId;
  seed: number;
  rngState: number;
  activeWinGoal: 'reach_exit' | 'shelter_rescue';
  mysteryVariant: 'east_fire' | 'hot_east_detour' | 'dorm_shelter' | null;
  tick: number;
  elapsedSec: number;
  remainingSec: number;
  smokeCeilingY: number;
  powerOut: boolean;
  powerOutageAtSec: number;
  breakerCut: boolean; // 是否已手动拉断走廊配电箱总闸
  alarmActive: boolean;
  roommateWoken: boolean;
  neighborWarned: boolean;
  neighborPleaPlayed: boolean;
  roommateCorridorChecked: boolean;
  roommateCrouchVoiced: boolean;
  roommateBreakerVoiced: boolean;
  roommateStairwellVoiced: boolean;
  roommateLowO2Warned: boolean;
  roommateCriticalO2Warned: boolean;
  enteredStairwell: boolean;
  waterShocked: number;
  closedDoorBehind: boolean;
  balconyWindowOpen: boolean;
  called119: boolean;
  rescueTimerSec: number;
  waveCooldownSec: number;
  waveCount: number;
  finished: boolean;
  survived: boolean;
  failReason: string | null;
  player: PlayerState;
  companion: CompanionState;
  fallingHazard: FallingHazardState | null;
  doors: DoorState[];
  fires: FireState[];
  interactables: InteractableState[];
  focused: FocusedTarget | null;
  aimedFire: AimedFireInfo | null;
  decisions: DecisionRecord[];
  telemetry: TelemetryPoint[];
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
