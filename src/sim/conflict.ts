import { CONFLICT_BOX, LANE_DEFS } from '../config/constants';
import type {
  ConflictZoneState,
  DirectionAxis,
  LaneId,
  SignalState,
  SimEntity,
} from './types';

export interface EffectiveLaneGeometry {
  id: LaneId;
  axis: DirectionAxis;
  fixedCoord: number;
  dir: 1 | -1;
  spawnPos: number;
  despawnPos: number;
  stopLine: number;
  congestionWarnCount: number;
  width: number;
}

/**
 * 根据关卡是否反转南北人流，返回该车道的有效行驶方向、出生/离开点及停车线。
 */
export function getEffectiveLane(
  laneId: LaneId,
  reversePedestrianFlow: boolean
): EffectiveLaneGeometry {
  const base = LANE_DEFS[laneId];
  if (base.axis === 'NS' && reversePedestrianFlow) {
    return {
      id: base.id,
      axis: base.axis,
      fixedCoord: base.fixedCoord,
      dir: 1,
      spawnPos: 108,
      despawnPos: 832,
      stopLine: 262,
      congestionWarnCount: base.congestionWarnCount,
      width: base.width,
    };
  }
  return {
    id: base.id,
    axis: base.axis,
    fixedCoord: base.fixedCoord,
    dir: base.defaultDir,
    spawnPos: base.spawnPos,
    despawnPos: base.despawnPos,
    stopLine: base.stopLine,
    congestionWarnCount: base.congestionWarnCount,
    width: base.width,
  };
}

/**
 * 判断实体在指定 pos 处是否与路口核心冲突区重叠。
 */
export function isPositionInConflictBox(
  axis: DirectionAxis,
  pos: number,
  length: number
): boolean {
  const half = length / 2;
  const minEdge = pos - half;
  const maxEdge = pos + half;
  if (axis === 'EW') {
    return maxEdge > CONFLICT_BOX.minX && minEdge < CONFLICT_BOX.maxX;
  }
  return maxEdge > CONFLICT_BOX.minY && minEdge < CONFLICT_BOX.maxY;
}

export function isEntityInConflictBox(entity: SimEntity): boolean {
  return isPositionInConflictBox(entity.axis, entity.pos, entity.length);
}

/**
 * 统计当前所有实体对冲突区的占用状态。
 * 冲突区互斥不变量要求：永远不会同时存在 EW 与 NS 方向的占用者。
 */
export function computeConflictZone(entities: readonly SimEntity[]): ConflictZoneState {
  const occupantIds: string[] = [];
  let hasEW = false;
  let hasNS = false;

  for (const e of entities) {
    if (isEntityInConflictBox(e)) {
      occupantIds.push(e.id);
      if (e.axis === 'EW') hasEW = true;
      else hasNS = true;
    }
  }

  let owner: 'NONE' | DirectionAxis = 'NONE';
  if (hasEW && !hasNS) owner = 'EW';
  else if (hasNS && !hasEW) owner = 'NS';
  else if (hasEW && hasNS) {
    // 理论上受严格互斥门禁保护永不会发生；若外部构造非法状态则标记 EW 便于检测
    owner = 'EW';
  }

  return { owner, occupantIds };
}

/**
 * 检查当前信号灯相位是否允许该实体进入冲突区。
 */
export function doesSignalAllowEntry(signal: SignalState, entity: SimEntity): boolean {
  if (entity.axis === 'EW') {
    if (signal.phase === 'EW_GREEN') return true;
    // 校巴绿波：仅当没有正在进行的 NS 绿灯或黄灯时可提前放行，但仍须遵守冲突区互斥
    if (entity.priorityGranted && signal.phase !== 'NS_GREEN' && signal.phase !== 'NS_YELLOW') {
      return true;
    }
    return false;
  }
  return signal.phase === 'NS_GREEN';
}

/**
 * 判断实体前端是否已经越过停车线（意味着已进入或穿过路口，无需在停车线前急停）。
 */
export function isPastStopLine(
  pos: number,
  dir: 1 | -1,
  length: number,
  stopLine: number
): boolean {
  const front = pos + dir * (length / 2);
  return dir === 1 ? front > stopLine + 0.5 : front < stopLine - 0.5;
}
