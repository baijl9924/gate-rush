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
  EXTINGUISHER_CONE_COS,
  EXTINGUISHER_DRAIN_PER_SEC,
  EXTINGUISHER_MAX_AMMO,
  EXTINGUISHER_RANGE,
  FIRE_HEAT_DPS,
  FIRE_PROXIMITY_RADIUS,
  FIRE_REGROW_RATE,
  FIRE_SUPPRESS_RATE,
  FIXED_DT,
  INTERACT_RANGE,
  MAX_HEALTH,
  MAX_OXYGEN,
  MIN_SMOKE_Y,
  PLAYER_RADIUS,
  RESCUE_WAIT_DURATION_SEC,
  RESCUE_WAVE_COOLDOWN_SEC,
  RESCUE_WAVE_TIME_BONUS,
  SMOKE_O2_DRAIN_CROUCHING,
  SMOKE_O2_DRAIN_STANDING,
  SPRINT_SMOKE_O2_MULTIPLIER,
  SPRINT_SPEED,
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
  DecisionRecord,
  DoorState,
  EscapeInput,
  FocusedTarget,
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
  variant: 'east_fire' | 'hot_east_detour' | 'dorm_shelter';
  winGoal: 'reach_exit' | 'shelter_rescue';
  doors: DoorSpec[];
  fires: FireSpec[];
  interactables: InteractableSpec[];
} {
  const roll = nextRandomInt(seed, 0, 3);
  const corridorExtras: InteractableSpec[] = [
    { id: 'roommate_402', kind: 'roommate', label: '下铺熟睡室友（快叫醒！）', x: -2.4, z: 5.4, y: 0.72 },
    { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.1, z: 4.0, y: 0.95 },
    { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -3.2, z: -2.25, y: 1.35 },
    { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 4.6, z: -2.15, y: 0.6 },
    { id: 'breaker_hall', kind: 'breaker_box', label: '4F 走廊配电总闸箱', x: 6.3, z: -2.25, y: 1.35 },
    { id: 'water_hall', kind: 'water_bucket', label: '走廊接水盆（切勿直接泼带电火！）', x: 6.1, z: 1.45, y: 0.35 },
    { id: 'neighbor_403', kind: 'neighbor_403', label: '403 寝室门（室内拍门求救！）', x: 7.5, z: 1.9, y: 1.2 },
    { id: 'window_402', kind: 'balcony_window', label: '402 阳台透气窗', x: 0, z: 9.5, y: 1.3 },
  ];

  if (roll.value === 0) {
    return {
      rngState: roll.nextState,
      variant: 'east_fire',
      winGoal: 'reach_exit',
      doors: [
        { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 27, role: 'dorm' },
        { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 33, role: 'elevator' },
        { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 15.2, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 25, role: 'east_exit' },
        { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -15.2, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit', blockedByClutter: true },
      ],
      fires: [
        { id: 'fire_mystery_east', label: '违规充电电瓶初起火', x: 9.2, z: -0.1, radius: 2.35, intensity: 1.0, extinguishable: true, electrical: true },
      ],
      interactables: corridorExtras,
    };
  }

  if (roll.value === 1) {
    return {
      rngState: roll.nextState,
      variant: 'hot_east_detour',
      winGoal: 'reach_exit',
      doors: [
        { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: false, hotTempC: 30, role: 'dorm' },
        { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: false, hotTempC: 39, role: 'elevator' },
        { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 15.2, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 93, role: 'east_exit' },
        { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -15.2, z: -0.1, width: 1.8, axis: 'z', isHot: false, hotTempC: 26, role: 'west_exit' },
      ],
      fires: [
        { id: 'fire_mystery_west', label: '走廊杂物起火点', x: -9.0, z: -0.2, radius: 1.9, intensity: 1.0, extinguishable: true },
        { id: 'fire_mystery_east_edge', label: '东侧漫延火舌', x: 12.5, z: 0.85, radius: 1.4, intensity: 0.85, extinguishable: true },
      ],
      interactables: corridorExtras,
    };
  }

  return {
    rngState: roll.nextState,
    variant: 'dorm_shelter',
    winGoal: 'shelter_rescue',
    doors: [
      { id: 'door_402', label: '402 宿舍门', x: 0, z: 2.2, width: 1.7, axis: 'x', isHot: true, hotTempC: 95, role: 'dorm' },
      { id: 'door_elevator', label: '宿舍楼电梯', x: 0, z: -2.4, width: 2.2, axis: 'x', isHot: true, hotTempC: 88, role: 'elevator' },
      { id: 'door_east_exit', label: '东侧安全疏散楼梯', x: 15.2, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 92, role: 'east_exit' },
      { id: 'door_west_exit', label: '西侧防烟疏散楼梯', x: -15.2, z: -0.1, width: 1.8, axis: 'z', isHot: true, hotTempC: 90, role: 'west_exit' },
    ],
    fires: [
      { id: 'fire_mystery_outside', label: '门外走廊全面猛烈燃烧', x: 0, z: -0.2, radius: 2.6, intensity: 1.0, extinguishable: false },
    ],
    interactables: [
      { id: 'roommate_402', kind: 'roommate', label: '下铺熟睡室友（快叫醒！）', x: -2.4, z: 5.4, y: 0.72 },
      { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾与床单', x: 3.1, z: 4.0, y: 0.95 },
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

  if (scenarioId === 'mystery_drill') {
    const mystery = buildMysteryLayout(seed);
    rngState = mystery.rngState;
    activeWinGoal = mystery.winGoal;
    mysteryVariant = mystery.variant;
    doorsSpec = mystery.doors;
    firesSpec = mystery.fires;
    interactablesSpec = mystery.interactables;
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
    powerOutageAtSec: cfg.powerOutageAtSec,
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
    enteredStairwell: false,
    waterShocked: 0,
    closedDoorBehind: false,
    balconyWindowOpen: false,
    called119: false,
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
    },
    companion: {
      active: false,
      x: -2.1,
      z: 5.4,
      yaw: 0,
      crouching: false,
      callout: null,
      calloutTtl: 0,
    },
    fallingHazard: null,
    doors: doorsSpec.map((d) => ({
      ...d,
      tested: false,
      openProgress: 0,
      isOpen: false,
      sealedWithWetTowel: false,
    })),
    fires: firesSpec.map((f) => ({ ...f })),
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
  state.decisions.push({
    ...rec,
    timeSec: Number(state.elapsedSec.toFixed(1)),
    x: rec.x ?? Number(state.player.x.toFixed(2)),
    z: rec.z ?? Number(state.player.z.toFixed(2)),
  });
}

function pushCompanionCallout(state: SimState, text: string, ttl = 3.4, urgent = false): void {
  if (!state.companion.active || (!urgent && state.companion.calloutTtl > 0.2)) return;
  state.companion.callout = text;
  state.companion.calloutTtl = ttl;
}

function appendTelemetryPoint(state: SimState): void {
  const p = state.player;
  state.telemetry.push({
    t: Number(state.elapsedSec.toFixed(2)),
    x: Number(p.x.toFixed(2)),
    z: Number(p.z.toFixed(2)),
    crouching: p.crouching,
    inSmoke: p.inSmoke,
    o2: Math.round(p.oxygen),
    hp: Math.round(p.health),
    smokeY: Number(state.smokeCeilingY.toFixed(2)),
  });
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
      let secondaryHint: string | undefined = d.tested ? undefined : '按 T 用手背先试门温（防轰燃）';

      if (canCloseOpenDorm) {
        primaryHint = '按 F 随手关闭 402 房门阻烟';
        secondaryHint = undefined;
      } else if (d.role === 'elevator') {
        primaryHint = '按 F 乘坐电梯下楼';
        secondaryHint = '火场切勿乘电梯，请找安全出口楼梯';
      } else if (d.blockedByClutter) {
        primaryHint = '按 F 尝试推开安全门';
        secondaryHint = d.tested ? '通道被杂物锁堵，请转东侧楼梯' : '前方堆满杂物';
      } else if (d.tested && d.isHot) {
        if (d.role === 'dorm' && !d.sealedWithWetTowel) {
          primaryHint = p.hasWetTowel
            ? '按 F 用湿毛巾封堵门缝'
            : `门温 ${d.hotTempC}°C 滚烫！先去洗手台浸湿毛巾`;
        } else if (d.sealedWithWetTowel) {
          primaryHint = '门缝已封堵（去南阳台打 119）';
        } else {
          primaryHint = `门后 ${d.hotTempC}°C 滚烫！立刻转向备用楼梯`;
        }
        secondaryHint = undefined;
      } else if (d.tested && !d.isHot) {
        primaryHint = `门温 ${d.hotTempC}°C 安全 · 按 F 推门`;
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
          ? '按 F 隔门大喊：外面有火别开！湿布封缝打 119'
          : '按 F 敲门通知 403：火已灭，快湿巾弯腰撤离！';
      } else if (it.kind === 'balcony_window') {
        if (!state.balconyWindowOpen) {
          primaryHint = '按 F 推开阳台推拉窗透气';
          secondaryHint = '先推开玻璃窗换气，再向外拨打 119 呼救并引导云梯';
        } else if (state.called119 && state.activeWinGoal === 'shelter_rescue') {
          primaryHint =
            state.waveCooldownSec > 0.05
              ? `云梯逼近中 (${Math.ceil(state.rescueTimerSec)}s)`
              : '按 F 挥动湿巾 / 晃手电引导消防云梯';
        } else {
          primaryHint = '按 F 拨打 119 报出 4号楼 402 并呼救';
          secondaryHint = '推拉窗已打开 · 紧闭 402 湿布封门可固守待援';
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
    decisions: [...prev.decisions],
    telemetry: [...prev.telemetry],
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

  // 2.4 靠近 403 拍门处时自动触发真实隔门求救人声（只播一次，强临场代入感！）
  if (
    !state.neighborPleaPlayed &&
    !state.neighborWarned &&
    state.interactables.some((it) => it.kind === 'neighbor_403' && !it.used) &&
    p.z < 2.0 &&
    p.x > 2.8 &&
    p.x < 10.5
  ) {
    state.neighborPleaPlayed = true;
    events.push({ type: 'neighbor_plea', x: 7.5, y: 1.4, z: 1.9, label: '403 隔门呼救！' });
  }

  // 2.5 活体 3D 室友 AI 跟随（带严格防穿身分离距 >= 0.92m）与情感角色语音！
  if (state.companion.active) {
    const c = state.companion;
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const dist = Math.hypot(dx, dz);
    c.crouching = p.crouching || c.z < 2.2;
    if (dist > 1.65) {
      const spd = Math.min(3.6, dist * 2.05);
      const nx = c.x + (dx / dist) * spd * dt;
      const nz = c.z + (dz / dist) * spd * dt;
      const res = resolvePlayerMovement(nx, nz, PLAYER_RADIUS, state.doors, undefined, {
        fires: state.fires,
        interactables: state.interactables,
      });
      c.x = res.x;
      c.z = res.z;
      c.yaw = Math.atan2(-(p.x - c.x), -(p.z - c.z));
    } else if (dist < 0.92) {
      // 双向角色碰撞分离：优先让室友侧让；若室友抵住床铺/墙壁，则反向推回玩家，100% 杜绝穿身穿模！
      const nxDir = dist > 0.001 ? dx / dist : 1;
      const nzDir = dist > 0.001 ? dz / dist : 0;
      const push = 0.92 - dist;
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
      p.x > 2.2 &&
      p.x < 7.5 &&
      state.fires.some((f) => f.electrical && f.intensity > 0.2)
    ) {
      state.roommateBreakerVoiced = true;
      pushCompanionCallout(state, '室友：“那是带电电瓶火！千万别泼水，先去北墙拉总闸！”', 3.8);
      events.push({ type: 'roommate_breaker_cue', x: c.x, y: 1.1, z: c.z, label: '室友提醒断闸防触电' });
    } else if (!state.neighborWarned && p.z < 2.0 && p.x > 4.2 && p.x < 8.5) {
      pushCompanionCallout(state, '室友：“听见没？403 里面在拍门求救！”', 3.0);
    }
  }

  // 2.6 动态走廊突发险情：头顶灯具受热爆裂坠落预警（走位躲避增加走廊互动张力！）
  if (
    !state.fallingHazard &&
    state.activeWinGoal === 'reach_exit' &&
    p.z < 1.8 &&
    Math.abs(p.x) > 1.8 &&
    Math.abs(p.x) < 9.5
  ) {
    const dir = p.x >= 0 ? 1 : -1;
    let hx = clamp(p.x + dir * 2.4, -11.5, 11.5);
    // 避开直接叠加在明火正中
    for (const f of state.fires) {
      if (Math.abs(hx - f.x) < 2.1) {
        hx = clamp(p.x - dir * 1.4, -11.5, 11.5);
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
  if (nearOpenBalcony && (!dormDoor?.isOpen || dormDoor.sealedWithWetTowel)) {
    p.oxygen = Math.min(MAX_OXYGEN, p.oxygen + CLEAN_AIR_O2_REGEN * dt);
  } else if (p.inSmoke) {
    const baseDrain = p.crouching ? SMOKE_O2_DRAIN_CROUCHING : SMOKE_O2_DRAIN_STANDING;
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

    if (p.spraying && fire.extinguishable && inRange) {
      beingSuppressed = true;
      // 切断电源后干粉压制效率更高
      const suppressBonus = fire.electrical && state.breakerCut ? 1.18 : 1.0;
      fire.intensity = Math.max(0, fire.intensity - FIRE_SUPPRESS_RATE * suppressBonus * dt);
      if (fire.intensity === 0) {
        state.firesExtinguished += 1;
        recordDecision(state, {
          id: `ext_${fire.id}`,
          good: true,
          title: `扑灭走廊「${fire.label}」`,
          detail: state.breakerCut
            ? '先断总闸再以干粉扫射火焰根部，彻底清除复燃风险并打通东楼梯通道。'
            : '持干粉灭火器持续扫射火焰根部，成功扑灭阻路明火。',
          x: fire.x,
          z: fire.z,
        });
        pushToast(state, '明火已彻底扑灭！通道打通', 'emerald', '保持低姿冲向绿色安全楼梯（可顺便提醒 403 撤离）', 3.2);
        events.push({ type: 'fire_extinguished', x: fire.x, y: 0.6, z: fire.z, label: '明火扑灭' });
      }
    } else if (fire.extinguishable && fire.intensity > 0.05 && fire.intensity < 1.0) {
      const regrow = electricalLive ? ELECTRICAL_LIVE_REGROW_RATE : FIRE_REGROW_RATE;
      fire.intensity = Math.min(1.0, fire.intensity + regrow * dt);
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
          pushToast(state, '烈火封路不可硬闯！', 'rose', '用走廊干粉灭火器扑灭明火后再通过', 2.4);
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

  // 7. 固守待援倒计时推进（含单一场景隐藏分支结局：关门湿布封缝 + 阳台拨打 119 挥手引梯获救！）
  if (state.called119) {
    const sealed = Boolean(dormDoor?.sealedWithWetTowel && !dormDoor.isOpen);
    if (sealed && p.z > 6.0) {
      state.rescueTimerSec = Math.max(0, state.rescueTimerSec - dt);
      if (state.rescueTimerSec <= 0) {
        state.activeWinGoal = 'shelter_rescue';
        state.finished = true;
        state.survived = true;
        recordDecision(state, {
          id: 'shelter_success',
          good: true,
          title: '湿布封门待援并引导 119 云梯从阳台获救',
          detail: '紧闭房门用湿毛巾严密封堵门缝，在南阳台上风口呼救挥灯坚持至消防云梯抵达。',
        });
        appendTelemetryPoint(state);
        events.push({ type: 'rescue_win', x: p.x, y: p.eyeY, z: p.z, label: '消防云梯抵达！' });
        return state;
      }
    }
  }

  // 8. 疏散逃生两阶段判定：跨入 4F 防烟楼梯间 → 沿 3D 混凝土阶梯下行冲破 1F 推杆逃生门！
  if (state.activeWinGoal === 'reach_exit') {
    if (!state.enteredStairwell && Math.abs(p.x) >= 15.65) {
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
    if (Math.abs(p.x) >= 20.65) {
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
    state.failReason = '超过 3 分钟黄金逃生窗口，火势全面蔓延';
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
      title: `手背测出「${door.label}」发烫 (${door.hotTempC}°C)`,
      detail: '确认门后已有烈火，避免推门灌氧引发轰燃。',
      x: door.x,
      z: door.z,
    });
    const advice =
      door.role === 'dorm'
        ? '切勿开门：浸湿毛巾封堵门缝，退守南阳台打 119'
        : '此楼梯已被烈火封死，立刻转另一侧备用楼梯';
    pushToast(state, `烫手警告！门温 ${door.hotTempC}°C`, 'rose', advice, 4.4);
    events.push({ type: 'door_test_hot', x: door.x, y: 1.2, z: door.z, label: '门体滚烫危险！' });
  } else {
    p.handActionType = 'test_cool';
    recordDecision(state, {
      id: `test_cool_${door.id}`,
      good: true,
      title: `推门前手背试温「${door.label}」(${door.hotTempC}°C)`,
      detail: '确认门把与门体未过热后再推门，操作规范。',
      x: door.x,
      z: door.z,
    });
    const sub = door.blockedByClutter
      ? '门体未过热，但门后似乎堆满杂物'
      : '门温正常，开门后切记弯腰低姿前行';
    pushToast(state, `门温 ${door.hotTempC}°C · 未过热`, 'emerald', sub, 3.0);
    events.push({ type: 'door_test_cool', x: door.x, y: 1.2, z: door.z, label: '门温正常安全' });
  }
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
        detail: '切断空气对流，实测使走廊浓烟下沉速率减缓近四成。',
        x: door.x,
        z: door.z,
      });
      pushToast(state, '已随手关门阻烟，烟雾下压减缓', 'emerald', '沿贴地绿灯撤离', 3.0);
    } else {
      pushToast(state, '已关闭 402 宿舍门', 'cyan', undefined, 2.0);
    }
    events.push({ type: 'door_close', x: door.x, y: 1.2, z: door.z, label: '随手关门阻烟' });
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
      title: '探明西侧出口被纸箱杂物锁堵，立即折返',
      detail: '走廊违规堆物锁闭安全门，果断改由东侧灭火突围。',
      x: door.x,
      z: door.z,
    });
    pushToast(state, '西楼梯门被纸箱杂物锁堵推不开！', 'amber', '折返用干粉扑灭东走廊初火突围', 4.2);
    events.push({ type: 'door_blocked', x: door.x, y: 1.2, z: door.z, label: '通道被杂物锁堵' });
    return;
  }

  if (door.tested && door.isHot) {
    if (door.role === 'dorm') {
      if (!p.hasWetTowel) {
        pushToast(state, '需要先浸湿毛巾再封堵门缝', 'amber', '去东墙洗手台按 F 浸湿毛巾', 3.0);
        return;
      }
      if (!door.sealedWithWetTowel) {
        door.sealedWithWetTowel = true;
        p.handActionTimer = 0.85;
        p.handActionType = 'seal';
        recordDecision(state, {
          id: 'seal_door_gap',
          good: true,
          title: '用浸湿毛巾严密封堵 402 门缝',
          detail: '成功阻隔走廊毒烟渗入，保住室内清净空气等待救援。',
          x: door.x,
          z: door.z,
        });
        pushToast(state, '门缝封堵完成！', 'emerald', '转身去南阳台开窗呼吸并打 119 挥手引梯', 4.2);
        events.push({ type: 'door_seal', x: door.x, y: 0.4, z: door.z, label: '门缝封堵完成' });
      }
    } else {
      pushToast(state, '已确认门后高温烈火，严禁推开', 'rose', '转向另一侧安全楼梯', 3.0);
    }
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
      title: `致命失误：未试温盲推「${door.label}」触发轰燃`,
      detail: `门后 ${door.hotTempC}°C 富燃烟气遇冷空气瞬间爆燃冲击，造成严重灼伤。`,
      x: door.x,
      z: door.z,
    });
    pushToast(state, `轰燃冲击！！门后高达 ${door.hotTempC}°C`, 'rose', `灼伤 -${BACKDRAFT_HEALTH_DAMAGE} HP，以后推门前务必先按 T 测温`, 4.6);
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
    pushToast(state, '已拉断 4F 总电闸！电火花停止，手机手电已亮', 'emerald', '现在用干粉灭火器压制电瓶火效率更高且不易复燃', 3.6);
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
        detail: '自来水导电引发触电电弧与高温蒸汽爆闪！带电火灾必须先断总闸并使用干粉灭火器。',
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
      pushToast(
        state,
        '虽已断电，但锂电池起火泼少量水仍易复燃！',
        'amber',
        '请改用走廊干粉灭火器对准火焰根部持续压制',
        3.4
      );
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
    // 真实两步阳台求救：第 1 次按 F 先推开南阳台推拉玻璃窗换气，第 2 次按 F 向外拨打 119 并挥灯引导云梯！
    if (!state.balconyWindowOpen) {
      state.balconyWindowOpen = true;
      p.handActionTimer = 0.6;
      p.handActionType = 'seal';
      pushToast(
        state,
        '已推开南阳台推拉玻璃窗！新鲜夜风涌入',
        'cyan',
        '再次交互即可拨打 119 报清 4号楼 402 位置并引导云梯',
        3.2
      );
      events.push({ type: 'balcony_open', x: it.x, y: it.y, z: it.z, label: '推开阳台玻璃窗' });
      return;
    }

    p.handActionTimer = 1.1;
    p.handActionType = 'wave';

    const dormDoor = state.doors.find((d) => d.role === 'dorm');
    // 在统一场景中同样支持「湿布封门 + 阳台拨打 119 挥手引导消防云梯」隐藏获救结局！
    if (dormDoor && !dormDoor.isOpen && p.hasWetTowel && !dormDoor.sealedWithWetTowel && state.activeWinGoal === 'reach_exit') {
      dormDoor.sealedWithWetTowel = true;
      recordDecision(state, {
        id: 'seal_door_gap',
        good: true,
        title: '紧闭 402 房门并用湿毛巾封堵门缝退守阳台',
        detail: '选择固守待援路线：湿毛巾堵缝阻烟，在南阳台上风口等待 119 云梯救援。',
        x: dormDoor.x,
        z: dormDoor.z,
      });
    }

    const canShelterRescue = Boolean(dormDoor && !dormDoor.isOpen && dormDoor.sealedWithWetTowel);
    if (state.activeWinGoal === 'shelter_rescue' || canShelterRescue) {
      if (!dormDoor?.sealedWithWetTowel) {
        pushToast(state, '已开窗换气，但 402 门缝尚未封堵！', 'amber', '先湿毛巾封门缝，再回阳台呼救 119', 3.8);
        return;
      }
      if (!state.called119) {
        state.called119 = true;
        state.activeWinGoal = 'shelter_rescue';
        state.waveCooldownSec = 1.2;
        recordDecision(state, {
          id: 'call_119',
          good: true,
          title: '南阳台上风口拨打 119 报清门牌',
          detail: '清晰报出 4 号楼 402 室位置并挥灯引导消防云梯。',
          x: it.x,
          z: it.z,
        });
        pushToast(state, '119 已接警！消防云梯正赶往 402 阳台', 'emerald', '继续在阳台挥手晃手电加速云梯定位', 4.2);
        events.push({ type: 'window_call_119', x: it.x, y: it.y, z: it.z, label: '已拨打 119 呼救' });
      } else if (state.waveCooldownSec <= 0.05) {
        state.waveCooldownSec = RESCUE_WAVE_COOLDOWN_SEC;
        state.waveCount += 1;
        state.rescueTimerSec = Math.max(0.1, state.rescueTimerSec - RESCUE_WAVE_TIME_BONUS);
        pushToast(state, `挥手晃灯成功！云梯定位提前 ${RESCUE_WAVE_TIME_BONUS.toFixed(1)}s`, 'emerald', `预计 ${Math.ceil(state.rescueTimerSec)} 秒抵达`, 2.4);
        events.push({ type: 'wave_rescue', x: it.x, y: it.y, z: it.z, label: '灯光挥手引梯' });
      }
    } else {
      pushToast(
        state,
        '阳台窗已打开换气（切勿跳楼！）',
        'cyan',
        '若想退守阳台呼叫 119 云梯：需先浸湿毛巾并确保 402 房门紧闭',
        3.6
      );
    }
  }
}
