import { DORM_FLOOR_WALLS, WallRect } from '../config/scenarios';
import { DoorState } from './types';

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
 * 确保玩家绝不穿墙、绝不穿透未开启的门或家具，且斜靠墙行走时丝滑不卡顿。
 */
export function resolvePlayerMovement(
  targetX: number,
  targetZ: number,
  radius: number,
  doors: readonly DoorState[],
  walls: readonly WallRect[] = DORM_FLOOR_WALLS
): { x: number; z: number } {
  let x = targetX;
  let z = targetZ;

  // 迭代 2 轮处理墙角双重碰撞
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
    }
  }

  return { x, z };
}
