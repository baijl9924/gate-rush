import {
  BACKDRAFT_HEALTH_DAMAGE,
  BACKDRAFT_O2_DAMAGE,
  CLEAN_AIR_O2_REGEN,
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
  FIRE_SUPPRESS_RATE,
  FIXED_DT,
  INTERACT_RANGE,
  MAX_HEALTH,
  MAX_OXYGEN,
  MIN_SMOKE_Y,
  PLAYER_RADIUS,
  RESCUE_WAIT_DURATION_SEC,
  SMOKE_O2_DRAIN_CROUCHING,
  SMOKE_O2_DRAIN_STANDING,
  STAND_EYE_Y,
  TIME_LIMIT_SEC,
  WALK_SPEED,
  WET_TOWEL_SMOKE_REDUCTION,
} from '../config/constants';
import { getScenarioConfig, ScenarioId } from '../config/scenarios';
import { resolvePlayerMovement } from './collision';
import { normalizeSeed } from './prng';
import {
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
  crouchTogglePressed: false,
  interactPressed: false,
  testDoorPressed: false,
  sprayHeld: false,
};

export function createInitialState(
  scenarioId: ScenarioId = 'corridor_escape',
  customSeed?: number
): SimState {
  const cfg = getScenarioConfig(scenarioId);
  const seed = normalizeSeed(customSeed ?? cfg.defaultSeed);

  return {
    scenarioId,
    seed,
    rngState: seed,
    tick: 0,
    elapsedSec: 0,
    remainingSec: TIME_LIMIT_SEC,
    smokeCeilingY: cfg.initialSmokeY,
    alarmActive: true, // 凌晨火警已初响，拉动手动报警按钮可触发全楼联动强警报
    balconyWindowOpen: false,
    called119: false,
    rescueTimerSec: RESCUE_WAIT_DURATION_SEC,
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
      movingSpeed: 0,
      oxygen: MAX_OXYGEN,
      health: MAX_HEALTH,
      inSmoke: false,
      smokeExposure: 0,
      hasWetTowel: false,
      hasExtinguisher: false,
      extinguisherAmmo: 0,
      spraying: false,
      handActionTimer: 0,
      handActionType: 'none',
    },
    doors: cfg.doors.map((d) => ({
      ...d,
      tested: false,
      openProgress: 0,
      isOpen: false,
      sealedWithWetTowel: false,
    })),
    fires: cfg.fires.map((f) => ({ ...f })),
    interactables: cfg.interactables.map((it) => ({ ...it, used: false })),
    focused: null,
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
      text: `${cfg.clockText} 火警骤响！走廊已出现浓烟！`,
      subtext: cfg.objectiveBrief,
      tone: 'amber',
      ttl: 5.5,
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
 * 视野锥内寻找最近的交互对象（门 / 洗手台湿毛巾 / 报警器 / 灭火器 / 阳台窗）。
 */
function findFocusedTarget(state: SimState): FocusedTarget | null {
  const p = state.player;
  const fwdX = -Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);

  let best: FocusedTarget | null = null;
  let bestScore = Infinity;

  // 1. 检测所有门
  for (const d of state.doors) {
    if (d.isOpen && d.role !== 'elevator') continue;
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

      if (d.role === 'elevator') {
        primaryHint = '按 F 乘坐电梯下楼（危险！）';
        secondaryHint = '提示：火场切勿乘电梯，请寻找绿色安全出口楼梯！';
      } else if (d.tested && d.isHot) {
        if (d.role === 'dorm' && !d.sealedWithWetTowel) {
          primaryHint = p.hasWetTowel
            ? '按 F 用湿毛巾封堵门缝（阻止浓烟渗入！）'
            : '门体 96°C 滚烫！先去东墙洗手台浸湿毛巾再封门缝';
        } else if (d.sealedWithWetTowel) {
          primaryHint = '门缝已用湿布严密封堵（请速去南阳台呼救 119！）';
        } else {
          primaryHint = '门后烈火滚烫！绝不可推开，立刻转向备用楼梯！';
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
        distance: dist,
      };
    }
  }

  // 2. 检测室内与走廊交互设施
  for (const it of state.interactables) {
    if (it.used && it.kind !== 'balcony_window') continue;
    const dx = it.x - p.x;
    const dz = it.z - p.z;
    const dist = Math.hypot(dx, dz);
    if (dist > INTERACT_RANGE + 0.2) continue;
    const dot = (dx * fwdX + dz * fwdZ) / Math.max(0.001, dist);
    if (dot < 0.3) continue;

    const score = dist - dot * 0.7;
    if (score < bestScore) {
      bestScore = score;
      let primaryHint = `按 F 使用：${it.label}`;
      if (it.kind === 'sink_towel') {
        primaryHint = '按 F 拧开水龙头浸湿毛巾捂口鼻（大幅抗烟！）';
      } else if (it.kind === 'extinguisher') {
        primaryHint = '按 F 提起干粉灭火器（对准火源按住 Space 喷射）';
      } else if (it.kind === 'alarm_box') {
        primaryHint = '按 F 击碎玻璃拉响全楼手动火警！';
      } else if (it.kind === 'balcony_window') {
        primaryHint = state.called119
          ? '已在阳台上风口呼救 · 保持低姿等待消防云梯抵达！'
          : '按 F 推开阳台窗呼吸新鲜空气并拨打 119 挥手呼救';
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
  const maxSpd = p.crouching ? CROUCH_SPEED : WALK_SPEED;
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

  // 3. 门板平滑开启动画
  for (const d of state.doors) {
    if (d.isOpen && d.openProgress < 1) {
      d.openProgress = Math.min(1, d.openProgress + dt * 3.2);
    }
  }

  // 4. 真实分层浓烟下沉物理
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const inDormRoom = p.z > 2.25;
  const sealedProtection = Boolean(inDormRoom && dormDoor && dormDoor.sealedWithWetTowel && !dormDoor.isOpen);

  // 如果宿舍门未开且已用湿布封缝，室内烟雾下沉极慢并保持清净！
  const descentFactor = sealedProtection ? 0.08 : 1.0;
  state.smokeCeilingY = Math.max(MIN_SMOKE_Y, state.smokeCeilingY - cfg.smokeDescentRate * descentFactor * dt);

  // 判断玩家此刻所在区域是否有密集烟雾（走廊必定充满浓烟；402 室内在门打开后或封门前也有轻烟）
  const localSmokeCeiling =
    inDormRoom && !dormDoor?.isOpen
      ? sealedProtection
        ? 2.75
        : Math.min(2.55, state.smokeCeilingY + 0.52)
      : state.smokeCeilingY;

  const headDepthInSmoke = p.eyeY - localSmokeCeiling;
  p.inSmoke = headDepthInSmoke > -0.05;

  // 视觉烟雾窒息度（直立埋进烟层时急剧拉升，弯腰瞬间恢复下方清晰视野！）
  const targetExposure =
    p.inSmoke ? clamp(0.32 + Math.max(0, headDepthInSmoke) * 1.15, 0.25, 0.92) : inDormRoom ? 0.06 : 0.16;
  p.smokeExposure += (targetExposure - p.smokeExposure) * Math.min(1, dt * 6.5);

  // 在走廊或烟雾中统计低姿比例并结算血氧消耗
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
    const towelFactor = p.hasWetTowel ? WET_TOWEL_SMOKE_REDUCTION : 1.0;
    p.oxygen = Math.max(0, p.oxygen - baseDrain * towelFactor * dt);
    if (!p.crouching && state.coughCooldown <= 0) {
      state.coughCooldown = 2.6;
      events.push({ type: 'cough', x: p.x, y: p.eyeY, z: p.z, label: '浓烟呛咳！快按 C 弯腰低姿！' });
      if (!state.toast) {
        pushToast(state, '浓烟刺眼呛咳！血氧暴跌！', 'rose', '立刻按 C 弯腰低姿贴地，下方空气更清净且能看清绿色出口灯！', 2.8);
      }
    }
  } else if (!inDormRoom) {
    // 低姿弯腰在走廊烟层下方仍有微弱毒气，有湿毛巾几乎无损
    const lowDrain = SMOKE_O2_DRAIN_CROUCHING * (p.hasWetTowel ? WET_TOWEL_SMOKE_REDUCTION : 1.0);
    p.oxygen = Math.max(0, p.oxygen - lowDrain * dt);
  }

  // 5. 明火高温灼伤 & 干粉灭火器（PASS 提拔握压）喷射灭火
  p.spraying = Boolean(p.hasExtinguisher && input.sprayHeld && p.extinguisherAmmo > 0);
  if (p.spraying) {
    p.extinguisherAmmo = Math.max(0, p.extinguisherAmmo - EXTINGUISHER_DRAIN_PER_SEC * dt);
  }

  for (const fire of state.fires) {
    if (fire.intensity <= 0) continue;

    // 喷射干粉对准火源根部扑灭
    if (p.spraying && fire.extinguishable) {
      const dx = fire.x - p.x;
      const dz = fire.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= EXTINGUISHER_RANGE && dist > 0.1) {
        const dot = (dx * fwdX + dz * fwdZ) / dist;
        if (dot >= EXTINGUISHER_CONE_COS) {
          fire.intensity = Math.max(0, fire.intensity - FIRE_SUPPRESS_RATE * dt);
          if (fire.intensity === 0) {
            state.firesExtinguished += 1;
            recordDecision(state, {
              id: `ext_${fire.id}`,
              good: true,
              title: '成功扑灭走廊初期明火',
              detail: `规范使用干粉灭火器对准「${fire.label}」根部扫射扑灭，开辟出安全逃生通道。`,
            });
            pushToast(state, '初期明火已彻底扑灭！', 'emerald', '快保持低姿沿绿色安全出口指示撤离！', 3.4);
            events.push({ type: 'fire_extinguished', x: fire.x, y: 0.6, z: fire.z, label: '明火扑灭' });
          }
        }
      }
    }

    // 贴近活跃明火造成热灼伤（必须灭火或绕行！）
    if (fire.intensity > 0.12) {
      const dFire = Math.hypot(fire.x - p.x, fire.z - p.z);
      if (dFire < Math.min(FIRE_PROXIMITY_RADIUS, fire.radius + 0.35)) {
        p.health = Math.max(0, p.health - FIRE_HEAT_DPS * fire.intensity * dt);
        if (state.tick % 24 === 0) {
          events.push({ type: 'burn', x: p.x, y: p.eyeY, z: p.z, label: '烈火灼伤！' });
          pushToast(state, '前方烈火灼伤！不可硬闯！', 'rose', '使用走廊消防箱干粉灭火器(Space喷射)或绕行备用出口！', 2.4);
        }
      }
    }
  }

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

  // 7. 场景 3 固守待援倒计时推进（必须封堵门缝 + 阳台开窗呼救 119）
  if (cfg.winGoal === 'shelter_rescue' && state.called119) {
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
          detail: '面对 96°C 封门烈火冷静退回室内，湿布封门缝并在阳台上风口呼救 119 等到消防云梯。',
        });
        events.push({ type: 'rescue_win', x: p.x, y: p.eyeY, z: p.z, label: '消防救援抵达！' });
        return state;
      }
    }
  }

  // 8. 场景 1 & 2 逃生成功判定（成功推开安全门并跨入东/西安全疏散楼梯间！）
  if (cfg.winGoal === 'reach_exit' && (p.x >= 15.55 || p.x <= -15.55)) {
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
        ? '立刻退回室内：去洗手台浸湿毛巾封堵门缝，到南阳台开窗呼救 119！'
        : '东侧楼梯已被烈火封锁！立刻掉头向西侧备用防烟楼梯撤离！';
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
    pushToast(state, `门体微凉 (${door.hotTempC}°C) · 确认安全`, 'emerald', '按 F 打开门，切记在走廊保持弯腰低姿(C)！', 3.2);
    events.push({ type: 'door_test_cool', x: door.x, y: 1.2, z: door.z, label: '门温正常安全' });
  }
}

function handleInteractDoor(state: SimState, door: DoorState, events: SimEvent[]): void {
  const p = state.player;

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
  pushToast(state, `已推开 ${door.label}`, 'cyan', door.role === 'dorm' ? '走廊浓烟弥漫，立刻按 C 弯腰低姿前进！' : '快步进入安全楼梯间！', 2.8);
  events.push({ type: 'door_open', x: door.x, y: 1.2, z: door.z, label: `打开 ${door.label}` });
}

function handleInteractObject(state: SimState, id: string, events: SimEvent[]): void {
  const it = state.interactables.find((x) => x.id === id);
  if (!it) return;
  const p = state.player;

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
      detail: '牢记「提、拔、握、压」四字口诀：站在上风侧距离 2–4 米对准火焰根部左右扫射。',
    });
    pushToast(state, '已提起干粉灭火器（拔销就绪）', 'cyan', '对准明火根部按住 Space（或点按喷射按钮）扑灭初期火源！', 3.8);
    events.push({ type: 'pickup_extinguisher', x: it.x, y: it.y, z: it.z, label: '装备干粉灭火器' });
    return;
  }

  if (it.kind === 'balcony_window') {
    state.balconyWindowOpen = true;
    p.handActionTimer = 1.2;
    p.handActionType = 'wave';

    if (state.scenarioId === 'shelter_in_place') {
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
        recordDecision(state, {
          id: 'call_119',
          good: true,
          title: '在阳台上风口拨打 119 报清位置并挥手呼救',
          detail: '准确报出“4 号宿舍楼 402 室、有人被困、门外浓烟大火”，并挥舞鲜艳衣物引导消防云梯定位！',
        });
        pushToast(
          state,
          '119 已接警！消防云梯正火速赶来！',
          'emerald',
          `留在阳台上风口保持低姿呼吸新鲜空气，坚持 ${Math.ceil(state.rescueTimerSec)} 秒即获救！`,
          4.8
        );
        events.push({ type: 'window_call_119', x: it.x, y: it.y, z: it.z, label: '已拨打 119 呼救' });
      }
    } else {
      pushToast(state, '阳台窗已打开换气（切勿跳楼！）', 'cyan', '4 层跳楼极易致命！门温若正常请优先沿安全疏散楼梯撤离！', 3.6);
    }
  }
}
