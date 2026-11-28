import {
  CAT_ENTER_DURATION_SEC,
  ENTITY_SPECS,
  GAME_DURATION_SEC,
  LANE_DEFS,
  SPAWN_SAFE_CLEARANCE,
  WORLD_SIZE,
} from '../config/constants';
import type { LevelConfig } from '../config/levels';
import { getEffectiveLane } from './conflict';
import { nextRandom, nextRandomInt, nextRandomRange } from './prng';
import type { CatState, EntityKind, LaneId, SimEntity, SimState } from './types';

/**
 * 计算当前时间点的早高峰压力倍率（7:40 -> 8:00 逐步升温，7:52-7:59 达到峰值）。
 */
export function getTrafficPressure(elapsedSec: number): number {
  const progress = Math.max(0, Math.min(1, elapsedSec / GAME_DURATION_SEC));
  // 前 15 秒教学期节奏略柔和，随后稳步上升到 1.65x 高峰
  if (progress < 0.08) {
    return 0.8 + progress * 2.5;
  }
  return 1.0 + progress * 0.72;
}

/**
 * 检查某条车道出生点是否有足够安全空间，防止生成重叠。
 */
export function canSpawnOnLane(
  entities: readonly SimEntity[],
  lane: LaneId,
  kind: EntityKind,
  reversePedestrianFlow: boolean
): boolean {
  const geo = getEffectiveLane(lane, reversePedestrianFlow);
  const spec = ENTITY_SPECS[kind];
  const newHalf = spec.length / 2;

  for (const e of entities) {
    if (e.lane !== lane) continue;
    const minDist = newHalf + e.length / 2 + Math.max(spec.minGap, SPAWN_SAFE_CLEARANCE);
    if (Math.abs(e.pos - geo.spawnPos) < minDist) {
      return false;
    }
  }
  return true;
}

export function createEntity(
  state: SimState,
  level: LevelConfig,
  kind: EntityKind,
  lane: LaneId
): { entity: SimEntity; nextRngState: number; nextSeq: number } {
  const geo = getEffectiveLane(lane, level.reversePedestrianFlow);
  const spec = ENTITY_SPECS[kind];

  let rng = state.rngState;
  const colorPick = nextRandomInt(rng, 0, 5);
  rng = colorPick.nextState;

  let lateralOffset = 0;
  if (kind === 'student') {
    const lat = nextRandomRange(rng, -18, 18);
    rng = lat.nextState;
    lateralOffset = lat.value;
  }

  const speedMult =
    kind === 'student'
      ? level.pedestrianSpeedMultiplier
      : kind === 'ebike'
        ? level.reversePedestrianFlow
          ? 0.92
          : level.vehicleSpeedMultiplier
        : level.vehicleSpeedMultiplier;

  const id = `${kind}_${state.nextEntitySeq}`;
  const entity: SimEntity = {
    id,
    kind,
    lane,
    axis: geo.axis,
    dir: geo.dir,
    pos: geo.spawnPos,
    lateralOffset,
    speed: spec.baseSpeed * speedMult * 0.85,
    maxSpeed: spec.baseSpeed * speedMult,
    length: spec.length,
    width: spec.width,
    minGap: spec.minGap,
    waitTime: 0,
    inConflict: false,
    hasPassedStopLine: false,
    priorityGranted: false,
    colorVariant: colorPick.value,
    hasSuitcase: kind === 'student' && level.reversePedestrianFlow,
    hasUmbrella: kind === 'student' && level.theme === 'rainy',
    lateMarked: false,
  };

  return {
    entity,
    nextRngState: rng,
    nextSeq: state.nextEntitySeq + 1,
  };
}

/**
 * 选择电动车投放车道：潮汐通道开放时自动在常规道与潮汐道间均衡分流。
 */
export function pickEbikeLane(state: SimState, level: LevelConfig): LaneId | null {
  const tidalOpen = state.tidal.activeRemaining > 0;
  if (!tidalOpen) {
    return canSpawnOnLane(state.entities, 'NS_EBIKE', 'ebike', level.reversePedestrianFlow)
      ? 'NS_EBIKE'
      : null;
  }
  const canNormal = canSpawnOnLane(state.entities, 'NS_EBIKE', 'ebike', level.reversePedestrianFlow);
  const canTidal = canSpawnOnLane(state.entities, 'NS_TIDAL', 'ebike', level.reversePedestrianFlow);
  if (canNormal && canTidal) {
    return state.laneQueueCounts.NS_TIDAL <= state.laneQueueCounts.NS_EBIKE
      ? 'NS_TIDAL'
      : 'NS_EBIKE';
  }
  if (canTidal) return 'NS_TIDAL';
  if (canNormal) return 'NS_EBIKE';
  return null;
}

/**
 * 为校园猫选择一个有交通流的车道位置，让它从路边悠哉走上车道坐下。
 */
export function spawnCampusCat(
  state: SimState,
  level: LevelConfig
): { cat: CatState; nextRngState: number } {
  const candidates: LaneId[] = ['EW_EB_CAR', 'EW_WB_CAR', 'NS_PED', 'NS_EBIKE'];
  const pick = nextRandomInt(state.rngState, 0, candidates.length);
  const lane = candidates[pick.value];
  const geo = getEffectiveLane(lane, level.reversePedestrianFlow);
  const baseLane = LANE_DEFS[lane];

  let targetX: number;
  let targetY: number;
  let startX: number;
  let startY: number;
  let blockCoord: number;

  if (geo.axis === 'EW') {
    // 坐在路口核心区域内，逼停后方来车但不挡死对向出生点
    blockCoord = geo.dir === 1 ? 395 : 405;
    targetX = blockCoord;
    targetY = baseLane.fixedCoord;
    startX = blockCoord + (geo.dir === 1 ? -14 : 14);
    startY = geo.dir === 1 ? 548 : 252;
  } else {
    blockCoord = 400;
    targetX = baseLane.fixedCoord;
    targetY = blockCoord;
    startX = lane === 'NS_PED' ? 245 : 555;
    startY = 400;
  }

  const cat: CatState = {
    id: `cat_${state.tick}`,
    lane,
    axis: geo.axis,
    blockCoord,
    x: startX,
    y: startY,
    startX,
    startY,
    targetX,
    targetY,
    phase: 'entering',
    phaseTimer: CAT_ENTER_DURATION_SEC,
  };

  return { cat, nextRngState: pick.nextState };
}

/**
 * 随机挑选东行或西行车道。
 */
export function pickEwLane(
  rngState: number,
  kind: 'car' | 'taxi' | 'bus' | 'delivery'
): { lane: LaneId; nextRngState: number } {
  const r = nextRandom(rngState);
  const eastbound = r.value < 0.5;
  if (kind === 'delivery') {
    return {
      lane: eastbound ? 'EW_EB_DELIVERY' : 'EW_WB_DELIVERY',
      nextRngState: r.nextState,
    };
  }
  return {
    lane: eastbound ? 'EW_EB_CAR' : 'EW_WB_CAR',
    nextRngState: r.nextState,
  };
}

/**
 * 地铁出站 / 放假下课脉冲生成多波学生和电动车。
 */
export function spawnPulseWave(state: SimState, level: LevelConfig): void {
  const geoPed = getEffectiveLane('NS_PED', level.reversePedestrianFlow);
  const pedSpec = ENTITY_SPECS.student;
  const stepGap = pedSpec.length + pedSpec.minGap + 6;

  // 沿着出生点后方依次错位排入，确保零重叠
  let pedSpawned = 0;
  for (let i = 0; i < level.waveStudentBurst; i++) {
    const candidatePos = geoPed.spawnPos - geoPed.dir * i * stepGap;
    const clampedPos =
      geoPed.dir === -1
        ? Math.min(WORLD_SIZE + 90, candidatePos)
        : Math.max(-20, candidatePos);
    const conflict = state.entities.some(
      (e) =>
        e.lane === 'NS_PED' &&
        Math.abs(e.pos - clampedPos) < (e.length + pedSpec.length) / 2 + pedSpec.minGap + 4
    );
    if (!conflict) {
      const created = createEntity(state, level, 'student', 'NS_PED');
      created.entity.pos = clampedPos;
      state.entities.push(created.entity);
      state.rngState = created.nextRngState;
      state.nextEntitySeq = created.nextSeq;
      pedSpawned++;
    }
  }

  const ebikeSpec = ENTITY_SPECS.ebike;
  const ebikeGap = ebikeSpec.length + ebikeSpec.minGap + 8;
  for (let i = 0; i < level.waveEbikeBurst; i++) {
    const lane: LaneId =
      state.tidal.activeRemaining > 0 && i % 2 === 1 ? 'NS_TIDAL' : 'NS_EBIKE';
    const geo = getEffectiveLane(lane, level.reversePedestrianFlow);
    const candidatePos = geo.spawnPos - geo.dir * Math.floor(i / (state.tidal.activeRemaining > 0 ? 2 : 1)) * ebikeGap;
    const conflict = state.entities.some(
      (e) =>
        e.lane === lane &&
        Math.abs(e.pos - candidatePos) < (e.length + ebikeSpec.length) / 2 + ebikeSpec.minGap + 4
    );
    if (!conflict) {
      const created = createEntity(state, level, 'ebike', lane);
      created.entity.pos = candidatePos;
      state.entities.push(created.entity);
      state.rngState = created.nextRngState;
      state.nextEntitySeq = created.nextSeq;
    }
  }

  if (pedSpawned > 0) {
    state.events.push({ type: 'SUBWAY_WAVE' });
    state.announcement = {
      text: level.reversePedestrianFlow
        ? '下课铃响！拉杆箱大军涌出南门'
        : '地铁 B 口到站！大波早八人涌来',
      tone: 'info',
      ttl: 3.4,
    };
  }
}
