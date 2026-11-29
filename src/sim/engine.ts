import {
  BACKDRAFT_HEALTH_DAMAGE,
  BACKDRAFT_O2_DAMAGE,
  CLEAN_AIR_O2_REGEN,
  CLOSED_DOOR_SMOKE_FACTOR,
  CROUCH_EYE_Y,
  CROUCH_SPEED,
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
  WET_TOWEL_SMOKE_REDUCTION,
} from '../config/constants';
import { DoorSpec, FireSpec, getScenarioConfig, InteractableSpec, ScenarioId } from '../config/scenarios';
import { resolvePlayerMovement } from './collision';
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
  const baseInteractables: InteractableSpec[] = [
    { id: 'roommate_402', kind: 'roommate', label: '下铺熟睡室友（快叫醒！）', x: -2.4, z: 5.4, y: 0.72 },
    { id: 'sink_402', kind: 'sink_towel', label: '洗手台 · 浸湿毛巾', x: 3.1, z: 4.0, y: 0.95 },
    { id: 'alarm_hall', kind: 'alarm_box', label: '手动火灾报警按钮', x: -3.2, z: -2.25, y: 1.35 },
    { id: 'ext_hall', kind: 'extinguisher', label: '干粉灭火器（走廊消防箱）', x: 4.6, z: -2.15, y: 0.6 },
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
        { id: 'fire_mystery_east', label: '违规充电电瓶初起火', x: 9.2, z: -0.1, radius: 2.35, intensity: 1.0, extinguishable: true },
      ],
      interactables: baseInteractables,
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
      interactables: baseInteractables,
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
    alarmActive: true,
    roommateWoken: false,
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
          ? '突发盲演火警！门外火情完全未知！'
          : `${cfg.clockText} 火警骤响！走廊已出现浓烟！`,
      subtext: cfg.objectiveBrief,
      tone: 'amber',
      ttl: 5.2,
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
  ttl = 3.6
): void {
  state.toastSeq += 1;
  state.toast = { id: state.toastSeq, text, subtext, tone, ttl };
}

function recordDecision(state: SimState, rec: Omit<DecisionRecord, 'timeSec'>): void {
  if (state.decisions.some((d) => d.id === rec.id)) return;
  state.decisions.push({ ...rec, timeSec: Number(state.elapsedSec.toFixed(1)) });
}

/**
 * 视野锥内寻找最近的交互对象（门 / 熟睡室友 / 洗手台湿毛巾 / 报警器 / 灭火器 / 阳台窗）。
 */
function findFocusedTarget(state: SimState): FocusedTarget | null {
  const p = state.player;
  const fwdX = -Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);

  let best: FocusedTarget | null = null;
  let bestScore = Infinity;

  // 1. 检测所有门（允许对已打开的 402 房门回身按 F 随手关门阻烟！）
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
      let secondaryHint: string | undefined = d.tested ? undefined : '按 T 用手背先试门温（防轰燃！）';

      if (canCloseOpenDorm) {
        primaryHint = '按 F 随手关闭 402 房门（阻隔浓烟蔓延！）';
        secondaryHint = undefined;
      } else if (d.role === 'elevator') {
        primaryHint = '按 F 乘坐电梯下楼（危险！）';
        secondaryHint = '提示：火场切勿乘电梯，请寻找绿色安全出口楼梯！';
      } else if (d.blockedByClutter) {
        primaryHint = '按 F 尝试推开安全门（前方有杂物堆积）';
        secondaryHint = d.tested ? '通道已被杂物锁堵，请迅速转向另一侧楼梯！' : '可按 T 测温或按 F 确认门体状态';
      } else if (d.tested && d.isHot) {
        if (d.role === 'dorm' && !d.sealedWithWetTowel) {
          primaryHint = p.hasWetTowel
            ? '按 F 用湿毛巾封堵门缝（阻止浓烟渗入！）'
            : `门体 ${d.hotTempC}°C 滚烫！先去东墙洗手台浸湿毛巾再封门缝`;
        } else if (d.sealedWithWetTowel) {
          primaryHint = '门缝已用湿布严密封堵（请速去南阳台呼救 119！）';
        } else {
          primaryHint = `门后烈火滚烫 (${d.hotTempC}°C)！绝不可推开，立刻转向备用楼梯！`;
        }
        secondaryHint = undefined;
      } else if (d.tested && !d.isHot) {
        primaryHint = `门温正常 (${d.hotTempC}°C) · 按 F 推门通过`;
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

  // 2. 检测室内与走廊交互设施（含下铺熟睡室友）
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
      if (it.kind === 'roommate') {
        primaryHint = '按 F 摇醒熟睡室友共同撤离！';
      } else if (it.kind === 'sink_towel') {
        primaryHint = '按 F 拧开水龙头浸湿毛巾捂口鼻（大幅抗烟！）';
      } else if (it.kind === 'extinguisher') {
        primaryHint = '按 F 提起干粉灭火器（对准火源根部按住 Space 喷射）';
      } else if (it.kind === 'alarm_box') {
        primaryHint = '按 F 击碎玻璃拉响全楼手动火警！';
      } else if (it.kind === 'balcony_window') {
        if (state.called119 && state.activeWinGoal === 'shelter_rescue') {
          primaryHint =
            state.waveCooldownSec > 0.05
              ? `云梯正加速逼近（${Math.ceil(state.rescueTimerSec)}s）· 保持在窗边呼吸新鲜空气`
              : '按 F 挥动湿毛巾 / 晃手机灯光引导消防云梯加速定位！';
        } else {
          primaryHint = '按 F 推开阳台窗呼吸新鲜空气并拨打 119 挥手呼救';
        }
      }
      best = {
        id: it.id,
        type: 'interactable',
        label: it.label,
        primaryHint,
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
    doors: prev.doors.map((d) => ({ ...d })),
    fires: prev.fires.map((f) => ({ ...f })),
    interactables: prev.interactables.map((it) => ({ ...it })),
    decisions: [...prev.decisions],
    toast: prev.toast ? { ...prev.toast, ttl: prev.toast.ttl - dt } : null,
    events,
  };

  if (state.toast && state.toast.ttl <= 0) state.toast = null;

  const p = state.player;
  p.handActionTimer = Math.max(0, p.handActionTimer - dt);
  if (p.handActionTimer === 0) p.handActionType = 'none';
  state.coughCooldown = Math.max(0, state.coughCooldown - dt);

  // 0. 突发火场跳闸断电事件 + 手机手电筒开关 (L)
  if (!state.powerOut && state.powerOutageAtSec > 0 && state.elapsedSec >= state.powerOutageAtSec) {
    state.powerOut = true;
    p.flashlightOn = true;
    pushToast(
      state,
      '⚡ 线路过载跳闸断电！走廊陷入黑暗！',
      'amber',
      '已自动点亮手机手电筒（按 L 开关）· 紧跟贴地荧光绿「安全出口」撤离！',
      4.5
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

  // 2. 水平移动（支持 Shift 疾跑与低姿快行）+ 墙体/门板滑动碰撞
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
      state.doors
    );
    p.x = resolved.x;
    p.z = resolved.z;
  }

  // 3. 门板平滑开启 / 关闭动画
  for (const d of state.doors) {
    if (d.isOpen && d.openProgress < 1) {
      d.openProgress = Math.min(1, d.openProgress + dt * 3.2);
    } else if (!d.isOpen && d.openProgress > 0) {
      d.openProgress = Math.max(0, d.openProgress - dt * 3.6);
    }
  }

  // 4. 真实分层浓烟下沉物理（随手关门 & 扑灭火源都能真实减缓浓烟压顶！）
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
      events.push({ type: 'cough', x: p.x, y: p.eyeY, z: p.z, label: '浓烟呛咳！快按 C 弯腰低姿！' });
      if (!state.toast) {
        pushToast(
          state,
          p.sprinting ? '浓烟中疾跑剧烈喘息！血氧狂掉！' : '浓烟刺眼呛咳！血氧暴跌！',
          'rose',
          '立刻按 C 弯腰低姿贴地，下方空气更清净且能看清绿色出口灯！',
          2.8
        );
      }
    }
  } else if (!inDormRoom) {
    const lowDrain = SMOKE_O2_DRAIN_CROUCHING * (p.hasWetTowel ? WET_TOWEL_SMOKE_REDUCTION : 1.0);
    p.oxygen = Math.max(0, p.oxygen - lowDrain * dt);
  }

  // 5. 明火高温灼伤、火势复燃 & 干粉灭火器（PASS 提拔握压）瞄准压制反馈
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
    let beingSuppressed = false;

    if (p.spraying && fire.extinguishable && inRange) {
      beingSuppressed = true;
      fire.intensity = Math.max(0, fire.intensity - FIRE_SUPPRESS_RATE * dt);
      if (fire.intensity === 0) {
        state.firesExtinguished += 1;
        recordDecision(state, {
          id: `ext_${fire.id}`,
          good: true,
          title: `成功扑灭「${fire.label}」`,
          detail: `规范使用干粉灭火器对准火焰根部持续扫射扑灭，防止复燃并开辟安全逃生通道！`,
        });
        pushToast(state, '初期明火已彻底扑灭！', 'emerald', '快保持低姿沿绿色安全出口指示撤离！', 3.4);
        events.push({ type: 'fire_extinguished', x: fire.x, y: 0.6, z: fire.z, label: '明火扑灭' });
      }
    } else if (fire.extinguishable && fire.intensity > 0.05 && fire.intensity < 1.0) {
      // 未彻底扑灭的余火会缓慢复燃！
      fire.intensity = Math.min(1.0, fire.intensity + FIRE_REGROW_RATE * dt);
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
        };
      }
    }

    // 贴近活跃明火造成剧烈热灼伤 + 全宽封路热浪阻挡（未用灭火器压制至 30% 以下前无法直接硬穿火海！）
    if (fire.intensity > 0.12) {
      if (fire.radius >= 2.2 && fire.intensity > 0.3 && Math.abs(p.z - fire.z) < 2.4 && Math.abs(p.x - fire.x) < 1.45) {
        const pushDir = p.x >= fire.x ? 1 : -1;
        p.x = fire.x + pushDir * 1.48;
      }
      if (dist < Math.min(FIRE_PROXIMITY_RADIUS, fire.radius + 0.45)) {
        p.health = Math.max(0, p.health - FIRE_HEAT_DPS * fire.intensity * dt);
        if (state.tick % 20 === 0) {
          events.push({ type: 'burn', x: p.x, y: p.eyeY, z: p.z, label: '烈火灼伤！' });
          pushToast(state, '前方烈火封路剧烈灼伤！不可硬闯！', 'rose', '先取走廊消防箱干粉灭火器(F)，对准火焰根部按住 Space 扑灭！', 2.4);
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

  // 7. 固守待援倒计时推进（必须封堵门缝 + 阳台开窗呼救 119）
  if (state.activeWinGoal === 'shelter_rescue' && state.called119) {
    const sealed = Boolean(dormDoor?.sealedWithWetTowel && !dormDoor.isOpen);
    if (sealed && p.z > 6.0) {
      state.rescueTimerSec = Math.max(0, state.rescueTimerSec - dt);
      if (state.rescueTimerSec <= 0) {
        state.finished = true;
        state.survived = true;
        recordDecision(state, {
          id: 'shelter_success',
          good: true,
          title: '教科书级「固守待援」成功获救',
          detail: '面对滚烫封门烈火冷静退回室内，湿布封门缝并在阳台上风口呼救 119 等到消防云梯抵达。',
        });
        events.push({ type: 'rescue_win', x: p.x, y: p.eyeY, z: p.z, label: '消防救援抵达！' });
        return state;
      }
    }
  }

  // 8. 疏散逃生成功判定（成功推开安全门并跨入东/西安全疏散楼梯间！）
  if (state.activeWinGoal === 'reach_exit' && (p.x >= 15.55 || p.x <= -15.55)) {
    state.finished = true;
    state.survived = true;
    if (state.smokeTicksTotal > 60 && state.smokeTicksCrouched / state.smokeTicksTotal >= 0.55) {
      recordDecision(state, {
        id: 'good_low_crawl',
        good: true,
        title: '全程坚持弯腰低姿穿行浓烟',
        detail: '充分利用“烟气上浮、下部空气较洁净”的物理规律，大幅减少有毒 CO 吸入。',
      });
    }
    events.push({ type: 'escape_win', x: p.x, y: p.eyeY, z: p.z, label: '成功进入安全疏散楼梯！' });
    return state;
  }

  // 9. 失败判定（血氧归零窒息 / 严重灼伤 / 3 分钟超时）
  if (p.oxygen <= 0) {
    state.finished = true;
    state.survived = false;
    state.failReason = '吸入过量有毒浓烟导致窒息昏迷';
    events.push({ type: 'fail_asphyxia', x: p.x, y: p.eyeY, z: p.z, label: '浓烟窒息昏迷' });
  } else if (p.health <= 0) {
    state.finished = true;
    state.survived = false;
    state.failReason = '遭遇严重火场热辐射与轰燃灼伤';
    events.push({ type: 'fail_burn', x: p.x, y: p.eyeY, z: p.z, label: '重度热灼伤' });
  } else if (state.remainingSec <= 0) {
    state.finished = true;
    state.survived = false;
    state.failReason = '超过 3 分钟黄金逃生窗口，火势全面蔓延';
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
      title: `用手背测出「${door.label}」滚烫 (${door.hotTempC}°C)`,
      detail: '关键一秒救了自己！门后已有猛烈明火，绝不可推门（防止吸入冷空气引发致命轰燃）。',
    });
    const advice =
      door.role === 'dorm'
        ? '立刻退回室内：叫醒室友、去洗手台浸湿毛巾封堵门缝，到南阳台开窗呼救 119！'
        : '该侧楼梯已被烈火封锁！立刻掉头向另一侧备用防烟楼梯撤离！';
    pushToast(state, `烫手警告！门温高达 ${door.hotTempC}°C！`, 'rose', advice, 4.8);
    events.push({ type: 'door_test_hot', x: door.x, y: 1.2, z: door.z, label: '门体滚烫危险！' });
  } else {
    p.handActionType = 'test_cool';
    recordDecision(state, {
      id: `test_cool_${door.id}`,
      good: true,
      title: `推门前规范试温「${door.label}」(${door.hotTempC}°C)`,
      detail: '先用手背轻触门把与门板确认未过热，再低姿开启，符合标准消防逃生规范。',
    });
    const sub = door.blockedByClutter
      ? '门温正常，但前方似乎堆满杂物，按 F 确认是否能推开！'
      : '按 F 打开门，切记在走廊保持弯腰低姿(C)并可随手关门阻烟！';
    pushToast(state, `门体微凉 (${door.hotTempC}°C) · 确认无明火`, 'emerald', sub, 3.2);
    events.push({ type: 'door_test_cool', x: door.x, y: 1.2, z: door.z, label: '门温正常安全' });
  }
}

function handleInteractDoor(state: SimState, door: DoorState, events: SimEvent[]): void {
  const p = state.player;

  // 随手关闭已打开的 402 房门阻隔浓烟蔓延！
  if (door.role === 'dorm' && door.isOpen) {
    door.isOpen = false;
    p.handActionTimer = 0.55;
    p.handActionType = 'seal';
    if (p.z < door.z - 0.35 && !state.closedDoorBehind) {
      state.closedDoorBehind = true;
      recordDecision(state, {
        id: 'close_door_behind',
        good: true,
        title: '离开寝室后随手关闭 402 房门',
        detail: '“关门阻烟”可有效切断空气对流、延缓火势与有毒浓烟蔓延速度（真实火场黄金习惯）。',
      });
      pushToast(state, '已随手关门阻烟！烟雾扩散显著减缓', 'emerald', '继续保持弯腰低姿沿贴地绿灯寻找安全出口！', 3.4);
    } else {
      pushToast(state, '已关闭 402 宿舍门', 'cyan', undefined, 2.2);
    }
    events.push({ type: 'door_close', x: door.x, y: 1.2, z: door.z, label: '随手关门阻烟' });
    return;
  }

  // 陷阱：火场严禁乘电梯！
  if (door.role === 'elevator') {
    state.elevatorTrapped += 1;
    p.oxygen = Math.max(5, p.oxygen - ELEVATOR_TRAP_O2_PENALTY);
    state.remainingSec = Math.max(5, state.remainingSec - ELEVATOR_TRAP_TIME_PENALTY);
    recordDecision(state, {
      id: 'fatal_elevator',
      good: false,
      fatal: true,
      title: '致命误区：试图乘坐火场电梯',
      detail: '火灾极易导致断电困梯，且电梯井产生强烈“烟囱效应”灌满毒烟！必须走绿色安全疏散楼梯。',
    });
    pushToast(
      state,
      '警告！电梯断电卡死并倒灌浓烟！',
      'rose',
      `扣氧 -${ELEVATOR_TRAP_O2_PENALTY}% · 耽误 ${ELEVATOR_TRAP_TIME_PENALTY}s！快沿绿色地脚箭头找楼梯间！`,
      4.6
    );
    events.push({ type: 'elevator_trap', x: door.x, y: 1.4, z: door.z, label: '误乘火场电梯！' });
    return;
  }

  // 违规杂物锁堵的安全出口门（不可推开，科普校园消防隐患！）
  if (door.blockedByClutter) {
    door.tested = true;
    recordDecision(state, {
      id: `blocked_${door.id}`,
      good: true,
      title: '发现西侧安全出口被违规杂物锁堵，果断折返',
      detail: '真实警示：严禁在宿舍楼道堆放快递纸箱与杂物锁闭安全出口！此刻请取用灭火器扑灭东走廊初火突围！',
    });
    pushToast(
      state,
      '推不开！安全出口被违规堆放的杂物彻底锁堵！',
      'amber',
      '请立刻折返：去走廊消防箱取干粉灭火器，扑灭东侧明火从东楼梯撤离！',
      4.6
    );
    events.push({ type: 'door_blocked', x: door.x, y: 1.2, z: door.z, label: '通道被杂物锁堵' });
    return;
  }

  // 已测出高温的 402 宿舍门 → 按 F 变为「湿毛巾封堵门缝」！
  if (door.tested && door.isHot) {
    if (door.role === 'dorm') {
      if (!p.hasWetTowel) {
        pushToast(state, '需要先浸湿毛巾才能封堵门缝！', 'amber', '转身去宿舍东墙洗手台按 F 浸湿毛巾与床单！', 3.2);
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
          detail: '有效阻断走廊有毒浓烟向室内渗透，为等待消防救援争取宝贵清净空气！',
        });
        pushToast(state, '门缝已严密封堵！浓烟阻隔成功！', 'emerald', '快转身前往南侧阳台窗(F)开窗透气并拨打 119 挥手呼救！', 4.5);
        events.push({ type: 'door_seal', x: door.x, y: 0.4, z: door.z, label: '门缝封堵完成' });
      }
    } else {
      pushToast(state, '已确认门后烈火滚烫！严禁推开！', 'rose', '请立刻掉头前往另一侧防烟疏散楼梯！', 3.2);
    }
    return;
  }

  // 致命失误：未测门温盲目强开高温火门 → 触发轰燃爆燃冲击波（BACKDRAFT）！
  if (door.isHot && !door.tested) {
    door.tested = true;
    state.backdraftTriggered += 1;
    p.health = Math.max(0, p.health - BACKDRAFT_HEALTH_DAMAGE);
    p.oxygen = Math.max(0, p.oxygen - BACKDRAFT_O2_DAMAGE);
    recordDecision(state, {
      id: `fatal_backdraft_${door.id}`,
      good: false,
      fatal: true,
      title: `致命失误：未测门温盲目推开「${door.label}」触发轰燃！`,
      detail: `门后温度高达 ${door.hotTempC}°C，贸然推门灌入氧气瞬间爆燃冲击！开门前务必先按 T 用手背测温。`,
    });
    pushToast(
      state,
      `轰燃爆燃冲击！！门后高达 ${door.hotTempC}°C！`,
      'rose',
      `严重灼伤 -${BACKDRAFT_HEALTH_DAMAGE} HP！火速撤离此门，切记以后推门前先按 T 测温！`,
      4.8
    );
    events.push({ type: 'backdraft', x: door.x, y: 1.4, z: door.z, label: '轰燃爆燃！' });
    return;
  }

  // 安全门正常推开
  if (!door.tested) {
    recordDecision(state, {
      id: `untested_open_${door.id}`,
      good: false,
      title: `未测门温直接推开「${door.label}」`,
      detail: '虽然这次门外温度较低侥幸未轰燃，但真实火场每次推门前都应先用手背轻触门把测温。',
    });
  }
  door.isOpen = true;
  pushToast(
    state,
    `已推开 ${door.label}`,
    'cyan',
    door.role === 'dorm'
      ? '走廊浓烟弥漫，立刻按 C 弯腰低姿前进（出廊后回身按 F 可随手关门阻烟）！'
      : '快步进入安全楼梯间！',
    3.2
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
    p.handActionTimer = 0.7;
    p.handActionType = 'wave';
    recordDecision(state, {
      id: 'wake_roommate',
      good: true,
      title: '第一时间摇醒 402 下铺熟睡室友',
      detail: '凌晨火灾致死率高的一大主因是熟睡中被一氧化碳迷晕——及时叫醒同伴共同疏散挽救了一条生命！',
    });
    pushToast(
      state,
      '室友已惊醒！“谢了哥们！我马上湿毛巾跟你走！”',
      'emerald',
      '别忘去东墙洗手台浸湿毛巾，并先按 T 测 402 房门温度！',
      3.8
    );
    events.push({ type: 'wake_roommate', x: it.x, y: it.y, z: it.z, label: '叫醒熟睡室友' });
    return;
  }

  if (it.kind === 'sink_towel') {
    it.used = true;
    p.hasWetTowel = true;
    recordDecision(state, {
      id: 'wet_towel',
      good: true,
      title: '在洗手台浸湿毛巾捂住口鼻',
      detail: '折叠浸湿毛巾可过滤部分高温烟尘并降低呼吸道灼伤风险（但仍须配合弯腰低姿，不可依赖湿巾直立穿烟）。',
    });
    pushToast(state, '已装备浸湿毛巾！抗烟能力大幅提升', 'emerald', '靠近 402 房门先按 T 用手背试门温！', 3.4);
    events.push({ type: 'wet_towel', x: it.x, y: it.y, z: it.z, label: '装备湿毛巾' });
    return;
  }

  if (it.kind === 'alarm_box') {
    it.used = true;
    state.alarmActive = true;
    recordDecision(state, {
      id: 'manual_alarm',
      good: true,
      title: '拉响走廊手动火灾报警按钮',
      detail: '第一时间触发整栋楼声光警报与消防控制室联动，为全楼同学争取黄金撤离时间！',
    });
    pushToast(state, '全楼消防联动警报已拉响！', 'emerald', '已通知整栋宿舍疏散，继续向安全出口前进！', 3.2);
    events.push({ type: 'alarm_pull', x: it.x, y: it.y, z: it.z, label: '触发手动火警' });
    return;
  }

  if (it.kind === 'extinguisher') {
    it.used = true;
    p.hasExtinguisher = true;
    p.extinguisherAmmo = EXTINGUISHER_MAX_AMMO;
    recordDecision(state, {
      id: 'pickup_ext',
      good: true,
      title: '果断取用走廊干粉灭火器',
      detail: '牢记「提、拔、握、压」四字口诀：站在上风侧距离 2–4 米对准火焰根部持续扫射至彻底熄灭。',
    });
    pushToast(state, '已提起干粉灭火器（拔销就绪）', 'cyan', '对准明火根部持续按住 Space 扫射（中途停手会复燃！）', 3.8);
    events.push({ type: 'pickup_extinguisher', x: it.x, y: it.y, z: it.z, label: '装备干粉灭火器' });
    return;
  }

  if (it.kind === 'balcony_window') {
    state.balconyWindowOpen = true;
    p.handActionTimer = 1.1;
    p.handActionType = 'wave';

    if (state.activeWinGoal === 'shelter_rescue') {
      const dormDoor = state.doors.find((d) => d.role === 'dorm');
      if (!dormDoor?.sealedWithWetTowel) {
        pushToast(
          state,
          '已开窗换气！但 402 门缝尚未封堵！',
          'amber',
          '快先浸湿毛巾并去 402 房门按 F 封堵门缝，再回阳台呼叫 119 等待云梯！',
          4.2
        );
        return;
      }
      if (!state.called119) {
        state.called119 = true;
        state.waveCooldownSec = 1.2;
        recordDecision(state, {
          id: 'call_119',
          good: true,
          title: '在阳台上风口拨打 119 报清位置并挥手呼救',
          detail: '准确报出“4 号宿舍楼 402 室、有人被困、门外浓烟大火”，并持续挥舞鲜艳衣物与手机灯光引导云梯！',
        });
        pushToast(
          state,
          '119 已接警！消防云梯正火速赶来！',
          'emerald',
          `留在窗边呼吸清净空气，再次按 F 挥手/晃手机手电可加速引导云梯定位！`,
          4.8
        );
        events.push({ type: 'window_call_119', x: it.x, y: it.y, z: it.z, label: '已拨打 119 呼救' });
      } else if (state.waveCooldownSec <= 0.05) {
        state.waveCooldownSec = RESCUE_WAVE_COOLDOWN_SEC;
        state.waveCount += 1;
        state.rescueTimerSec = Math.max(0.1, state.rescueTimerSec - RESCUE_WAVE_TIME_BONUS);
        pushToast(
          state,
          `挥手并晃动手机灯光成功！云梯定位提前 ${RESCUE_WAVE_TIME_BONUS.toFixed(1)} 秒！`,
          'emerald',
          `消防员已看到 402 窗口光信号，剩余抵达时间 ${Math.ceil(state.rescueTimerSec)} 秒！`,
          2.6
        );
        events.push({ type: 'wave_rescue', x: it.x, y: it.y, z: it.z, label: '灯光挥手引梯' });
      }
    } else {
      pushToast(state, '阳台窗已打开换气（切勿跳楼！）', 'cyan', '4 层跳楼极易致命！门温若正常请优先沿安全疏散楼梯撤离！', 3.6);
    }
  }
}
