import { STAIR_END_X, STAIR_START_X } from '../config/constants';
import { DORM_FLOOR_WALLS, WallRect } from '../config/scenarios';
import { DoorState, FireState, InteractableState } from './types';

function resolveCircleVsAabb(
  x: number,
  z: number,
  r: number,
  box: { minX: number; maxX: number; minZ: number; maxZ: number }
): { x: number; z: number } {
  const closestX = Math.max(box.minX, Math.min(x, box.maxX));
  const closestZ = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - closestX;
  const dz = z - closestZ;
  const distSq = dx * dx + dz * dz;

  if (distSq >= r * r) {
    return { x, z };
  }

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    const push = r - dist;
    return {
      x: x + (dx / dist) * push,
      z: z + (dz / dist) * push,
    };
  }

  // 圆心恰好落在盒子内部时，沿最短穿透轴推出
  const leftPen = Math.abs(x - box.minX);
  const rightPen = Math.abs(box.maxX - x);
  const topPen = Math.abs(z - box.minZ);
  const botPen = Math.abs(box.maxZ - z);
  const minPen = Math.min(leftPen, rightPen, topPen, botPen);
  if (minPen === leftPen) return { x: box.minX - r, z };
  if (minPen === rightPen) return { x: box.maxX + r, z };
  if (minPen === topPen) return { x, z: box.minZ - r };
  return { x, z: box.maxZ + r };
}

/**
 * 建筑地面海拔高度（米）：
 * - |x| <= STAIR_START_X (26.8)：4F 宿舍与 52m 长走廊平层 (y = 0)
 * - 26.8 < |x| <= 31.2：3D 防烟混凝土疏散楼梯间连续下行阶梯 (y = 0 -> -2.55m)
 * - |x| > 31.2：1F 推杆逃生门前平台 (y = -2.55m)
 */
export function getFloorElevation(x: number): number {
  const ax = Math.abs(x);
  if (ax <= STAIR_START_X) return 0;
  if (ax >= STAIR_END_X) return -2.55;
  return -((ax - STAIR_START_X) / (STAIR_END_X - STAIR_START_X)) * 2.55;
}

export function getClosedDoorBox(door: DoorState): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const halfThick = 0.16;
  const halfW = door.width * 0.5;
  if (door.axis === 'x') {
    return {
      minX: door.x - halfW,
      maxX: door.x + halfW,
      minZ: door.z - halfThick,
      maxZ: door.z + halfThick,
    };
  }
  return {
    minX: door.x - halfThick,
    maxX: door.x + halfThick,
    minZ: door.z - halfW,
    maxZ: door.z + halfW,
  };
}

/**
 * 带滑墙处理的 2D 圆形碰撞求解器：
 * 确保玩家与同伴绝不穿墙、绝不穿透未开启的门、家具、电动车骨架、接水盆或杂物堆！
 */
export function resolvePlayerMovement(
  targetX: number,
  targetZ: number,
  radius: number,
  doors: readonly DoorState[],
  walls: readonly WallRect[] = DORM_FLOOR_WALLS,
  extras?: {
    fires?: readonly FireState[];
    interactables?: readonly InteractableState[];
  }
): { x: number; z: number } {
  let x = targetX;
  let z = targetZ;

  for (let pass = 0; pass < 2; pass++) {
    for (const w of walls) {
      const res = resolveCircleVsAabb(x, z, radius, w);
      x = res.x;
      z = res.z;
    }
    for (const d of doors) {
      if (d.isOpen) continue;
      const res = resolveCircleVsAabb(x, z, radius, getClosedDoorBox(d));
      x = res.x;
      z = res.z;

      // 违规杂物锁堵门前的纸箱堆实体碰撞盒（防穿进纸箱堆！）
      if (d.blockedByClutter) {
        const inwardX = d.role === 'west_exit' ? d.x + 0.62 : d.x - 0.62;
        const clutterBox = {
          minX: inwardX - 0.42,
          maxX: inwardX + 0.42,
          minZ: d.z - 0.82,
          maxZ: d.z + 0.82,
        };
        const cRes = resolveCircleVsAabb(x, z, radius, clutterBox);
        x = cRes.x;
        z = cRes.z;
      }
    }

    // 焦黑电动车骨架实体碰撞（走廊宽 4.6m，留足两侧 1.8m 通行，绝不穿车轮！）
    if (extras?.fires) {
      for (const f of extras.fires) {
        if (!f.electrical) continue;
        const bikeBox = {
          minX: f.x - 0.7,
          maxX: f.x + 0.7,
          minZ: f.z - 0.26,
          maxZ: f.z + 0.26,
        };
        const bRes = resolveCircleVsAabb(x, z, radius, bikeBox);
        x = bRes.x;
        z = bRes.z;
      }
    }

    // 走廊蓝色接水盆实体碰撞（未用前防踩进水盆穿模）
    if (extras?.interactables) {
      for (const it of extras.interactables) {
        if (it.used || it.kind !== 'water_bucket') continue;
        const tubBox = {
          minX: it.x - 0.34,
          maxX: it.x + 0.34,
          minZ: it.z - 0.34,
          maxZ: it.z + 0.34,
        };
        const tRes = resolveCircleVsAabb(x, z, radius, tubBox);
        x = tRes.x;
        z = tRes.z;
      }
    }
  }

  return { x, z };
}
