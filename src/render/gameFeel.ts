import * as THREE from 'three';

export type FeedbackTier = 'small' | 'medium' | 'large';

export interface CameraShakeOutput {
  offsetX: number;
  offsetY: number;
  offsetZ: number;
}

interface PopSpring {
  target: string;
  timer: number;
  duration: number;
  intensity: number;
}

/**
 * 引擎无关的 Game Feel（手感/果汁感）控制器：
 * 严格遵循 game-feel 规范：
 * 1. Trauma^2 + 非谐正弦叠加震屏（纯视觉偏移，不干扰物理碰撞与点击，永不产生随机噪点抖动）；
 * 2. 可重叠安全 Hit-Stop（仅最新一次触发恢复 timeScale，且按真实未缩放时间衰减）；
 * 3. 体积守恒 Squash & Stretch 弹性缩放（结束必精确回归 1.0）；
 * 4. 支持无障碍减弱动态开关（reduceMotion）。
 */
export class GameFeelController {
  public trauma = 0;
  public readonly decay = 1.45; // 每真实秒衰减量
  public maxOffset = new THREE.Vector3(1.15, 0.55, 0.85);
  public shakeStrength = 1.0; // 无障碍强度 0..1
  public reduceMotion = false;

  private waveClock = 0;
  private hitStopId = 0;
  private hitStopRemaining = 0;
  private hitStopSlowScale = 1.0;
  private pops = new Map<string, PopSpring>();

  public setReduceMotion(reduce: boolean): void {
    this.reduceMotion = reduce;
    this.shakeStrength = reduce ? 0 : 1;
    if (reduce) {
      this.trauma = 0;
      this.hitStopRemaining = 0;
      this.hitStopSlowScale = 1.0;
    }
  }

  public addTrauma(amount: number): void {
    if (this.reduceMotion || this.shakeStrength <= 0) return;
    this.trauma = Math.min(1, Math.max(0, this.trauma + amount));
  }

  /**
   * 重叠安全 Hit-Stop：连续触发时延长冻结，并保证只有最后一次负责恢复 timeScale=1.0。
   */
  public triggerHitStop(durationSec: number, slowScale = 0.12): number {
    if (this.reduceMotion) return this.hitStopId;
    const clampedDuration = Math.min(0.14, Math.max(0, durationSec));
    if (clampedDuration <= 0) return this.hitStopId;
    this.hitStopId += 1;
    this.hitStopRemaining = Math.max(this.hitStopRemaining, clampedDuration);
    this.hitStopSlowScale = slowScale;
    return this.hitStopId;
  }

  public triggerPop(targetKey: string, intensity = 0.28, duration = 0.22): void {
    if (this.reduceMotion) return;
    // 复用/重置同一对象的弹窗动画，防止双动画打架导致缩放漂移
    this.pops.set(targetKey, {
      target: targetKey,
      timer: 0,
      duration,
      intensity,
    });
  }

  /**
   * 按分级反馈表一键触发对应强度的视觉果汁包。
   */
  public triggerTier(tier: FeedbackTier, popKey?: string): void {
    if (tier === 'small') {
      this.addTrauma(0.14);
      if (popKey) this.triggerPop(popKey, 0.14, 0.16);
    } else if (tier === 'medium') {
      this.addTrauma(0.36);
      this.triggerHitStop(0.045, 0.25);
      if (popKey) this.triggerPop(popKey, 0.26, 0.22);
    } else {
      this.addTrauma(0.76);
      this.triggerHitStop(0.09, 0.15);
      if (popKey) this.triggerPop(popKey, 0.34, 0.28);
    }
  }

  public getTimeScale(): number {
    return this.hitStopRemaining > 0 ? this.hitStopSlowScale : 1.0;
  }

  /**
   * 以真实未缩放时间步进（确保震屏在 hit-stop 期间依然平滑衰减，不卡死偏心）。
   */
  public update(realDt: number): CameraShakeOutput {
    const dt = Math.max(0, Math.min(0.1, realDt));

    if (this.hitStopRemaining > 0) {
      this.hitStopRemaining = Math.max(0, this.hitStopRemaining - dt);
      if (this.hitStopRemaining === 0) {
        this.hitStopSlowScale = 1.0;
      }
    }

    // 推进所有 Squash & Stretch 弹簧
    for (const [key, pop] of this.pops) {
      pop.timer += dt;
      if (pop.timer >= pop.duration) {
        this.pops.delete(key);
      }
    }

    if (this.trauma <= 0 || this.shakeStrength <= 0) {
      this.trauma = 0;
      return { offsetX: 0, offsetY: 0, offsetZ: 0 };
    }

    this.trauma = Math.max(0, this.trauma - this.decay * dt);
    if (this.trauma === 0) {
      return { offsetX: 0, offsetY: 0, offsetZ: 0 };
    }

    const shake = this.trauma * this.trauma * this.shakeStrength;
    this.waveClock += dt * 32.0;

    return {
      offsetX: this.maxOffset.x * shake * Math.sin(this.waveClock * 1.7),
      offsetY: this.maxOffset.y * shake * Math.sin(this.waveClock * 2.3),
      offsetZ: this.maxOffset.z * shake * Math.sin(this.waveClock * 1.3),
    };
  }

  /**
   * 获取对象的体积守恒 Squash & Stretch 缩放向量（未激活或结束时精确返回 1,1,1）。
   */
  public getPopScale(targetKey: string): { sx: number; sy: number; sz: number } {
    const pop = this.pops.get(targetKey);
    if (!pop) return { sx: 1, sy: 1, sz: 1 };
    const t = Math.min(1, pop.timer / pop.duration);
    // 带回弹过冲的阻尼正弦，t=1 时精确归零
    const envelope = (1 - t) * Math.sin(t * Math.PI * 2.2) * pop.intensity;
    const sy = Math.max(0.7, 1 + envelope);
    const inv = 1 / Math.sqrt(sy);
    return { sx: inv, sy, sz: inv };
  }

  public reset(): void {
    this.trauma = 0;
    this.hitStopRemaining = 0;
    this.hitStopSlowScale = 1.0;
    this.pops.clear();
  }
}

interface BurstParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  ttl: number;
  scale: number;
  color: THREE.Color;
}

/**
 * 轻量化 3D InstancedMesh 粒子爆发与定向干粉射流系统：
 * - 直接写入 Float32Array 矩阵数组（零 Object3D.updateMatrix 四元数开销）
 * - 仅在 emit / emitJet 时写入并上传 instanceColor（零每帧全量色彩重传！）
 */
export class ParticleBurstSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: BurstParticle[] = [];
  private readonly capacity: number;
  private cursor = 0;
  private seed = 9001;
  private colorDirty = false;

  constructor(capacity = 140) {
    this.capacity = capacity;
    const geo = new THREE.OctahedronGeometry(0.052, 0);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < capacity; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        ttl: 0.6,
        scale: 1,
        color: new THREE.Color(0xffffff),
      });
      this.mesh.setMatrixAt(i, zeroMatrix);
      this.mesh.setColorAt(i, new THREE.Color(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private nextRand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  public emit(
    originX: number,
    originY: number,
    originZ: number,
    hexColors: number[],
    count: number,
    speed = 9.5
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.cursor;
      const p = this.particles[slot];
      this.cursor = (this.cursor + 1) % this.capacity;

      const angle = this.nextRand() * Math.PI * 2;
      const horiz = (0.35 + this.nextRand() * 0.85) * speed;
      const up = (0.55 + this.nextRand() * 0.95) * speed;

      p.active = true;
      p.pos.set(originX, originY, originZ);
      p.vel.set(Math.cos(angle) * horiz, up, Math.sin(angle) * horiz);
      p.age = 0;
      p.ttl = 0.42 + this.nextRand() * 0.36;
      p.scale = 0.65 + this.nextRand() * 0.8;
      p.color.setHex(hexColors[i % hexColors.length]);
      this.mesh.setColorAt(slot, p.color);
      this.colorDirty = true;
    }
  }

  /** 定向高压干粉喷射流（沿准星方向直击火焰根部，不糊镜头且极省算力） */
  public emitJet(
    originX: number,
    originY: number,
    originZ: number,
    dirX: number,
    dirY: number,
    dirZ: number,
    hexColors: number[],
    count: number,
    speed = 8.5,
    spread = 0.24
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.cursor;
      const p = this.particles[slot];
      this.cursor = (this.cursor + 1) % this.capacity;

      const sx = (this.nextRand() - 0.5) * spread;
      const sy = (this.nextRand() - 0.5) * spread * 0.7;
      const sz = (this.nextRand() - 0.5) * spread;
      const spd = speed * (0.82 + this.nextRand() * 0.38);

      p.active = true;
      p.pos.set(originX, originY, originZ);
      p.vel.set((dirX + sx) * spd, (dirY + sy) * spd + 1.1, (dirZ + sz) * spd);
      p.age = 0;
      p.ttl = 0.26 + this.nextRand() * 0.18;
      p.scale = 0.9 + this.nextRand() * 0.75;
      p.color.setHex(hexColors[i % hexColors.length]);
      this.mesh.setColorAt(slot, p.color);
      this.colorDirty = true;
    }
  }

  public update(dt: number): void {
    let dirty = false;
    const gravity = 22;
    const drag = Math.max(0, 1 - 1.8 * dt);
    const matArr = this.mesh.instanceMatrix.array as Float32Array;

    for (let i = 0; i < this.capacity; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.age += dt;
      const o = i * 16;
      if (p.age >= p.ttl) {
        p.active = false;
        matArr[o] = 0;
        matArr[o + 1] = 0;
        matArr[o + 2] = 0;
        matArr[o + 3] = 0;
        matArr[o + 4] = 0;
        matArr[o + 5] = 0;
        matArr[o + 6] = 0;
        matArr[o + 7] = 0;
        matArr[o + 8] = 0;
        matArr[o + 9] = 0;
        matArr[o + 10] = 0;
        matArr[o + 11] = 0;
        matArr[o + 12] = 0;
        matArr[o + 13] = -50;
        matArr[o + 14] = 0;
        matArr[o + 15] = 1;
        continue;
      }

      p.vel.y -= gravity * dt;
      p.vel.multiplyScalar(drag);
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.15) {
        p.pos.y = 0.15;
        p.vel.y *= -0.35;
      }

      const lifeLeft = 1 - p.age / p.ttl;
      const s = Math.max(0.001, p.scale * lifeLeft);
      matArr[o] = s;
      matArr[o + 1] = 0;
      matArr[o + 2] = 0;
      matArr[o + 3] = 0;
      matArr[o + 4] = 0;
      matArr[o + 5] = s;
      matArr[o + 6] = 0;
      matArr[o + 7] = 0;
      matArr[o + 8] = 0;
      matArr[o + 9] = 0;
      matArr[o + 10] = s;
      matArr[o + 11] = 0;
      matArr[o + 12] = p.pos.x;
      matArr[o + 13] = p.pos.y;
      matArr[o + 14] = p.pos.z;
      matArr[o + 15] = 1;
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.colorDirty && this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
      this.colorDirty = false;
    }
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
