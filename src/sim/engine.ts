import {
  BACKDRAFT_HEALTH_DAMAGE,
  BACKDRAFT_O2_DAMAGE,
  CEILING_DEBRIS_DAMAGE,
  CLEAN_AIR_O2_REGEN,
  CLOSED_DOOR_SMOKE_FACTOR,
  CROUCH_EYE_Y,
  CROUCH_SPEED,
  ELECTRICAL_LIVE_REGROW_RATE,
  ELEVATOR_TRAP_O2_PENALTY,
  ELEVATOR_TRAP_TIME_PENALTY,
  ESCAPE_WIN_X,
  EXTINGUISHER_CONE_COS,
  EXTINGUISHER_DRAIN_PER_SEC,
  EXTINGUISHER_MAX_AMMO,
  EXTINGUISHER_RANGE,
  FIRE_CONTROL_LIMIT,
  FIRE_GROWTH_CUT,
  FIRE_GROWTH_LIVE,
  FIRE_GROWTH_NORMAL,
  FIRE_HEAT_DPS,
  FIRE_PROXIMITY_RADIUS,
  FIRE_REGROW_RATE,
  FIRE_SUPPRESS_RATE,
  FIXED_DT,
  FUTILE_SPRAY_SEC,
  INTERACT_RANGE,
  LATE_PRESSURE_DRAIN_RAMP,
  LATE_PRESSURE_START_SEC,
  MAX_HEALTH,
  MAX_OXYGEN,
  MIN_SMOKE_Y,
  PLAYER_RADIUS,
  RESCUE_WAIT_DURATION_SEC,
  RESCUE_WAIT_VAGUE_SEC,
  RESCUE_WAVE_COOLDOWN_SEC,
  RESCUE_WAVE_TIME_BONUS,
  SMOKE_O2_DRAIN_CROUCHING,
  SMOKE_O2_DRAIN_STANDING,
  SMOKE_STAND_RAMP_SEC,
  SPRINT_SMOKE_O2_MULTIPLIER,
  SPRINT_SPEED,
  STAIR_ENTER_X,
  STAND_EYE_Y,
  TIME_LIMIT_SEC,
  WALK_SPEED,
  WATER_ELECTRICAL_SHOCK_DAMAGE,
  WET_TOWEL_SMOKE_REDUCTION,
} from '../config/constants';
import { DoorSpec, FireSpec, getScenarioConfig, InteractableSpec, ScenarioId } from '../config/scenarios';
import { getFloorElevation, resolvePlayerMovement } from './collision';
import { nextRandomInt, normalizeSeed } from './prng';
import {
  AimedFireInfo,
  Call119Quality,
  CompanionTask,
  DecisionRecord,
  DoorState,
  EscapeInput,
  FireState,
  FocusedTarget,
  MysteryVariant,
  RoommateCrisisType,
  SimEvent,
  SimState,
} from './types';

export const EMPTY_INPUT: EscapeInput = {
  forward: 0,
  strafe: 0,
  turnYaw: 0,
  turnPitch: 0,
  sprintHeld: false,
  crouchTogglePressed: false,
  interactPressed: false,
  testDoorPressed: false,
  flashlightTogglePressed: false,
  sprayHeld: false,
};

function buildMysteryLayout(seed: number): {
  rngState: number;
  variant: MysteryVariant;
  winGoal: 'reach_exit' | 'shelter_rescue';
  doors: DoorSpec[];
  fires: FireSpec[];
  interactables: InteractableSpec[];
  powerOutageAtSec: number;
} {
  const roll = nextRandomInt(seed, 0, 4);
  const outageRoll = nextRandomInt(roll.nextState, 8, 20);
  const corridorExtras: InteractableSpec[] = [
    { id: 'roommate_402', kind: 'roommate', label: '下铺熟睡室友（快叫醒！）', x: -3.1, z: 5.4, y: 0.72 },
    { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.85, z: 4.0, y: 0.95 },
    { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -4.6, z: -2.25, y: 1.35 },
    { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 6.2, z: -2.15, y: 0.6 },
    { id: 'breaker_hall', kind: 'breaker_box', label: '4F 走廊配电总闸箱', x: 10.4, z: -2.25, y: 1.35 },
    { id: 'water_hall', kind: 'water_bucket', label: '走廊接水盆（切勿直接泼带电火！）', x: 10.8, z: 1.45, y: 0.35 },
    { id: 'neighbor_403', kind: 'neighbor_403', label: '403 寝室门（室内拍门求救！）', x: 12.8, z: 1.9, y: 1.2 },
    { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
  ];

  const rngState = outageRoll.nextState;
  const powerOutageAtSec = outageRoll.value;

  if (roll.value === 0) {
    return {
      rngState,
      powerOutageAtSec,
      variant: 'east_fire',
      winGoal: 'reach_exit',
      doors: [
        { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 27, role: 'dorm' },
        { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 33, role: 'elevator' },
        { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 25, role: 'east_exit' },
        { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit', blockedByClutter: true },
      ],
      fires: [
        { id: 'fire_mystery_east', label: '违规充电电瓶初起火', x: 16.2, z: -0.1, radius: 2.35, intensity: 0.52, extinguishable: true, electrical: true },
      ],
      interactables: corridorExtras,
    };
  }

  if (roll.value === 1) {
    return {
      rngState,
      powerOutageAtSec,
      variant: 'hot_east_detour',
      winGoal: 'reach_exit',
      doors: [
        { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 30, role: 'dorm' },
        { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 39, role: 'elevator' },
        { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 93, role: 'east_exit' },
        { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit' },
      ],
      fires: [
        { id: 'fire_mystery_west', label: '走廊杂物起火点', x: -15.5, z: -0.2, radius: 1.9, intensity: 0.45, extinguishable: true },
        { id: 'fire_mystery_east_edge', label: '东侧漫延火舌', x: 21.5, z: 0.85, radius: 1.4, intensity: 0.6, extinguishable: true },
      ],
      interactables: corridorExtras,
    };
  }

  if (roll.value === 2) {
    // 东走廊电瓶火已接近失控、西梯畅通：正确做法是不恋战，报警后直接改道西梯
    return {
      rngState,
      powerOutageAtSec,
      variant: 'big_fire_west_clear',
      winGoal: 'reach_exit',
      doors: [
        { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 31, role: 'dorm' },
        { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 40, role: 'elevator' },
        { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 29, role: 'east_exit' },
        { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 25, role: 'west_exit' },
      ],
      fires: [
        { id: 'fire_mystery_big', label: '多辆电瓶车连环燃烧', x: 16.2, z: -0.1, radius: 2.35, intensity: 0.84, extinguishable: true, electrical: true },
      ],
      interactables: corridorExtras,
    };
  }

  return {
    rngState,
    powerOutageAtSec,
    variant: 'dorm_shelter',
    winGoal: 'shelter_rescue',
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: true, hotTempC: 95, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: true, hotTempC: 88, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 26.0, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 92, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -26.0, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 90, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_mystery_outside', label: '门外走廊全面猛烈燃烧', x: 0, z: -0.2, radius: 2.6, intensity: 1.0, extinguishable: false },
    ],
    interactables: [
      { id: 'roommate_402', kind: 'roommate', label: '下铺熟睡室友（快叫醒！）', x: -3.1, z: 5.4, y: 0.72 },
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾与床单', x: 3.85, z: 4.0, y: 0.95 },
      { id: 'window_402', kind: 'balcony_window', label: '402 阳台上风口 · 开窗呼救 119', x: 0, z: 9.5, y: 1.3 },
    ],
  };
}

export function createInitialState(
  scenarioId: ScenarioId = 'corridor_escape',
  customSeed?: number
): SimState {
  const cfg = getScenarioConfig(scenarioId);
  const seed = normalizeSeed(customSeed ?? cfg.defaultSeed);

  let rngState = seed;
  let activeWinGoal = cfg.winGoal;
  let mysteryVariant: SimState['mysteryVariant'] = null;
  let doorsSpec = cfg.doors;
  let firesSpec = cfg.fires;
  let interactablesSpec = cfg.interactables;
  let powerOutageAtSec = cfg.powerOutageAtSec;

  if (scenarioId === 'mystery_drill') {
    const mystery = buildMysteryLayout(seed);
    rngState = mystery.rngState;
    activeWinGoal = mystery.winGoal;
    mysteryVariant = mystery.variant;
    doorsSpec = mystery.doors;
    firesSpec = mystery.fires;
    interactablesSpec = mystery.interactables;
    powerOutageAtSec = mystery.powerOutageAtSec;
  }

  return {
    scenarioId,
    seed,
    rngState,
    activeWinGoal,
    mysteryVariant,
    tick: 0,
    elapsedSec: 0,
    remainingSec: TIME_LIMIT_SEC,
    smokeCeilingY: cfg.initialSmokeY,
    powerOut: false,
    powerOutageAtSec,
    breakerCut: false,
    alarmActive: true,
    roommateWoken: false,
    neighborWarned: false,
    neighborPleaPlayed: false,
    roommateCorridorChecked: false,
    roommateCrouchVoiced: false,
    roommateBreakerVoiced: false,
    roommateStairwellVoiced: false,
    roommateLowO2Warned: false,
    roommateCriticalO2Warned: false,
    roommateCrisisTriggered: false,
    activeRoommateCrisis: null,
    roommatePersuadedCount: 0,
    roommateTasksCompleted: 0,
    enteredStairwell: false,
    waterShocked: 0,
    closedDoorBehind: false,
    balconyWindowOpen: false,
    called119: false,
    call119Quality: null,
    call119AtSec: null,
    futileSpraySec: 0,
    latePressureWarned: false,
    leftDormRoom: false,
    retreatedInside: false,
    checkpointRetries: 0,
    retryLessons: [],
    rescueTimerSec: RESCUE_WAIT_DURATION_SEC,
    waveCooldownSec: 0,
    waveCount: 0,
    finished: false,
    survived: false,
    failReason: null,
    player: {
      x: cfg.spawn.x,
      z: cfg.spawn.z,
      yaw: cfg.spawn.yaw,
      pitch: 0,
      floorY: 0,
      eyeY: STAND_EYE_Y,
      crouching: false,
      sprinting: false,
      movingSpeed: 0,
      oxygen: MAX_OXYGEN,
      health: MAX_HEALTH,
      inSmoke: false,
      smokeExposure: 0,
      heatExposure: 0,
      hasWetTowel: false,
      hasExtinguisher: false,
      extinguisherAmmo: 0,
      spraying: false,
      flashlightOn: false,
      handActionTimer: 0,
      handActionType: 'none',
      standSmokeSec: 0,
    },
    companion: {
      active: false,
      x: -2.9,
      z: 5.4,
      yaw: 0,
      crouching: false,
      callout: null,
      calloutTtl: 0,
      task: 'follow',
      taskLabel: null,
    },
    fallingHazard: null,
    doors: doorsSpec.map((d) => ({
      ...d,
      tested: false,
      openProgress: 0,
      isOpen: false,
      sealedWithWetTowel: false,
    })),
    fires: firesSpec.map((f) => ({
      ...f,
      baseline: f.intensity,
      outOfControl: !f.extinguishable,
    })),
    interactables: interactablesSpec.map((it) => ({ ...it, used: false })),
    focused: null,
    aimedFire: null,
    decisions: [],
    telemetry: [
      {
        t: 0,
        x: cfg.spawn.x,
        z: cfg.spawn.z,
        crouching: false,
        inSmoke: false,
        o2: MAX_OXYGEN,
        hp: MAX_HEALTH,
        smokeY: cfg.initialSmokeY,
      },
    ],
    smokeTicksTotal: 0,
    smokeTicksCrouched: 0,
    doorsTestedCount: 0,
    hotDoorsAvoided: 0,
    backdraftTriggered: 0,
    elevatorTrapped: 0,
    firesExtinguished: 0,
    coughCooldown: 0,
    toast: {
      id: 1,
      text:
        scenarioId === 'mystery_drill'
          ? '突发盲演火警！门外火情完全未知'
          : `${cfg.clockText} 火警骤响，走廊浓烟已起`,
      subtext: cfg.objectiveBrief,
      tone: 'amber',
      ttl: 4.5,
    },
    toastSeq: 1,
    events: [],
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function pushToast(
  state: SimState,
  text: string,
  tone: 'emerald' | 'amber' | 'rose' | 'cyan',
  subtext?: string,
  ttl = 3.5
): void {
  state.toastSeq += 1;
  state.toast = { id: state.toastSeq, text, subtext, tone, ttl };
}

function recordDecision(state: SimState, rec: Omit<DecisionRecord, 'timeSec'>): void {
  if (state.decisions.some((d) => d.id === rec.id)) return;
  state.decisions = [
    ...state.decisions,
    {
      ...rec,
      timeSec: Number(state.elapsedSec.toFixed(1)),
      x: rec.x ?? Number(state.player.x.toFixed(2)),
      z: rec.z ?? Number(state.player.z.toFixed(2)),
    },
  ];
}

function pushCompanionCallout(state: SimState, text: string, ttl = 3.4, urgent = false): void {
  if (!state.companion.active || (!urgent && state.companion.calloutTtl > 0.2)) return;
  state.companion.callout = text;
  state.companion.calloutTtl = ttl;
}

function appendTelemetryPoint(state: SimState): void {
  const p = state.player;
  state.telemetry = [
    ...state.telemetry,
    {
      t: Number(state.elapsedSec.toFixed(2)),
      x: Number(p.x.toFixed(2)),
      z: Number(p.z.toFixed(2)),
      crouching: p.crouching,
      inSmoke: p.inSmoke,
      o2: Math.round(p.oxygen),
      hp: Math.round(p.health),
      smokeY: Number(state.smokeCeilingY.toFixed(2)),
    },
  ];
}

/** 是否有任何火点已经失控（灭火器无效） */
export function anyFireOutOfControl(state: SimState): boolean {
  return state.fires.some((f) => f.outOfControl && f.intensity > 0.12);
}

/**
 * 能否在 402 室内用湿毛巾封门缝（固守待援）：
 * - 手背测出 402 门发烫（门外已有大火）；或
 * - 出过走廊后又退回室内、从里面关上了门（主动选择封门待援）
 */
export function canSealDormFromInside(state: SimState, d: DoorState): boolean {
  if (d.role !== 'dorm' || d.isOpen || d.sealedWithWetTowel) return false;
  if (state.player.z <= d.z + 0.05) return false;
  return (d.tested && d.isHot) || state.retreatedInside || (state.balconyWindowOpen && state.called119);
}

function fireGrowthRate(state: SimState, f: FireState): number {
  if (f.electrical) return state.breakerCut ? FIRE_GROWTH_CUT : FIRE_GROWTH_LIVE;
  return FIRE_GROWTH_NORMAL;
}

const COMPANION_TASK_LABELS: Record<CompanionTask, string> = {
  follow: '低姿紧跟你撤离',
  wet_towel: '冲去洗手台浸湿毛巾',
  cut_breaker: '去北墙拉断配电总闸',
  pull_alarm: '去按走廊手动火警按钮',
  warn_403: '去敲 403 门提醒邻居',
  seal_door: '回 402 关紧房门封门缝',
  open_balcony: '去南阳台开窗呼救示意',
  stay_safe: '原地低姿戒备待命',
};

const CRISIS_LABELS: Record<RoommateCrisisType, { title: string; detail: string }> = {
  elevator: {
    title: '用消防常识劝住惊慌室友（拒绝火场乘电梯）',
    detail: '及时讲清火灾中电梯易断电困梯且竖井会倒灌浓烟，稳住室友改走安全疏散楼梯。',
  },
  water_electric: {
    title: '用消防常识劝住惊慌室友（制止未断电泼水）',
    detail: '及时拦住室友拿水泼带电电瓶车，讲清触电风险并指挥先拉总闸断电或改道撤离。',
  },
  jump_balcony: {
    title: '用消防常识劝住惊慌室友（制止盲目跳楼/爬窗）',
    detail: '及时稳住恐慌室友放弃四楼危险攀爬，改为紧闭房门湿巾封缝、报警并在阳台待援。',
  },
};

function handleRoommateOrder(
  state: SimState,
  order: NonNullable<EscapeInput['roommateOrder']>,
  events: SimEvent[]
): void {
  const c = state.companion;
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const dormHot = Boolean(dormDoor?.tested && dormDoor.isHot);

  if (order.persuadedCrisis) {
    state.roommatePersuadedCount += 1;
    state.activeRoommateCrisis = null;
    const meta = CRISIS_LABELS[order.persuadedCrisis];
    recordDecision(state, {
      id: `persuade_roommate_${order.persuadedCrisis}`,
      good: true,
      title: meta.title,
      detail: meta.detail,
      x: c.x,
      z: c.z,
    });
  }

  let nextTask: CompanionTask = order.action;
  // 安全硬约束：402 门外已知滚烫时绝不让室友冲出走廊
  if (dormHot && (nextTask === 'cut_breaker' || nextTask === 'pull_alarm' || nextTask === 'warn_403')) {
    nextTask = dormDoor?.sealedWithWetTowel ? 'open_balcony' : 'seal_door';
  }

  c.task = nextTask;
  c.taskLabel = nextTask === 'follow' ? null : COMPANION_TASK_LABELS[nextTask];
  const replyText = order.replyText?.trim();
  if (replyText) {
    c.callout = `室友林远：“${replyText}”`;
    c.calloutTtl = 4.2;
  }
  pushToast(
    state,
    `AI 舍友已响应：${COMPANION_TASK_LABELS[nextTask]}`,
    'cyan',
    replyText || '观察 3D 室友实时协作执行你的分工指令',
    3.6
  );
  events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: COMPANION_TASK_LABELS[nextTask] });
}

function getCompanionTaskTarget(
  state: SimState,
  task: CompanionTask
): { x: number; z: number; alreadyDone: boolean } | null {
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  if (task === 'wet_towel') {
    const sink = state.interactables.find((i) => i.kind === 'sink_towel');
    if (!sink || state.player.hasWetTowel) return { x: 2.6, z: 4.0, alreadyDone: true };
    return { x: 2.55, z: 4.0, alreadyDone: false };
  }
  if (task === 'cut_breaker') {
    const br = state.interactables.find((i) => i.kind === 'breaker_box');
    if (!br || state.breakerCut) return { x: 6.3, z: -1.6, alreadyDone: true };
    return { x: br.x, z: -1.55, alreadyDone: false };
  }
  if (task === 'pull_alarm') {
    const al = state.interactables.find((i) => i.kind === 'alarm_box');
    if (!al || al.used) return { x: -3.2, z: -1.6, alreadyDone: true };
    return { x: al.x, z: -1.55, alreadyDone: false };
  }
  if (task === 'warn_403') {
    const nb = state.interactables.find((i) => i.kind === 'neighbor_403');
    if (!nb || state.neighborWarned) return { x: 7.5, z: 1.35, alreadyDone: true };
    return { x: nb.x, z: 1.3, alreadyDone: false };
  }
  if (task === 'seal_door') {
    if (dormDoor?.sealedWithWetTowel) return { x: 0, z: 3.1, alreadyDone: true };
    return { x: 0, z: 3.05, alreadyDone: false };
  }
  if (task === 'open_balcony') {
    if (state.balconyWindowOpen) return { x: 0, z: 8.6, alreadyDone: true };
    return { x: 0, z: 8.6, alreadyDone: false };
  }
  return null;
}

function executeCompanionTaskArrival(state: SimState, task: CompanionTask, events: SimEvent[]): void {
  const c = state.companion;
  const p = state.player;
  const dormDoor = state.doors.find((d) => d.role === 'dorm');

  if (task === 'wet_towel') {
    const sink = state.interactables.find((i) => i.kind === 'sink_towel');
    if (sink) sink.used = true;
    p.hasWetTowel = true;
    state.roommateTasksCompleted += 1;
    recordDecision(state, {
      id: 'wet_towel',
      good: true,
      title: '分工让 AI 舍友浸湿毛巾递给你',
      detail: '高效分工协作，湿毛巾已备好捂口鼻，配合低姿过滤高温烟尘。',
      x: c.x,
      z: c.z,
    });
    pushToast(state, 'AI 舍友已备好湿毛巾递给你！', 'emerald', '配合弯腰低姿（C）避烟', 3.4);
    c.callout = '室友林远：“毛巾浸湿了，给你一条！咱们赶紧判断路线！”';
    c.calloutTtl = 3.8;
    events.push({ type: 'wet_towel', x: c.x, y: 1.0, z: c.z, label: 'AI 舍友备好湿毛巾' });
    events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: '湿毛巾完成' });
  } else if (task === 'cut_breaker') {
    const br = state.interactables.find((i) => i.kind === 'breaker_box');
    if (br) br.used = true;
    state.breakerCut = true;
    state.powerOut = true;
    p.flashlightOn = true;
    state.roommateTasksCompleted += 1;
    recordDecision(state, {
      id: 'cut_breaker',
      good: true,
      title: '分工让 AI 舍友拉断 4F 配电箱总闸',
      detail: '室友迅速切断走廊带电起火供电，显著放缓火势蔓延并消除触电隐患。',
      x: c.x,
      z: c.z,
    });
    pushToast(state, 'AI 舍友已拉断 4F 配电总闸！', 'emerald', '手机手电已自动点亮，火势蔓延显著放缓', 3.6);
    c.callout = '室友林远：“总闸拉断了！电火花停了，火小就快灭、火大快撤！”';
    c.calloutTtl = 3.8;
    events.push({ type: 'breaker_cut', x: c.x, y: 1.35, z: c.z, label: 'AI 舍友切断总闸' });
    events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: '断闸完成' });
  } else if (task === 'pull_alarm') {
    const al = state.interactables.find((i) => i.kind === 'alarm_box');
    if (al) al.used = true;
    state.alarmActive = true;
    state.roommateTasksCompleted += 1;
    recordDecision(state, {
      id: 'manual_alarm',
      good: true,
      title: '分工让 AI 舍友拉响走廊手动火警按钮',
      detail: '触发全楼消防声光联动警报，提醒整栋宿舍尽快疏散。',
      x: c.x,
      z: c.z,
    });
    pushToast(state, 'AI 舍友已拍响全楼手动火警！', 'emerald', undefined, 3.2);
    c.callout = '室友林远：“手动火警按响了！整层楼都能听见，我跟紧你！”';
    c.calloutTtl = 3.6;
    events.push({ type: 'alarm_pull', x: c.x, y: 1.35, z: c.z, label: 'AI 舍友触发手动火警' });
    events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: '报警完成' });
  } else if (task === 'warn_403') {
    const nb = state.interactables.find((i) => i.kind === 'neighbor_403');
    if (nb) nb.used = true;
    state.neighborWarned = true;
    state.roommateTasksCompleted += 1;
    recordDecision(state, {
      id: 'warn_neighbor_403',
      good: true,
      title: '分工让 AI 舍友敲门提醒 403 室友',
      detail: '室友及时隔门稳住 403 隔壁寝室，避免盲目冲入浓烟火场。',
      x: c.x,
      z: c.z,
    });
    pushToast(state, 'AI 舍友已提醒 403 邻居防烟避险！', 'emerald', undefined, 3.2);
    c.callout = '室友林远：“403 的哥们听见了！让他们先封门缝打 119！”';
    c.calloutTtl = 3.6;
    events.push({ type: 'neighbor_warned', x: c.x, y: 1.2, z: c.z, label: 'AI 舍友提醒 403' });
    events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: '403 提醒完成' });
  } else if (task === 'seal_door' && dormDoor) {
    if (p.z <= 2.15) {
      c.callout = '室友林远：“我已在 402 门内备好湿毛巾等你，快退回屋里一起关门封缝！”';
      c.calloutTtl = 4.0;
      pushToast(state, 'AI 舍友已在 402 门内备好湿毛巾等你', 'cyan', '退回 402 室内关门即可完成封缝待援', 3.4);
      c.task = 'stay_safe';
      c.taskLabel = '在 402 门内等你回屋封门';
      return;
    }
    dormDoor.isOpen = false;
    if (!p.hasWetTowel) {
      const sink = state.interactables.find((i) => i.kind === 'sink_towel');
      if (sink) sink.used = true;
      p.hasWetTowel = true;
    }
    dormDoor.sealedWithWetTowel = true;
    state.activeWinGoal = 'shelter_rescue';
    state.retreatedInside = true;
    state.roommateTasksCompleted += 1;
    recordDecision(state, {
      id: 'seal_door_gap',
      good: true,
      title: '分工让 AI 舍友关紧 402 房门并用湿毛巾封堵门缝',
      detail: '室友迅速阻断门缝渗烟，保住室内净气层，为固守待援争取时间。',
      x: dormDoor.x,
      z: dormDoor.z,
    });
    pushToast(
      state,
      'AI 舍友已关门并用湿毛巾封堵 402 门缝！',
      'emerald',
      state.called119 ? '去南阳台开窗挥手电等消防云梯' : '按 G 拨打 119 报清位置，再去阳台呼救',
      4.0
    );
    c.callout = '室友林远：“402 门缝用湿毛巾堵死了！咱们快去南阳台开窗示意！”';
    c.calloutTtl = 4.0;
    events.push({ type: 'door_seal', x: dormDoor.x, y: 0.4, z: dormDoor.z, label: 'AI 舍友封门完成' });
    events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: '封门完成' });
    c.task = state.balconyWindowOpen ? 'follow' : 'open_balcony';
    c.taskLabel = c.task === 'open_balcony' ? COMPANION_TASK_LABELS.open_balcony : null;
    return;
  } else if (task === 'open_balcony') {
    state.balconyWindowOpen = true;
    state.roommateTasksCompleted += 1;
    pushToast(
      state,
      'AI 舍友已推开 402 阳台推拉窗，新鲜空气涌入！',
      'emerald',
      state.called119 ? '到阳台按 F 挥手电引导消防云梯' : '按 G 拨打 119 报清楼栋房号',
      3.8
    );
    c.callout = '室友林远：“阳台窗拉开了，能喘气了！快挥手电让云梯看到咱们！”';
    c.calloutTtl = 4.0;
    events.push({ type: 'balcony_open', x: 0, y: 1.3, z: 9.5, label: 'AI 舍友推开阳台窗' });
    events.push({ type: 'roommate_task_done', x: c.x, y: 1.1, z: c.z, label: '开窗完成' });
  }

  c.task = 'follow';
  c.taskLabel = null;
}

/**
 * 119 报警：任何时刻都可以拨打（掏手机），报清「楼栋 / 楼层 / 房号 / 火情 / 人数」可让救援更快定位。
 */
function handleCall119(state: SimState, quality: Call119Quality, events: SimEvent[]): void {
  if (state.called119) return;
  const p = state.player;
  state.called119 = true;
  state.call119Quality = quality;
  state.call119AtSec = Number(state.elapsedSec.toFixed(1));
  state.rescueTimerSec = quality === 'precise' ? RESCUE_WAIT_DURATION_SEC : RESCUE_WAIT_VAGUE_SEC;
  const early = state.elapsedSec <= 45;
  if (quality === 'precise') {
    recordDecision(state, {
      id: 'call_119',
      good: true,
      title: early ? '第一时间拨打 119 并报清位置' : '拨打 119 并报清位置',
      detail: '讲清 4 号楼 4 层 402、走廊起火、室内人数，消防员可直接定位。',
    });
    pushToast(state, '119 已接警：已报清楼栋房号', 'emerald', '消防救援正在出动 · 继续按情况撤离或封门待援', 3.8);
  } else {
    recordDecision(state, {
      id: 'call_119_vague',
      good: false,
      title: '拨打了 119，但没报清楼栋房号',
      detail: '只喊「着火了快来」会让接警员反复追问，延误定位。应讲清：几号楼几层几号房、什么东西着火、有没有人被困。',
    });
    pushToast(state, '119 已接警，但位置不清，定位变慢', 'amber', '报警要讲清：楼栋 · 楼层 · 房号 · 火情 · 人数', 4.2);
  }
  events.push({ type: 'call_119', x: p.x, y: p.eyeY, z: p.z, label: '拨打 119' });
}

/**
 * 视野锥内寻找最近的交互对象（门 / 熟睡室友 / 洗手台 / 配电总闸 / 接水盆 / 403 邻居 / 报警器 / 灭火器 / 阳台窗）。
 */
function findFocusedTarget(state: SimState): FocusedTarget | null {
  const p = state.player;
  const fwdX = -Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);

  let best: FocusedTarget | null = null;
  let bestScore = Infinity;

  for (const d of state.doors) {
    const canCloseOpenDorm =
      d.role === 'dorm' && d.isOpen && Math.abs(p.z - d.z) > 0.52;
    if (d.isOpen && d.role !== 'elevator' && !canCloseOpenDorm) continue;

    const dx = d.x - p.x;
    const dz = d.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > INTERACT_RANGE) continue;
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, dist);
    if (dot < 0.35) continue;

    const score = dist - dot * 0.7;
    if (score < bestScore) {
      bestScore = score;
      let primaryHint = '按 F 打开门';
      let secondaryHint: string | undefined = d.tested ? undefined : '按 T 用手背先试门把手和门上部';
      const sealFromInside = canSealDormFromInside(state, d);

      if (canCloseOpenDorm) {
        primaryHint = '按 F 随手关闭 402 房门阻烟';
        secondaryHint = undefined;
      } else if (d.role === 'elevator') {
        primaryHint = '按 F 乘坐电梯下楼';
        secondaryHint = '火场切勿乘电梯，请找安全出口楼梯';
      } else if (d.blockedByClutter) {
        primaryHint = '按 F 尝试推开安全门';
        secondaryHint = d.tested ? '通道被杂物锁堵，此路不通' : '前方堆满杂物';
      } else if (d.role === 'dorm' && d.sealedWithWetTowel) {
        primaryHint = state.called119 ? '门缝已封堵 · 去南阳台呼救引导救援' : '门缝已封堵 · 按 G 拨打 119';
        secondaryHint = undefined;
      } else if (sealFromInside) {
        primaryHint = p.hasWetTowel ? '按 F 用湿毛巾封堵门缝（固守待援）' : '要封门缝，先去洗手台浸湿毛巾';
        secondaryHint = d.tested && d.isHot ? undefined : '门外火势已失控：关门封缝、报警、到阳台呼救';
      } else if (d.tested && d.isHot) {
        primaryHint = '门把手烫手！门后有火，立刻转向另一侧楼梯';
        secondaryHint = undefined;
      } else if (d.tested && !d.isHot) {
        primaryHint = '门把手不烫 · 按 F 推门';
      }

      best = {
        id: d.id,
        type: 'door',
        label: d.label,
        primaryHint,
        secondaryHint,
        isHotKnown: d.tested && d.isHot,
        isBlocked: Boolean(d.blockedByClutter),
        distance: dist,
      };
    }
  }

  for (const it of state.interactables) {
    if (it.used && it.kind !== 'balcony_window') continue;
    const dx = it.x - p.x;
    const dz = it.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > INTERACT_RANGE + 0.25) continue;
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, dist);
    if (dot < 0.28) continue;

    const score = dist - dot * 0.7;
    if (score < bestScore) {
      bestScore = score;
      let primaryHint = `按 F 使用：${it.label}`;
      let secondaryHint: string | undefined;
      if (it.kind === 'roommate') {
        primaryHint = '按 F 摇醒熟睡室友一起走';
      } else if (it.kind === 'sink_towel') {
        primaryHint = '按 F 浸湿毛巾捂口鼻';
      } else if (it.kind === 'extinguisher') {
        if (!it.cabinetOpened) {
          primaryHint = '按 F 拉开消防器材箱玻璃门';
          secondaryHint = '干粉灭火器存放在红色消防箱内，需先开箱门锁扣';
        } else {
          primaryHint = '按 F 取出干粉灭火器并拔除安全保险销';
          secondaryHint = '国家消防四字诀：提器 · 拔销 · 握管 · 压把';
        }
      } else if (it.kind === 'alarm_box') {
        primaryHint = '按 F 击碎玻璃按下手动火警按钮';
      } else if (it.kind === 'breaker_box') {
        primaryHint = '按 F 拉下 4F 配电总闸刀（切断带电火源）';
      } else if (it.kind === 'water_bucket') {
        primaryHint = '按 F 端起走廊清洁水盆泼向火源';
      } else if (it.kind === 'neighbor_403') {
        const eastActive = state.fires.some((f) => f.x > 3 && f.intensity > 0.15);
        primaryHint = eastActive
          ? '按 F 隔门大喊：外面有火别乱冲！关门封缝打 119'
          : '按 F 敲门通知 403：火已灭，快湿巾弯腰撤离！';
      } else if (it.kind === 'balcony_window') {
        if (!state.balconyWindowOpen) {
          primaryHint = '按 F 推开阳台推拉窗';
          secondaryHint = '在阳台呼救、挥手电，让消防员看到你（切勿跳楼）';
        } else if (!state.called119) {
          primaryHint = '按 F 掏出手机拨打 119';
          secondaryHint = '讲清：几号楼 · 几层 · 几号房 · 什么着火 · 几个人';
        } else if (state.activeWinGoal === 'shelter_rescue') {
          primaryHint =
            state.waveCooldownSec > 0.05
              ? `救援逼近中 (${Math.ceil(state.rescueTimerSec)}s)`
              : '按 F 挥动湿巾 / 晃手电引导消防云梯';
        } else {
          primaryHint = '已报警 · 阳台窗已打开';
          secondaryHint = '若要固守待援：先关紧 402 门并用湿毛巾封堵门缝';
        }
      }
      best = {
        id: it.id,
        type: 'interactable',
        label: it.label,
        primaryHint,
        secondaryHint,
        distance: dist,
      };
    }
  }

  return best;
}

/**
 * 确定性 60Hz 第一人称 3D 火场逃生模拟核心：step(prev, input, dt) -> next
 */
export function step(prev: SimState, input: EscapeInput, dt: number = FIXED_DT): SimState {
  if (prev.finished) {
    return { ...prev, events: [] };
  }

  const cfg = getScenarioConfig(prev.scenarioId);
  const events: SimEvent[] = [];

  const state: SimState = {
    ...prev,
    tick: prev.tick + 1,
    elapsedSec: prev.elapsedSec + dt,
    remainingSec: Math.max(0, prev.remainingSec - dt),
    waveCooldownSec: Math.max(0, prev.waveCooldownSec - dt),
    player: { ...prev.player },
    companion: { ...prev.companion },
    fallingHazard: prev.fallingHazard ? { ...prev.fallingHazard } : null,
    doors: prev.doors.map((d) => ({ ...d })),
    fires: prev.fires.map((f) => ({ ...f })),
    interactables: prev.interactables.map((it) => ({ ...it })),
    decisions: prev.decisions,
    telemetry: prev.telemetry,
    toast: prev.toast ? { ...prev.toast, ttl: prev.toast.ttl - dt } : null,
    events,
  };

  if (state.toast && state.toast.ttl <= 0) state.toast = null;

  const p = state.player;
  p.handActionTimer = Math.max(0, p.handActionTimer - dt);
  if (p.handActionTimer === 0) p.handActionType = 'none';
  state.coughCooldown = Math.max(0, state.coughCooldown - dt);

  if (state.companion.calloutTtl > 0) {
    state.companion.calloutTtl = Math.max(0, state.companion.calloutTtl - dt);
    if (state.companion.calloutTtl === 0) state.companion.callout = null;
  }

  // -1. 掏手机拨打 119（任何时刻可用；UI 选完报警内容后传入）
  if (input.call119) {
    handleCall119(state, input.call119, events);
  }

  // -0.5 AI 舍友危机劝阻 / 自然语言协作分工指令
  if (input.roommateOrder && state.companion.active) {
    handleRoommateOrder(state, input.roommateOrder, events);
  }

  // 0. 突发火场跳闸断电事件 + 手机手电筒开关 (L)
  if (!state.powerOut && state.powerOutageAtSec > 0 && state.elapsedSec >= state.powerOutageAtSec) {
    state.powerOut = true;
    p.flashlightOn = true;
    pushToast(
      state,
      '⚡ 线路过载跳闸断电！手机手电已自动点亮',
      'amber',
      '借手电光束紧跟贴地荧光绿安全出口撤离',
      4.2
    );
    events.push({ type: 'power_outage', x: p.x, y: p.eyeY, z: p.z, label: '走廊跳闸断电' });
  }
  if (input.flashlightTogglePressed) {
    p.flashlightOn = !p.flashlightOn;
    events.push({
      type: 'flashlight_toggle',
      x: p.x,
      y: p.eyeY,
      z: p.z,
      label: p.flashlightOn ? '打开手机手电' : '关闭手机手电',
    });
  }

  // 1. 视角转向与弯腰低姿切换
  p.yaw += input.turnYaw;
  p.pitch = clamp(p.pitch + input.turnPitch, -0.78, 0.72);

  if (input.crouchTogglePressed) {
    p.crouching = !p.crouching;
  }
  const targetEyeY = p.crouching ? CROUCH_EYE_Y : STAND_EYE_Y;
  p.eyeY += (targetEyeY - p.eyeY) * Math.min(1, dt * 11);

  // 2. 水平移动 + 墙体/门板滑动碰撞
  const fwdX = -Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw);
  const rightZ = -Math.sin(p.yaw);

  let moveX = fwdX * input.forward + rightX * input.strafe;
  let moveZ = fwdZ * input.forward + rightZ * input.strafe;
  const mag = Math.hypot(moveX, moveZ);
  if (mag > 1) {
    moveX /= mag;
    moveZ /= mag;
  }
  p.sprinting = Boolean(input.sprintHeld && !p.crouching && mag > 0.01);
  const maxSpd = p.crouching ? CROUCH_SPEED : p.sprinting ? SPRINT_SPEED : WALK_SPEED;
  p.movingSpeed = mag > 0.01 ? maxSpd * Math.min(1, mag) : 0;

  if (mag > 0.01) {
    const resolved = resolvePlayerMovement(
      p.x + moveX * maxSpd * dt,
      p.z + moveZ * maxSpd * dt,
      PLAYER_RADIUS,
      state.doors,
      undefined,
      { fires: state.fires, interactables: state.interactables }
    );
    p.x = resolved.x;
    p.z = resolved.z;
  }
  p.floorY = getFloorElevation(p.x);
  if (!state.leftDormRoom && p.z < 2.0) state.leftDormRoom = true;

  // 2.4 靠近 403 拍门处时自动触发真实隔门求救人声（只播一次，强临场代入感！）
  if (
    !state.neighborPleaPlayed &&
    !state.neighborWarned &&
    state.interactables.some((it) => it.kind === 'neighbor_403' && !it.used) &&
    p.z < 2.0 &&
    p.x > 6.5 &&
    p.x < 16.0
  ) {
    state.neighborPleaPlayed = true;
    events.push({ type: 'neighbor_plea', x: 12.8, y: 1.4, z: 1.9, label: '403 隔门呼救！' });
  }

  // 2.5 活体 3D AI 室友协作执行分工任务 / 跟随（带严格防穿身分离距 >= 0.92m）与情感角色语音！
  if (state.companion.active) {
    const c = state.companion;
    const dormDoorRef = state.doors.find((d) => d.role === 'dorm');
    c.crouching = p.crouching || c.z < 2.2;

    if (c.task !== 'follow' && c.task !== 'stay_safe') {
      const target = getCompanionTaskTarget(state, c.task);
      if (!target || target.alreadyDone) {
        c.task = 'follow';
        c.taskLabel = null;
      } else {
        // 跨房间路径点：402 (z > 2.2) 与走廊 (z <= 2.2) 之间先走门口 (0, 2.2)
        const cInDorm = c.z > 2.2;
        const tInDorm = target.z > 2.2;
        let wpX = target.x;
        let wpZ = target.z;
        if (cInDorm !== tInDorm) {
          if (dormDoorRef && !dormDoorRef.isOpen) {
            if (dormDoorRef.isHot || dormDoorRef.sealedWithWetTowel) {
              c.callout = '室友林远：“402 门不能开！我先留在屋里跟你一起固守！”';
              c.calloutTtl = 3.6;
              c.task = 'follow';
              c.taskLabel = null;
            } else if (Math.hypot(c.x - dormDoorRef.x, c.z - dormDoorRef.z) < 1.35) {
              dormDoorRef.isOpen = true;
            }
          }
          wpX = 0;
          wpZ = tInDorm ? 2.85 : 1.55;
        }

        if (c.task !== 'follow') {
          const tdx = wpX - c.x;
          const tdz = wpZ - c.z;
          const tDist = Math.hypot(tdx, tdz);
          const goalDist = Math.hypot(target.x - c.x, target.z - c.z);

          // 绝不让室友撞进熊熊大火
          const blockedByFire = state.fires.some(
            (f) => f.intensity > 0.2 && Math.hypot(c.x + (tdx / Math.max(0.01, tDist)) * 0.6 - f.x, c.z - f.z) < 1.85
          );
          if (blockedByFire) {
            c.callout = '室友林远：“前面火太大过不去！我先退回你身边！”';
            c.calloutTtl = 3.6;
            c.task = 'follow';
            c.taskLabel = null;
          } else if (goalDist < 1.25 && cInDorm === tInDorm) {
            executeCompanionTaskArrival(state, c.task, events);
          } else if (tDist > 0.08) {
            const spd = 4.35;
            const nx = c.x + (tdx / tDist) * spd * dt;
            const nz = c.z + (tdz / tDist) * spd * dt;
            const res = resolvePlayerMovement(nx, nz, PLAYER_RADIUS, state.doors, undefined, {
              fires: state.fires,
              interactables: state.interactables,
            });
            c.x = res.x;
            c.z = res.z;
            c.yaw = Math.atan2(-tdx, -tdz);
          }
        }
      }
    } else if (c.task === 'follow') {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.65) {
        const spd = Math.min(4.85, dist * 2.35);
        const nx = c.x + (dx / dist) * spd * dt;
        const nz = c.z + (dz / dist) * spd * dt;
        const res = resolvePlayerMovement(nx, nz, PLAYER_RADIUS, state.doors, undefined, {
          fires: state.fires,
          interactables: state.interactables,
        });
        c.x = res.x;
        c.z = res.z;
        c.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z));
      }
    } else {
      // stay_safe：原地低姿朝向玩家戒备
      c.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z));
    }

    // 无论处于跟随还是分工模式，始终保持玩家与室友物理分离（100% 杜绝穿身穿模）
    const sepDx = p.x - c.x;
    const sepDz = p.z - c.z;
    const sepDist = Math.hypot(sepDx, sepDz);
    if (sepDist < 0.92) {
      const nxDir = sepDist > 0.001 ? sepDx / sepDist : 1;
      const nzDir = sepDist > 0.001 ? sepDz / sepDist : 0;
      const push = 0.92 - sepDist;
      const cRes = resolvePlayerMovement(
        c.x - nxDir * push,
        c.z - nzDir * push,
        PLAYER_RADIUS,
        state.doors,
        undefined,
        { fires: state.fires, interactables: state.interactables }
      );
      c.x = cRes.x;
      c.z = cRes.z;

      const dx2 = p.x - c.x;
      const dz2 = p.z - c.z;
      const dist2 = Math.hypot(dx2, dz2);
      if (dist2 < 0.9) {
        const pDirX = dist2 > 0.001 ? dx2 / dist2 : nxDir;
        const pDirZ = dist2 > 0.001 ? dz2 / dist2 : nzDir;
        const pPush = 0.9 - dist2;
        const pRes = resolvePlayerMovement(
          p.x + pDirX * pPush,
          p.z + pDirZ * pPush,
          PLAYER_RADIUS,
          state.doors,
          undefined,
          { fires: state.fires, interactables: state.interactables }
        );
        p.x = pRes.x;
        p.z = pRes.z;
      }
    }

    // 2.55 关键分岔口「AI 慌乱舍友突发冲动」（每局最多 1 次，触发以教代学劝阻！）
    if (!state.roommateCrisisTriggered && !state.enteredStairwell) {
      let triggeredCrisis: RoommateCrisisType | null = null;
      if (dormDoorRef?.tested && dormDoorRef.isHot && p.z > 3.6 && !dormDoorRef.sealedWithWetTowel) {
        triggeredCrisis = 'jump_balcony';
      } else if (
        p.z < 1.9 &&
        p.x > 3.2 &&
        p.x < 13.5 &&
        !state.breakerCut &&
        state.fires.some((f) => f.electrical && f.intensity > 0.2) &&
        state.interactables.some((i) => i.kind === 'water_bucket' && !i.used)
      ) {
        triggeredCrisis = 'water_electric';
      } else if (p.z < 1.85 && Math.abs(p.x) < 2.0 && state.elapsedSec > 8) {
        triggeredCrisis = 'elevator';
      }

      if (triggeredCrisis) {
        state.roommateCrisisTriggered = true;
        state.activeRoommateCrisis = triggeredCrisis;
        events.push({
          type: 'roommate_crisis_prompt',
          x: c.x,
          y: 1.2,
          z: c.z,
          label: triggeredCrisis,
        });
      }
    }

    // 走出 402 寝室进入走廊（z < 2.15）后：立刻清掉过时的室内“去湿毛巾/测402门温”台词，杜绝剧情出戏！
    if (p.z < 2.15) {
      if (
        c.callout &&
        (c.callout.includes('洗手台') || c.callout.includes('402 门温') || c.callout.includes('快去湿毛巾'))
      ) {
        c.callout = null;
        c.calloutTtl = 0;
      }
      if (state.toast && state.toast.subtext?.includes('洗手台')) {
        state.toast = null;
      }
      if (!state.roommateCorridorChecked) {
        state.roommateCorridorChecked = true;
        if (!p.hasWetTowel && !p.crouching) {
          pushCompanionCallout(state, '室友：“已经出走廊了，咱们没带湿毛巾，千万弯腰压低身子贴墙走！”', 3.6);
          events.push({ type: 'roommate_corridor_notowel', x: c.x, y: 1.1, z: c.z, label: '室友提醒低姿避烟' });
        }
      }
    }

    if (state.enteredStairwell && !state.roommateStairwellVoiced) {
      state.roommateStairwellVoiced = true;
      pushCompanionCallout(state, '室友：“进防烟楼梯间了！拉紧扶手，一口气冲到 1F 安全门！”', 3.6, true);
      events.push({ type: 'roommate_stairwell_cue', x: c.x, y: 1.1, z: c.z, label: '室友提醒冲下楼梯' });
    } else if (!state.roommateCriticalO2Warned && p.oxygen <= 34) {
      state.roommateCriticalO2Warned = true;
      pushCompanionCallout(state, '室友：“坚持住！！快缺氧昏迷了！顺着贴地绿色安全出口灯冲出去！”', 4.2, true);
      events.push({ type: 'roommate_low_o2_critical', x: c.x, y: 1.1, z: c.z, label: '室友重度缺氧急呼' });
    } else if (!state.roommateLowO2Warned && p.oxygen <= 62) {
      state.roommateLowO2Warned = true;
      pushCompanionCallout(
        state,
        p.crouching
          ? '室友：“咳咳！浓烟太呛血氧掉得好快！别猛跑喘气，稳住低姿快撤！”'
          : '室友：“咳咳！烟太毒血氧掉得好快！赶紧弯腰贴地走！”',
        3.8,
        true
      );
      events.push({ type: 'roommate_low_o2_warn', x: c.x, y: 1.1, z: c.z, label: '室友提醒浓烟缺氧' });
    } else if (p.inSmoke && !p.crouching && !state.roommateCrouchVoiced) {
      state.roommateCrouchVoiced = true;
      pushCompanionCallout(state, '室友：“咳咳！上面全是黑烟，快弯腰压低身子贴地走！”', 3.4, true);
      events.push({ type: 'roommate_crouch_cue', x: c.x, y: 1.1, z: c.z, label: '室友催促弯腰' });
    } else if (
      !state.breakerCut &&
      !state.roommateBreakerVoiced &&
      p.z < 2.0 &&
      p.x > 5.0 &&
      p.x < 14.0 &&
      state.fires.some((f) => f.electrical && f.intensity > 0.2)
    ) {
      state.roommateBreakerVoiced = true;
      pushCompanionCallout(state, '室友林远：“走廊那盆水能不能直接泼电瓶啊？！还是先拉墙上那个电闸？！”', 3.8);
      events.push({ type: 'roommate_breaker_cue', x: c.x, y: 1.1, z: c.z, label: '室友慌乱提议' });
    } else if (!state.neighborWarned && p.z < 2.0 && p.x > 8.5 && p.x < 15.0) {
      pushCompanionCallout(state, '室友：“听见没？403 里面在拍门求救！”', 3.0);
    }
  }

  // 2.6 动态走廊突发险情：头顶灯具受热爆裂坠落预警（走位躲避增加走廊互动张力！）
  if (
    !state.fallingHazard &&
    state.activeWinGoal === 'reach_exit' &&
    p.z < 1.8 &&
    Math.abs(p.x) > 2.2 &&
    Math.abs(p.x) < 18.0
  ) {
    const dir = p.x >= 0 ? 1 : -1;
    let hx = clamp(p.x + dir * 2.8, -21.5, 21.5);
    // 避开直接叠加在明火正中
    for (const f of state.fires) {
      if (Math.abs(hx - f.x) < 2.4) {
        hx = clamp(p.x - dir * 1.6, -21.5, 21.5);
      }
    }
    state.fallingHazard = {
      id: 'ceiling_fixture_drop',
      x: Number(hx.toFixed(2)),
      z: clamp(p.z, -1.3, 1.1),
      radius: 1.15,
      phase: 'warning',
      timerSec: 1.9,
    };
    pushToast(state, '⚠ 头顶走廊灯罩受热爆裂！注意脚下红圈错步躲避！', 'amber', '1.9 秒后坠落灼热碎片', 2.4);
    events.push({ type: 'ceiling_warn', x: hx, y: 2.9, z: state.fallingHazard.z, label: '灯罩坠落预警' });
  } else if (state.fallingHazard) {
    const hz = state.fallingHazard;
    hz.timerSec = Math.max(0, hz.timerSec - dt);
    if (hz.phase === 'warning' && hz.timerSec <= 0) {
      hz.phase = 'impacted';
      hz.timerSec = 2.4;
      events.push({ type: 'ceiling_fall', x: hz.x, y: 0.2, z: hz.z, label: '灼热灯罩坠落' });
      const dHaz = Math.hypot(p.x - hz.x, p.z - hz.z);
      if (dHaz < hz.radius) {
        p.health = Math.max(0, p.health - CEILING_DEBRIS_DAMAGE);
        pushToast(state, `被坠落灼热灯罩擦伤 -${CEILING_DEBRIS_DAMAGE} HP！`, 'rose', '穿烟时注意听头顶异响并贴墙错步！', 2.8);
      } else {
        recordDecision(state, {
          id: 'dodged_ceiling_debris',
          good: true,
          title: '听声错步避开坠落的灼热走廊灯罩',
          detail: '走廊高温下顶棚灯具易爆裂坠落，及时错步避开了落点。',
        });
      }
    }
  }

  // 3. 门板平滑开启 / 关闭动画
  for (const d of state.doors) {
    if (d.isOpen && d.openProgress < 1) {
      d.openProgress = Math.min(1, d.openProgress + dt * 3.2);
    } else if (!d.isOpen && d.openProgress > 0) {
      d.openProgress = Math.max(0, d.openProgress - dt * 3.6);
    }
  }

  // 4. 真实分层浓烟下沉物理
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const inDormRoom = p.z > 2.25;
  const sealedProtection = Boolean(inDormRoom && dormDoor && dormDoor.sealedWithWetTowel && !dormDoor.isOpen);

  let activeFireSum = 0;
  for (const f of state.fires) {
    if (f.intensity > 0.05) activeFireSum += f.intensity;
  }
  const fireSmokeBoost = 1 + Math.min(0.35, activeFireSum * 0.18);
  const doorCloseFactor = state.closedDoorBehind && !dormDoor?.isOpen ? CLOSED_DOOR_SMOKE_FACTOR : 1.0;
  const descentFactor = sealedProtection ? 0.08 : doorCloseFactor * fireSmokeBoost;
  state.smokeCeilingY = Math.max(MIN_SMOKE_Y, state.smokeCeilingY - cfg.smokeDescentRate * descentFactor * dt);

  const localSmokeCeiling =
    inDormRoom && !dormDoor?.isOpen
      ? sealedProtection
        ? 2.75
        : Math.min(2.55, state.smokeCeilingY + 0.52)
      : state.smokeCeilingY;

  const headDepthInSmoke = p.eyeY - localSmokeCeiling;
  p.inSmoke = headDepthInSmoke > -0.05;

  const targetExposure =
    p.inSmoke ? clamp(0.32 + Math.max(0, headDepthInSmoke) * 1.15, 0.25, 0.92) : inDormRoom ? 0.06 : 0.16;
  p.smokeExposure += (targetExposure - p.smokeExposure) * Math.min(1, dt * 6.5);

  const inHazardAir = !inDormRoom || Boolean(dormDoor?.isOpen) || !sealedProtection;
  if (inHazardAir && state.smokeCeilingY < 2.25) {
    state.smokeTicksTotal += 1;
    if (p.crouching) state.smokeTicksCrouched += 1;
  }

  const nearOpenBalcony = state.balconyWindowOpen && p.z > 7.6;
  // 刚抬头进烟时掉氧从 40% 逐步升到峰值（给新手 1–2 秒反应弯腰），持续站立吸烟才会迅速致命
  if (p.inSmoke && !p.crouching) {
    p.standSmokeSec = Math.min(SMOKE_STAND_RAMP_SEC, p.standSmokeSec + dt);
  } else {
    p.standSmokeSec = Math.max(0, p.standSmokeSec - dt * 2);
  }
  if (nearOpenBalcony && (!dormDoor?.isOpen || dormDoor.sealedWithWetTowel)) {
    p.oxygen = Math.min(MAX_OXYGEN, p.oxygen + CLEAN_AIR_O2_REGEN * dt);
  } else if (p.inSmoke) {
    const standRamp = 0.4 + 0.6 * (p.standSmokeSec / SMOKE_STAND_RAMP_SEC);
    const baseDrain = p.crouching ? SMOKE_O2_DRAIN_CROUCHING : SMOKE_O2_DRAIN_STANDING * standRamp;
    const sprintMult = p.sprinting ? SPRINT_SMOKE_O2_MULTIPLIER : 1.0;
    const towelFactor = p.hasWetTowel ? WET_TOWEL_SMOKE_REDUCTION : 1.0;
    p.oxygen = Math.max(0, p.oxygen - baseDrain * sprintMult * towelFactor * dt);
    if (!p.crouching && state.coughCooldown <= 0) {
      state.coughCooldown = 2.6;
      events.push({ type: 'cough', x: p.x, y: p.eyeY, z: p.z, label: '浓烟呛咳！快弯腰低姿贴地！' });
      if (!state.toast) {
        pushToast(
          state,
          p.sprinting ? '浓烟中疾跑喘息！血氧狂掉' : '浓烟呛咳！血氧骤降',
          'rose',
          '立刻弯腰低姿贴地，避开上方剧毒浓烟',
          2.6
        );
      }
    }
  } else if (!inDormRoom) {
    const lowDrain = SMOKE_O2_DRAIN_CROUCHING * (p.hasWetTowel ? WET_TOWEL_SMOKE_REDUCTION : 1.0);
    p.oxygen = Math.max(0, p.oxygen - lowDrain * dt);
  }

  // 4.5 渐进压力：150s 后烟气持续加浓（封好门缝的房间与阳台新鲜空气处除外）
  const lateSec = state.elapsedSec - LATE_PRESSURE_START_SEC;
  if (lateSec > 0) {
    const shelteredWell = sealedProtection || (nearOpenBalcony && !dormDoor?.isOpen);
    if (!shelteredWell) {
      p.oxygen = Math.max(0, p.oxygen - LATE_PRESSURE_DRAIN_RAMP * lateSec * dt);
    }
    if (!state.latePressureWarned) {
      state.latePressureWarned = true;
      pushToast(state, '烟气越来越浓，留在原地会越来越危险', 'rose', '尽快撤离，或关门封缝、报警后到阳台待援', 4.2);
      events.push({ type: 'late_pressure', x: p.x, y: p.eyeY, z: p.z, label: '烟气加浓' });
    }
  }

  // 5. 明火高温灼伤、带电火源加速复燃 & 干粉灭火器瞄准压制
  p.spraying = Boolean(p.hasExtinguisher && input.sprayHeld && p.extinguisherAmmo > 0);
  if (p.spraying) {
    p.extinguisherAmmo = Math.max(0, p.extinguisherAmmo - EXTINGUISHER_DRAIN_PER_SEC * dt);
  }

  let bestAimed: AimedFireInfo | null = null;
  let nearestFireDist = 99;

  for (const fire of state.fires) {
    if (fire.intensity <= 0) continue;

    const dx = fire.x - p.x;
    const dz = fire.z - p.z;
    const dist = Math.hypot(dx, dz);
    nearestFireDist = Math.min(nearestFireDist, dist);

    const dot = dist > 0.01 ? (dx * fwdX + dz * fwdZ) / dist : 1;
    const inRange = dist <= EXTINGUISHER_RANGE && dot >= EXTINGUISHER_CONE_COS;
    const electricalLive = Boolean(fire.electrical && !state.breakerCut);
    let beingSuppressed = false;

    if (p.spraying && fire.extinguishable && !fire.outOfControl && inRange) {
      beingSuppressed = true;
      // 切断电源后干粉压制效率更高
      const suppressBonus = fire.electrical && state.breakerCut ? 1.18 : 1.0;
      fire.intensity = Math.max(0, fire.intensity - FIRE_SUPPRESS_RATE * suppressBonus * dt);
      if (fire.intensity === 0) {
        fire.baseline = 0;
        state.firesExtinguished += 1;
        recordDecision(state, {
          id: `ext_${fire.id}`,
          good: true,
          title: `趁火小扑灭「${fire.label}」`,
          detail: state.breakerCut
            ? '火势尚小时先断电，再用干粉对准火焰根部扫射，扑灭后通道打通。'
            : '火势尚小时用干粉对准火焰根部持续扫射扑灭（带电火更稳妥的做法是先断电）。',
          x: fire.x,
          z: fire.z,
        });
        pushToast(state, '明火已扑灭！通道打通', 'emerald', '锂电池可能复燃，别逗留，低姿走安全楼梯', 3.2);
        events.push({ type: 'fire_extinguished', x: fire.x, y: 0.6, z: fire.z, label: '明火扑灭' });
      }
    } else if (p.spraying && fire.extinguishable && fire.outOfControl && inRange) {
      // 对失控大火持续喷射 = 恋战：浪费逃生时间
      state.futileSpraySec += dt;
      if (state.futileSpraySec >= FUTILE_SPRAY_SEC) {
        recordDecision(state, {
          id: 'futile_firefight',
          good: false,
          title: '火势已失控仍在恋战扑救',
          detail: '一具灭火器只够扑灭初起小火。火势变大后应立即撤离或退回房间关门封缝、报警待援。',
          x: fire.x,
          z: fire.z,
        });
        if (state.tick % 90 === 0) {
          pushToast(state, '火太大了，灭火器已经没用！', 'rose', '大火快逃：改走另一侧楼梯，或退回 402 关门封缝待援', 3.0);
        }
      }
    } else if (fire.intensity > 0.05) {
      // 自然增长：火势随时间变大（断电后明显放缓）；被压下的余火会复燃回到当前火势
      if (!fire.outOfControl) {
        fire.baseline = Math.min(1, fire.baseline + fireGrowthRate(state, fire) * dt);
      }
      const target = fire.outOfControl ? 1.0 : fire.baseline;
      if (fire.intensity < target) {
        const regrow = Math.max(
          electricalLive ? ELECTRICAL_LIVE_REGROW_RATE : FIRE_REGROW_RATE,
          fire.outOfControl ? 0.08 : 0
        );
        fire.intensity = Math.min(target, fire.intensity + regrow * dt);
      }
    }

    // 火势超过可控上限 → 失控（灭火器无效）
    if (fire.extinguishable && !fire.outOfControl && fire.intensity >= FIRE_CONTROL_LIMIT) {
      fire.outOfControl = true;
      fire.baseline = 1.0;
      pushToast(
        state,
        `火势已失控：${fire.label}`,
        'rose',
        '灭火器扑不灭了！改走另一侧楼梯，或退回 402 关门封缝、报警待援',
        4.6
      );
      events.push({ type: 'fire_out_of_control', x: fire.x, y: 0.8, z: fire.z, label: '火势失控' });
    }

    if (fire.intensity > 0.01 && fire.extinguishable && dist < 8.0 && dot >= 0.72) {
      if (!bestAimed || dist < bestAimed.distance) {
        bestAimed = {
          id: fire.id,
          label: fire.label,
          intensity: fire.intensity,
          distance: dist,
          inRange,
          sprayingHit: beingSuppressed,
          electricalLive,
          outOfControl: fire.outOfControl,
        };
      }
    }

    if (fire.intensity > 0.12) {
      if (fire.radius >= 2.2 && fire.intensity > 0.3 && Math.abs(p.z - fire.z) < 2.4 && Math.abs(p.x - fire.x) < 1.45) {
        const pushDir = p.x >= fire.x ? 1 : -1;
        p.x = fire.x + pushDir * 1.48;
      }
      if (dist < Math.min(FIRE_PROXIMITY_RADIUS, fire.radius + 0.45)) {
        p.health = Math.max(0, p.health - FIRE_HEAT_DPS * fire.intensity * dt);
        if (state.tick % 20 === 0) {
          events.push({ type: 'burn', x: p.x, y: p.eyeY, z: p.z, label: '烈火灼伤！' });
          pushToast(
            state,
            '烈火封路不可硬闯！',
            'rose',
            fire.outOfControl
              ? '火已失控：改走另一侧楼梯，或退回 402 关门封缝待援'
              : '火小时可断电后用干粉扑灭；没把握就撤回、关门、报警',
            2.4
          );
        }
      }
    }
  }

  state.aimedFire = bestAimed;
  const targetHeat = nearestFireDist < 4.4 ? clamp((4.4 - nearestFireDist) / 2.6, 0, 1) : 0;
  p.heatExposure += (targetHeat - p.heatExposure) * Math.min(1, dt * 6);

  // 6. 上下文聚焦目标检测与交互（T 试门温 / F 主交互）
  state.focused = findFocusedTarget(state);

  if (state.focused && state.focused.type === 'door') {
    const door = state.doors.find((d) => d.id === state.focused!.id);
    if (door) {
      if (input.testDoorPressed && door.role !== 'elevator' && !door.isOpen) {
        handleTestDoor(state, door, events);
      } else if (input.interactPressed) {
        handleInteractDoor(state, door, events);
      }
    }
  } else if (state.focused && state.focused.type === 'interactable' && input.interactPressed) {
    const it = state.interactables.find((i) => i.id === state.focused!.id);
    if (it) {
      handleInteractObject(state, it.id, events);
    }
  }

  // 每 0.25s 采集一次真实轨迹与血氧遥测点（用于复盘档案平面图与 O2 曲线！）
  if (state.tick % 15 === 0) {
    appendTelemetryPoint(state);
  }

  // 7. 固守待援倒计时推进：已报警 + 402 门紧闭且湿毛巾封缝 + 在阳台开窗呼救（让消防员看到你）
  if (state.called119) {
    const sealed = Boolean(dormDoor?.sealedWithWetTowel && !dormDoor.isOpen);
    if (sealed && p.z > 6.0 && state.balconyWindowOpen) {
      state.rescueTimerSec = Math.max(0, state.rescueTimerSec - dt);
      if (state.rescueTimerSec <= 0) {
        state.activeWinGoal = 'shelter_rescue';
        state.finished = true;
        state.survived = true;
        recordDecision(state, {
          id: 'shelter_success',
          good: true,
          title: '关门封缝、报警后在阳台呼救，等到消防救援',
          detail: '紧闭房门并用湿毛巾封堵门缝阻烟，在阳台挥手电示意位置，坚持到消防云梯抵达。',
        });
        appendTelemetryPoint(state);
        events.push({ type: 'rescue_win', x: p.x, y: p.eyeY, z: p.z, label: '消防云梯抵达！' });
        return state;
      }
    } else if (sealed && p.z > 6.0 && !state.balconyWindowOpen && state.tick % 240 === 0) {
      pushToast(state, '推开阳台窗呼救，让消防员看到你', 'cyan', '阳台空气更新鲜，也便于云梯定位', 3.0);
    }
  }

  // 8. 疏散逃生两阶段判定：跨入 4F 防烟楼梯间 → 沿 3D 混凝土阶梯下行冲破 1F 推杆逃生门！
  if (state.activeWinGoal === 'reach_exit') {
    if (!state.enteredStairwell && Math.abs(p.x) >= STAIR_ENTER_X) {
      state.enteredStairwell = true;
      pushToast(
        state,
        '已进入防烟疏散楼梯间！快步下楼！',
        'emerald',
        '顺阶梯直行冲破 1F 绿色推杆逃生门即可撤至室外安全区！',
        3.6
      );
      events.push({ type: 'stairwell_enter', x: p.x, y: p.eyeY, z: p.z, label: '进入防烟楼梯间' });
    }
    if (Math.abs(p.x) >= ESCAPE_WIN_X) {
      state.finished = true;
      state.survived = true;
      if (state.smokeTicksTotal > 60 && state.smokeTicksCrouched / state.smokeTicksTotal >= 0.55) {
        recordDecision(state, {
          id: 'good_low_crawl',
          good: true,
          title: '浓烟段坚持弯腰低姿撤离',
          detail: '保持 0.78m 贴地视线穿行浓烟，避开了顶棚高浓度一氧化碳层。',
        });
      }
      appendTelemetryPoint(state);
      events.push({ type: 'escape_win', x: p.x, y: p.floorY + p.eyeY, z: p.z, label: '冲出 1F 安全出口！' });
      return state;
    }
  }

  // 9. 失败判定
  if (p.oxygen <= 0) {
    state.finished = true;
    state.survived = false;
    state.failReason = '吸入过量有毒浓烟导致窒息昏迷';
    appendTelemetryPoint(state);
    events.push({ type: 'fail_asphyxia', x: p.x, y: p.eyeY, z: p.z, label: '浓烟窒息昏迷' });
  } else if (p.health <= 0) {
    state.finished = true;
    state.survived = false;
    state.failReason =
      state.waterShocked > 0
        ? '带电火源泼水触电及高温灼伤'
        : '遭遇严重火场热辐射与轰燃灼伤';
    appendTelemetryPoint(state);
    events.push({ type: 'fail_burn', x: p.x, y: p.eyeY, z: p.z, label: '重度伤亡' });
  } else if (state.remainingSec <= 0) {
    state.finished = true;
    state.survived = false;
    state.failReason = '迟迟没有撤离也没有封门待援，火势全面蔓延';
    appendTelemetryPoint(state);
    events.push({ type: 'fail_timeout', x: p.x, y: p.eyeY, z: p.z, label: '逃生超时' });
  }

  return state;
}

function handleTestDoor(state: SimState, door: DoorState, events: SimEvent[]): void {
  const p = state.player;
  const firstTest = !door.tested;
  door.tested = true;
  if (firstTest) state.doorsTestedCount += 1;

  p.handActionTimer = 0.85;
  if (door.isHot) {
    p.handActionType = 'test_hot';
    if (firstTest) state.hotDoorsAvoided += 1;
    recordDecision(state, {
      id: `test_hot_${door.id}`,
      good: true,
      title: `手背试出「${door.label}」门把手烫手`,
      detail: '门把手和门上部发烫说明门后已有大火，开门会让火焰和高温烟气扑出来。',
      x: door.x,
      z: door.z,
    });
    const advice =
      door.role === 'dorm'
        ? '千万别开门：湿毛巾封堵门缝，报警后到阳台呼救'
        : '这一侧已被大火封死，立刻转另一侧楼梯';
    pushToast(state, '门把手烫手！门后有大火', 'rose', advice, 4.4);
    events.push({ type: 'door_test_hot', x: door.x, y: 1.2, z: door.z, label: '门体滚烫危险！' });
  } else {
    p.handActionType = 'test_cool';
    recordDecision(state, {
      id: `test_cool_${door.id}`,
      good: true,
      title: `推门前手背试「${door.label}」门把手`,
      detail: '确认门把手和门上部不烫后再开门，开门时侧身、慢开。',
      x: door.x,
      z: door.z,
    });
    const sub = door.blockedByClutter
      ? '门不烫，但门后似乎堆满杂物'
      : '门不烫，可以开门 · 出门后弯腰低姿前行';
    pushToast(state, '门把手不烫', 'emerald', sub, 3.0);
    events.push({ type: 'door_test_cool', x: door.x, y: 1.2, z: door.z, label: '门温正常安全' });
  }
}

function sealDormDoor(state: SimState, door: DoorState, events: SimEvent[]): void {
  const p = state.player;
  if (!p.hasWetTowel) {
    pushToast(state, '需要先浸湿毛巾再封堵门缝', 'amber', '去东墙洗手台按 F 浸湿毛巾', 3.0);
    return;
  }
  door.sealedWithWetTowel = true;
  state.activeWinGoal = 'shelter_rescue';
  p.handActionTimer = 0.85;
  p.handActionType = 'seal';
  recordDecision(state, {
    id: 'seal_door_gap',
    good: true,
    title: '关紧 402 房门并用湿毛巾封堵门缝',
    detail: '阻挡走廊烟气从门缝渗入，保住室内可呼吸的空气等待救援。',
    x: door.x,
    z: door.z,
  });
  pushToast(
    state,
    '门缝封堵完成！',
    'emerald',
    state.called119 ? '去阳台开窗呼救、挥手电示意位置' : '按 G 拨打 119 报清位置，再去阳台呼救',
    4.2
  );
  events.push({ type: 'door_seal', x: door.x, y: 0.4, z: door.z, label: '门缝封堵完成' });
}

function handleInteractDoor(state: SimState, door: DoorState, events: SimEvent[]): void {
  const p = state.player;

  if (door.role === 'dorm' && door.isOpen) {
    door.isOpen = false;
    p.handActionTimer = 0.55;
    p.handActionType = 'seal';
    if (p.z < door.z - 0.35 && !state.closedDoorBehind) {
      state.closedDoorBehind = true;
      recordDecision(state, {
        id: 'close_door_behind',
        good: true,
        title: '出廊后随手带回关闭 402 房门',
        detail: '关门能阻挡烟火蔓延进房间，也减缓走廊烟气扩散。',
        x: door.x,
        z: door.z,
      });
      pushToast(state, '已随手关门阻烟，烟雾下压减缓', 'emerald', '沿贴地绿灯撤离', 3.0);
    } else if (p.z > door.z + 0.35 && state.leftDormRoom) {
      // 出过走廊又退回室内关门：选择固守待援
      state.retreatedInside = true;
      recordDecision(state, {
        id: 'retreat_inside',
        good: true,
        title: '走廊无法通行，退回 402 关紧房门',
        detail: '撤离路线被封时，退回房间关门阻烟是正确选择，接下来封门缝、报警、到阳台呼救。',
        x: door.x,
        z: door.z,
      });
      pushToast(
        state,
        '已退回 402 关紧房门',
        'cyan',
        p.hasWetTowel ? '再按 F 用湿毛巾封堵门缝' : '去洗手台浸湿毛巾，回来封堵门缝',
        3.6
      );
    } else {
      pushToast(state, '已关闭 402 宿舍门', 'cyan', undefined, 2.0);
    }
    events.push({ type: 'door_close', x: door.x, y: 1.2, z: door.z, label: '随手关门阻烟' });
    return;
  }

  if (door.role === 'dorm' && door.sealedWithWetTowel) {
    pushToast(state, '门缝已封堵，不要再开门', 'cyan', state.called119 ? '去阳台呼救' : '按 G 拨打 119', 2.4);
    return;
  }

  if (canSealDormFromInside(state, door)) {
    sealDormDoor(state, door, events);
    return;
  }

  if (door.role === 'elevator') {
    state.elevatorTrapped += 1;
    p.oxygen = Math.max(0, p.oxygen - ELEVATOR_TRAP_O2_PENALTY);
    state.remainingSec = Math.max(5, state.remainingSec - ELEVATOR_TRAP_TIME_PENALTY);
    recordDecision(state, {
      id: 'fatal_elevator',
      good: false,
      fatal: true,
      title: '致命失误：火场试图乘坐电梯',
      detail: '电梯断电卡死且竖井烟囱效应倒灌毒烟，耽误 15s 并损失大量血氧。',
      x: door.x,
      z: door.z,
    });
    pushToast(
      state,
      '电梯断电卡死并倒灌浓烟！',
      'rose',
      `扣氧 -${ELEVATOR_TRAP_O2_PENALTY}% · 耽误 ${ELEVATOR_TRAP_TIME_PENALTY}s，快找绿色疏散楼梯`,
      4.4
    );
    events.push({ type: 'elevator_trap', x: door.x, y: 1.4, z: door.z, label: '误乘火场电梯！' });
    return;
  }

  if (door.blockedByClutter) {
    door.tested = true;
    recordDecision(state, {
      id: `blocked_${door.id}`,
      good: true,
      title: '发现西侧楼梯门被杂物堵死，立即折返',
      detail: '楼道堆物堵塞安全出口是严重隐患：此路不通，改走另一侧或退回房间待援。',
      x: door.x,
      z: door.z,
    });
    pushToast(
      state,
      '西楼梯门被杂物堵死推不开！',
      'amber',
      anyFireOutOfControl(state) ? '火已失控：退回 402 关门封缝、报警待援' : '火小可断电扑灭再走东梯；没把握就退回 402 待援',
      4.2
    );
    events.push({ type: 'door_blocked', x: door.x, y: 1.2, z: door.z, label: '通道被杂物锁堵' });
    return;
  }

  if (door.tested && door.isHot) {
    pushToast(state, '门把手烫手，门后有大火，严禁推开', 'rose', '转向另一侧安全楼梯', 3.0);
    return;
  }

  if (door.isHot && !door.tested) {
    door.tested = true;
    state.backdraftTriggered += 1;
    p.health = Math.max(0, p.health - BACKDRAFT_HEALTH_DAMAGE);
    p.oxygen = Math.max(0, p.oxygen - BACKDRAFT_O2_DAMAGE);
    recordDecision(state, {
      id: `fatal_backdraft_${door.id}`,
      good: false,
      fatal: true,
      title: `致命失误：没试门就推开「${door.label}」`,
      detail: '门后是大火，开门瞬间大量空气涌入，火焰和高温烟气猛扑出来造成严重灼伤。',
      x: door.x,
      z: door.z,
    });
    pushToast(state, '火焰从门后猛扑而出！', 'rose', '以后开任何门前，先用手背试门把手和门上部', 4.6);
    events.push({ type: 'backdraft', x: door.x, y: 1.4, z: door.z, label: '轰燃爆燃！' });
    return;
  }

  if (!door.tested) {
    recordDecision(state, {
      id: `untested_open_${door.id}`,
      good: false,
      title: `未试门温直接推开「${door.label}」`,
      detail: '本次侥幸门外未达轰燃温度，真实火场切忌省去试温步骤。',
      x: door.x,
      z: door.z,
    });
  }
  door.isOpen = true;
  pushToast(
    state,
    `已推开 ${door.label}`,
    'cyan',
    door.role === 'dorm' ? '保持弯腰低姿前进，出廊后记得回身随手关门阻烟' : '跨入安全疏散楼梯',
    2.8
  );
  events.push({ type: 'door_open', x: door.x, y: 1.2, z: door.z, label: `打开 ${door.label}` });
}

function handleInteractObject(state: SimState, id: string, events: SimEvent[]): void {
  const it = state.interactables.find((x) => x.id === id);
  if (!it) return;
  const p = state.player;

  if (it.kind === 'roommate') {
    it.used = true;
    state.roommateWoken = true;
    state.companion.active = true;
    state.companion.x = -1.95;
    state.companion.z = 5.4;
    const dormDoor = state.doors.find((d) => d.role === 'dorm');
    const doorKnownHot = Boolean(dormDoor?.tested && dormDoor.isHot);
    p.handActionTimer = 0.7;
    p.handActionType = 'wave';
    recordDecision(state, {
      id: 'wake_roommate',
      good: true,
      title: '摇醒 402 下铺室友结伴撤离',
      detail: '避免室友在熟睡中吸入 CO 昏迷，室友已起身低姿紧随行动。',
      x: it.x,
      z: it.z,
    });
    if (doorKnownHot) {
      state.companion.callout = '室友：“门外烧红了？！千万别开门硬冲，快湿布封门缝去阳台打 119！”';
      state.companion.calloutTtl = 4.0;
      pushToast(
        state,
        '下铺室友已起身！',
        'emerald',
        p.hasWetTowel ? '快用湿毛巾封堵 402 门缝并去南阳台呼救 119' : '先去东墙洗手台湿毛巾再封堵门缝',
        3.4
      );
      events.push({ type: 'wake_roommate_hot', x: it.x, y: it.y, z: it.z, label: '叫醒熟睡室友' });
    } else if (p.hasWetTowel) {
      state.companion.callout = '室友：“你已经浸湿毛巾了！太稳了，快用手背试一下 402 门温，咱们马上撤！”';
      state.companion.calloutTtl = 3.6;
      pushToast(state, '下铺室友已起身跟随你撤离！', 'emerald', '去 402 门前手背试温，确认安全后弯腰低姿出廊', 3.4);
      events.push({ type: 'wake_roommate_ready', x: it.x, y: it.y, z: it.z, label: '叫醒熟睡室友' });
    } else {
      state.companion.callout = '室友：“我起来了！快去东墙洗手台浸湿毛巾，我紧跟着你！”';
      state.companion.calloutTtl = 3.8;
      pushToast(state, '下铺室友已起身跟随你撤离！', 'emerald', '先去东墙洗手台浸湿毛巾，再用手背试 402 门温', 3.4);
      events.push({ type: 'wake_roommate', x: it.x, y: it.y, z: it.z, label: '叫醒熟睡室友' });
    }
    return;
  }

  if (it.kind === 'neighbor_403') {
    it.used = true;
    state.neighborWarned = true;
    p.handActionTimer = 0.7;
    p.handActionType = 'wave';
    const eastActive = state.fires.some((f) => f.x > 3 && f.intensity > 0.15);
    recordDecision(state, {
      id: 'warn_neighbor_403',
      good: true,
      title: eastActive ? '隔门稳住 403 室友，劝阻盲目冲进火海' : '通知 403 室友沿已清障通道低姿撤离',
      detail: eastActive
        ? '走廊明火未灭，大喊指挥 403 湿布封门缝去阳台打 119，保住隔壁整寝安全。'
        : '明火已扑灭，敲门指引 403 室友湿巾弯腰沿东安全楼梯疏散。',
      x: it.x,
      z: it.z,
    });
    pushToast(
      state,
      eastActive ? '已隔门拦住 403！“好！我们马上封门缝去阳台！”' : '已通知 403 撤离！“马上捂湿毛巾跟上！”',
      'emerald',
      undefined,
      3.4
    );
    events.push({ type: 'neighbor_warned', x: it.x, y: it.y, z: it.z, label: '驰援隔壁 403' });
    return;
  }

  if (it.kind === 'breaker_box') {
    it.used = true;
    state.breakerCut = true;
    state.powerOut = true;
    p.flashlightOn = true;
    p.handActionTimer = 0.65;
    p.handActionType = 'seal';
    recordDecision(state, {
      id: 'cut_breaker',
      good: true,
      title: '拉断 4F 走廊配电箱总闸',
      detail: '切断违规充电电瓶的持续短路供电，大幅减缓复燃并消除泼水触电隐患。',
      x: it.x,
      z: it.z,
    });
    pushToast(state, '已拉断 4F 总电闸！电火花停止，手机手电已亮', 'emerald', '断电后火势增长变慢：趁火还小用干粉压制根部', 3.6);
    events.push({ type: 'breaker_cut', x: it.x, y: it.y, z: it.z, label: '切断配电总闸' });
    return;
  }

  if (it.kind === 'water_bucket') {
    it.used = true;
    const liveElectricalFire = state.fires.find((f) => f.electrical && f.intensity > 0.1 && !state.breakerCut);
    if (liveElectricalFire) {
      state.waterShocked += 1;
      p.health = Math.max(0, p.health - WATER_ELECTRICAL_SHOCK_DAMAGE);
      liveElectricalFire.intensity = 1.0;
      recordDecision(state, {
        id: 'fatal_water_electric',
        good: false,
        fatal: true,
        title: '致命误区：未断电直接泼水扑救带电电瓶火',
        detail: '水会导电，带电时泼水可能触电！电器起火要先断电；锂电池火势一旦变大，应立即撤离、报警。',
        x: it.x,
        z: it.z,
      });
      pushToast(
        state,
        `⚡ 触电爆闪 -${WATER_ELECTRICAL_SHOCK_DAMAGE} HP！带电起火严禁泼水！`,
        'rose',
        '必须先拉北墙配电总闸断电，再打开消防箱用干粉灭火器扑救！',
        4.8
      );
      events.push({ type: 'water_shock', x: it.x, y: it.y, z: it.z, label: '泼水灭带电火触电！' });
    } else {
      // 断电后用水降温锂电池是有效的（消防实验：持续大量水冷却最不易复燃），但一盆水远远不够
      const target = state.fires
        .filter((f) => f.intensity > 0.05 && !f.outOfControl && Math.hypot(f.x - p.x, f.z - p.z) < 6.5)
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (target) {
        target.intensity = Math.max(0.05, target.intensity - 0.3);
        target.baseline = Math.max(0.2, target.baseline - 0.12);
        recordDecision(state, {
          id: 'water_cool_after_cut',
          good: true,
          title: '断电后用水给电瓶降温',
          detail: '断电后用水冷却锂电池可以压低火势、减少复燃，但一盆水远远不够，需要继续压制或撤离。',
          x: it.x,
          z: it.z,
        });
        pushToast(state, '断电后用水降温：火势被压低了', 'cyan', '但一盆水不够，锂电池容易复燃——继续用灭火器压制；火势变大就撤离', 3.8);
      } else {
        pushToast(state, '水盆离火太远 / 火已失控，一盆水起不了作用', 'amber', '火势变大就立即撤离或退回封门待援', 3.4);
      }
    }
    return;
  }

  if (it.kind === 'sink_towel') {
    it.used = true;
    p.hasWetTowel = true;
    recordDecision(state, {
      id: 'wet_towel',
      good: true,
      title: '洗手台浸湿毛巾捂住口鼻',
      detail: '配合低姿行走过滤高温烟尘，降低呼吸道灼伤风险。',
      x: it.x,
      z: it.z,
    });
    const dormDoor = state.doors.find((d) => d.role === 'dorm');
    const doorKnownHot = Boolean(dormDoor?.tested && dormDoor.isHot);
    if (state.companion.active && state.companion.callout && state.companion.callout.includes('毛巾')) {
      state.companion.callout = doorKnownHot
        ? '室友：“毛巾浸湿了！快去封堵 402 门缝退守阳台！”'
        : '室友：“毛巾湿好了！去 402 门口先用手背试门温！”';
      state.companion.calloutTtl = 2.8;
    }
    pushToast(
      state,
      '已装备湿毛巾',
      'emerald',
      doorKnownHot ? '回 402 门前用湿毛巾封堵门缝' : '靠近 402 房门先用手背试门温',
      3.0
    );
    events.push({ type: 'wet_towel', x: it.x, y: it.y, z: it.z, label: '装备湿毛巾' });
    return;
  }

  if (it.kind === 'alarm_box') {
    it.used = true;
    state.alarmActive = true;
    recordDecision(state, {
      id: 'manual_alarm',
      good: true,
      title: '击碎玻璃拉响走廊手动报警器',
      detail: '触发全楼消防声光联动，为整栋宿舍争取撤离时间。',
      x: it.x,
      z: it.z,
    });
    pushToast(state, '全楼手动消防联动警报已拉响', 'emerald', undefined, 2.8);
    events.push({ type: 'alarm_pull', x: it.x, y: it.y, z: it.z, label: '触发手动火警' });
    return;
  }

  if (it.kind === 'extinguisher') {
    if (!it.cabinetOpened) {
      it.cabinetOpened = true;
      p.handActionTimer = 0.52;
      p.handActionType = 'seal';
      pushToast(
        state,
        '已拉开消防器材箱玻璃门！',
        'amber',
        '再次交互取出干粉灭火器并拔除黄色安全保险销（提·拔·握·压）',
        2.8
      );
      events.push({ type: 'cabinet_open', x: it.x, y: it.y, z: it.z, label: '打开消防箱门' });
      return;
    }

    it.used = true;
    p.hasExtinguisher = true;
    p.extinguisherAmmo = EXTINGUISHER_MAX_AMMO;
    recordDecision(state, {
      id: 'pickup_ext',
      good: true,
      title: '开箱取出干粉灭火器并拔除保险销',
      detail: '按「提·拔·握·压」规范打开消防箱锁扣、取出钢瓶并拉掉安全保险销。',
      x: it.x,
      z: it.z,
    });
    pushToast(
      state,
      '已取出干粉灭火器并拔除保险销！',
      'cyan',
      state.breakerCut ? '握紧喷管对准明火根部持续压射，防止余火复燃' : '先拉北墙配电总闸断电，再对准电瓶火根部持续扫射',
      3.4
    );
    events.push({ type: 'pickup_extinguisher', x: it.x, y: it.y, z: it.z, label: '取出并拔销就绪' });
    return;
  }

  if (it.kind === 'balcony_window') {
    // 阳台求救：第 1 次按 F 推开推拉窗；未报警时 F = 掏手机拨 119；已报警且封好门缝后 F = 挥手电引导救援
    const dormDoor = state.doors.find((d) => d.role === 'dorm');
    const sealed = Boolean(dormDoor && !dormDoor.isOpen && dormDoor.sealedWithWetTowel);
    if (!state.balconyWindowOpen) {
      state.balconyWindowOpen = true;
      p.handActionTimer = 0.6;
      p.handActionType = 'seal';
      pushToast(
        state,
        '已推开阳台推拉窗，新鲜空气涌入',
        'cyan',
        !state.called119
          ? '再按 F（或 G）掏手机拨打 119，报清楼栋房号'
          : sealed
            ? '挥手电 / 湿毛巾示意位置，等待消防救援'
            : '要在这里等救援：先关紧 402 门并用湿毛巾封堵门缝',
        3.4
      );
      events.push({ type: 'balcony_open', x: it.x, y: it.y, z: it.z, label: '推开阳台玻璃窗' });
      return;
    }

    if (!state.called119) {
      events.push({ type: 'phone_prompt', x: it.x, y: it.y, z: it.z, label: '拨打 119' });
      return;
    }

    if (!sealed) {
      pushToast(
        state,
        '已报警 · 但 402 门缝还没封堵',
        'amber',
        '烟会从门缝涌进来：关紧房门，用湿毛巾封堵门缝后再回阳台',
        3.8
      );
      return;
    }

    if (state.waveCooldownSec <= 0.05) {
      p.handActionTimer = 1.1;
      p.handActionType = 'wave';
      state.waveCooldownSec = RESCUE_WAVE_COOLDOWN_SEC;
      state.waveCount += 1;
      state.rescueTimerSec = Math.max(0.1, state.rescueTimerSec - RESCUE_WAVE_TIME_BONUS);
      if (state.waveCount === 1) {
        recordDecision(state, {
          id: 'wave_signal',
          good: true,
          title: '在阳台挥手电示意被困位置',
          detail: '夜间用手电或鲜艳衣物在窗口示意，能让消防员更快锁定被困房间。',
          x: it.x,
          z: it.z,
        });
      }
      pushToast(
        state,
        `挥手电示意成功！救援定位提前 ${RESCUE_WAVE_TIME_BONUS.toFixed(1)}s`,
        'emerald',
        `预计 ${Math.ceil(state.rescueTimerSec)} 秒抵达 · 切勿跳楼`,
        2.4
      );
      events.push({ type: 'wave_rescue', x: it.x, y: it.y, z: it.z, label: '灯光挥手引梯' });
    }
  }
}
