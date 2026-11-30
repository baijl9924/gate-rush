import { ScenarioId } from '../config/scenarios';

/**
 * 随机演练火情变体：
 * - east_fire：东走廊电瓶小火 + 西梯被杂物堵（小火可断电扑灭，或封门待援）
 * - hot_east_detour：东梯门发烫 → 改走西梯（西走廊小火可扑灭）
 * - dorm_shelter：402 门外已全面燃烧 → 封门待援
 * - big_fire_west_clear：东走廊大火已近失控、西梯畅通 → 不要恋战，直接改道西梯
 */
export type MysteryVariant = 'east_fire' | 'hot_east_detour' | 'dorm_shelter' | 'big_fire_west_clear';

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
  /** 连续站立吸烟秒数（用于「刚进烟」缓冲：掉氧从 40% 逐步升到峰值） */
  standSmokeSec: number;
}

export type CompanionTask =
  | 'follow'
  | 'wet_towel'
  | 'cut_breaker'
  | 'pull_alarm'
  | 'warn_403'
  | 'seal_door'
  | 'open_balcony'
  | 'stay_safe';

export type RoommateCrisisType = 'elevator' | 'water_electric' | 'jump_balcony';

export interface CompanionState {
  active: boolean; // 叫醒后真正起身弯腰跟随玩家一起逃生！
  x: number;
  z: number;
  yaw: number;
  crouching: boolean;
  callout: string | null;
  calloutTtl: number;
  /** AI 舍友当前执行的协作分工任务（由玩家自然语言/语音指令驱动） */
  task: CompanionTask;
  taskLabel: string | null;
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
  /** 不受压制时火势自然增长的目标强度（随时间上升；被喷射压下后会复燃回到该值） */
  baseline: number;
  /** 火势已超过可控上限：灭火器无效，只能撤离或封门待援 */
  outOfControl: boolean;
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
  outOfControl: boolean;
}

export interface ObjectiveStep {
  id: string;
  label: string;
  done: boolean;
  critical?: boolean;
  /** 已离开对应区域（如已走出 402 走廊但未叫室友），仅作弱化提示不再卡住当前引导 */
  skipped?: boolean;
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
  /** 本帧完成一次 119 报警通话（UI 选择报警内容后传入：precise=报清楼栋房号火情人数） */
  call119?: Call119Quality | null;
  /** 本帧向 AI 舍友下达的协作指令或危机劝阻结果 */
  roommateOrder?: {
    action: CompanionTask;
    persuadedCrisis?: RoommateCrisisType | null;
    replyText?: string | null;
  } | null;
}

export type Call119Quality = 'precise' | 'vague';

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
  | 'roommate_crisis_prompt'
  | 'roommate_task_done'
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
  | 'call_119'
  | 'phone_prompt'
  | 'fire_out_of_control'
  | 'late_pressure'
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
  call119Quality: Call119Quality | null;
  call119AtSec: number | null;
  /** 对已失控大火仍持续喷射（恋战） */
  futileFirefight: boolean;
  /** 结束时是否有火势已失控 */
  fireOutOfControl: boolean;
  /** 本局使用「从犯错前重试」的次数 */
  checkpointRetries: number;
  /** 成功用消防常识劝住惊慌 AI 舍友次数 */
  roommatePersuadedCount: number;
  /** 指挥 AI 舍友完成的 3D 协作任务数 */
  roommateTasksCompleted: number;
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
  mysteryVariant: MysteryVariant | null;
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
  /** 本局是否已触发过一次 AI 舍友惊慌危机事件（每局最多 1 次防打扰） */
  roommateCrisisTriggered: boolean;
  activeRoommateCrisis: RoommateCrisisType | null;
  roommatePersuadedCount: number;
  roommateTasksCompleted: number;
  enteredStairwell: boolean;
  waterShocked: number;
  closedDoorBehind: boolean;
  balconyWindowOpen: boolean;
  called119: boolean;
  call119Quality: Call119Quality | null;
  call119AtSec: number | null;
  futileSpraySec: number;
  latePressureWarned: boolean;
  /** 是否曾走出 402 进入走廊 */
  leftDormRoom: boolean;
  /** 出过走廊后又退回 402 并从室内关上门（选择固守待援，可封门缝） */
  retreatedInside: boolean;
  /** 「从犯错前重试」次数与每次回溯前犯下的致命错误（跨回溯保留，用于复盘） */
  checkpointRetries: number;
  retryLessons: string[];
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
