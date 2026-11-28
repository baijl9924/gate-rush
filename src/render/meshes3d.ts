import * as THREE from 'three';
import { LANE_CENTERS } from '../config/constants';
import { EntityKind, RoadEntity } from '../sim/types';
import { createTelegraphChevronShader } from './shaders3d';
import {
  createOutputPortalPlaqueTexture,
  createPortalBannerTexture,
  ShuttleVisorCanvas,
} from './textures3d';

// 共享几何体与材质（全部标记 name='shared'，实体回收时绝不误销毁）
const sharedObsidianMat = new THREE.MeshStandardMaterial({
  color: 0x0b1220,
  roughness: 0.25,
  metalness: 0.75,
  name: 'shared',
});
const sharedCrimsonLaserMat = new THREE.MeshStandardMaterial({
  color: 0xff2244,
  emissive: 0xff1133,
  emissiveIntensity: 2.3,
  roughness: 0.2,
  name: 'shared',
});
const sharedVioletMat = new THREE.MeshStandardMaterial({
  color: 0x4c1d95,
  emissive: 0x9333ea,
  emissiveIntensity: 0.9,
  roughness: 0.28,
  metalness: 0.5,
  name: 'shared',
});
const sharedTealMat = new THREE.MeshStandardMaterial({
  color: 0x0f766e,
  emissive: 0x14b8a6,
  emissiveIntensity: 0.75,
  roughness: 0.25,
  metalness: 0.6,
  name: 'shared',
});
const sharedAmberMat = new THREE.MeshStandardMaterial({
  color: 0xf59e0b,
  emissive: 0xf59e0b,
  emissiveIntensity: 1.5,
  roughness: 0.25,
  name: 'shared',
});
const sharedCatHoloMat = new THREE.MeshStandardMaterial({
  color: 0xf97316,
  emissive: 0xfb923c,
  emissiveIntensity: 1.15,
  roughness: 0.3,
  name: 'shared',
});
const sharedCatCoreMat = new THREE.MeshStandardMaterial({
  color: 0xfef3c7,
  emissive: 0xfde047,
  emissiveIntensity: 0.9,
  name: 'shared',
});
const sharedChromeMat = new THREE.MeshStandardMaterial({
  color: 0x334155,
  roughness: 0.2,
  metalness: 0.85,
  name: 'shared',
});

export interface CockpitRig {
  root: THREE.Group;
  bankPivot: THREE.Group;
  plasmaMat: THREE.MeshStandardMaterial;
  shieldAuraMesh: THREE.Mesh;
}

/**
 * 第一视角赛博光梭双翼全息驾驶舱（完全摆脱交通工具感，纯粹科幻光梭穿梭！）：
 * 两侧悬浮黑曜石流线能量翼 + 发光等离子翼刃 + 中央全息算力投影屏（TOK/S + 音频律动频谱）
 */
export function createShuttleCockpit(visor: ShuttleVisorCanvas): CockpitRig {
  const root = new THREE.Group();
  root.position.set(0, -0.64, -1.16);

  const bankPivot = new THREE.Group();
  root.add(bankPivot);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x0b1322,
    roughness: 0.22,
    metalness: 0.78,
  });
  const plasmaMat = new THREE.MeshStandardMaterial({
    color: 0x76b900,
    emissive: 0x76b900,
    emissiveIntensity: 1.8,
    roughness: 0.15,
  });

  // 中央楔形光梭鼻锥基座
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.42), hullMat);
  nose.position.set(0, -0.09, -0.08);
  nose.rotation.x = 0.2;
  bankPivot.add(nose);

  // 左右悬浮赛博能量机翼 + 等离子发光刃
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.055, 0.28), hullMat);
    wing.position.set(side * 0.56, -0.02, 0.02);
    wing.rotation.z = side * -0.22;
    wing.rotation.y = side * -0.26;
    bankPivot.add(wing);

    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.024, 0.04), plasmaMat);
    blade.position.set(side * 0.56, 0.015, -0.09);
    blade.rotation.z = side * -0.22;
    blade.rotation.y = side * -0.26;
    bankPivot.add(blade);

    // 翼尖悬浮能量棱镜
    const tip = new THREE.Mesh(new THREE.OctahedronGeometry(0.058, 0), plasmaMat);
    tip.position.set(side * 0.84, 0.07, -0.02);
    bankPivot.add(tip);
  }

  // 中央全息透明悬浮算力仪表盘
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.03), hullMat);
  frame.position.set(0, 0.11, 0.0);
  frame.rotation.x = -0.3;
  bankPivot.add(frame);

  const visorScreen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.21),
    new THREE.MeshBasicMaterial({ map: visor.texture })
  );
  visorScreen.position.set(0, 0.11, 0.018);
  visorScreen.rotation.x = -0.3;
  bankPivot.add(visorScreen);

  // 底部横向发光脉冲条
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.022, 0.025), plasmaMat);
  bar.position.set(0, -0.015, 0.04);
  bankPivot.add(bar);

  // ROOT 权限护盾激活时的六边形全息防护光环
  const shieldAuraMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.72, 6),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  shieldAuraMesh.position.set(0, 0.52, -0.35);
  shieldAuraMesh.visible = false;
  root.add(shieldAuraMesh);

  return { root, bankPivot, plasmaMat, shieldAuraMesh };
}

export interface ChaseShuttleRig {
  root: THREE.Group;
  coreRing: THREE.Object3D;
  thrusters: THREE.Mesh[];
  shieldDome: THREE.Mesh;
}

/**
 * 追尾第三视角：TRON 风格悬浮三角赛博光梭（按 V 切换时可见）！
 */
export function createChaseShuttleMesh(): ChaseShuttleRig {
  const root = new THREE.Group();

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.2,
    metalness: 0.85,
  });
  const neonMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
  });
  const greenCoreMat = new THREE.MeshStandardMaterial({
    color: 0x76b900,
    emissive: 0x76b900,
    emissiveIntensity: 2.2,
  });

  // 锐利三角流线机头
  const fuselageGeo = new THREE.ConeGeometry(0.58, 2.2, 4);
  fuselageGeo.rotateX(-Math.PI / 2);
  fuselageGeo.rotateZ(Math.PI / 4);
  const fuselage = new THREE.Mesh(fuselageGeo, hullMat);
  fuselage.scale.set(1.2, 0.48, 1.0);
  fuselage.position.set(0, 0.62, -0.05);
  root.add(fuselage);

  // 双侧发光等离子翼刃
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 1.15), hullMat);
    wing.position.set(side * 0.62, 0.54, 0.24);
    wing.rotation.y = side * -0.32;
    wing.rotation.z = side * -0.14;
    root.add(wing);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.12), neonMat);
    trim.position.set(side * 0.66, 0.56, 0.78);
    trim.rotation.y = side * -0.32;
    root.add(trim);
  }

  // 悬浮旋转算力核心光环
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.045, 8, 20), greenCoreMat);
  coreRing.position.set(0, 0.78, 0.35);
  root.add(coreRing);

  // 双离子推进尾焰
  const thrusters: THREE.Mesh[] = [];
  const flameGeo = new THREE.ConeGeometry(0.14, 1.15, 8);
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (const sx of [-0.26, 0.26]) {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(sx, 0.54, 1.38);
    root.add(f);
    thrusters.push(f);
  }

  // ROOT 护盾六边形球罩
  const shieldDome = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.38, 1),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.25,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  shieldDome.position.set(0, 0.72, 0.1);
  shieldDome.visible = false;
  root.add(shieldDome);

  return { root, coreRing, thrusters, shieldDome };
}

export interface RoadEntityMesh {
  group: THREE.Group;
  spinTarget?: THREE.Object3D;
  blinkerLeft?: THREE.Mesh;
  blinkerRight?: THREE.Mesh;
  telegraphPlane?: THREE.Mesh;
  telegraphMat?: THREE.ShaderMaterial;
}

/**
 * 构建赛博 GPU 世界全套 3D 障碍物与能量晶体（绝无传统汽车/街道元素！）。
 */
export function createRoadEntityMesh(entity: RoadEntity): RoadEntityMesh {
  const group = new THREE.Group();
  const kind: EntityKind = entity.kind;

  if (kind === 'firewall') {
    // 巨型红色防火墙安全巨石（压迫感十足！）
    const monolith = new THREE.Mesh(new THREE.BoxGeometry(2.44, 3.15, 9.0), sharedObsidianMat);
    monolith.position.set(0, 1.65, 0);
    group.add(monolith);

    // 三层炽红激光封锁条
    for (const ly of [0.65, 1.65, 2.65]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.54, 0.16, 9.12), sharedCrimsonLaserMat);
      strip.position.set(0, ly, 0);
      group.add(strip);
    }

    // 尾部垂直红色 X 封锁预警边框
    const backFrame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 0.12), sharedCrimsonLaserMat);
    backFrame.position.set(0, 1.65, 4.54);
    group.add(backFrame);
    const backCore = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.1, 0.16), sharedObsidianMat);
    backCore.position.set(0, 1.65, 4.56);
    group.add(backCore);

    return { group };
  }

  if (kind === 'memleak' || kind === 'gcblock') {
    const isGc = kind === 'gcblock';
    const accentMat = isGc ? sharedTealMat : sharedVioletMat;

    const base = new THREE.Mesh(new THREE.BoxGeometry(1.98, 1.55, 4.4), sharedObsidianMat);
    base.position.set(0, 0.92, 0);
    group.add(base);

    const glowCage = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.24, 4.48), accentMat);
    glowCage.position.set(0, 1.48, 0);
    group.add(glowCage);

    const lowCage = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.18, 4.48), accentMat);
    lowCage.position.set(0, 0.36, 0);
    group.add(lowCage);

    // 顶部悬浮旋转数据核心
    const spinTarget = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      isGc ? sharedAmberMat : sharedVioletMat
    );
    spinTarget.position.set(0, 2.05, 0);
    group.add(spinTarget);

    return { group, spinTarget };
  }

  if (kind === 'bugdrone') {
    // 悬浮飘移 Bug 故障无人机（带旋转等离子环 + 预告切线箭头）
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 0), sharedObsidianMat);
    core.scale.set(1.15, 0.75, 1.65);
    core.position.set(0, 1.15, 0);
    group.add(core);

    const spinTarget = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.08, 8, 16), sharedAmberMat);
    spinTarget.rotation.x = Math.PI / 2;
    spinTarget.position.set(0, 1.15, 0);
    group.add(spinTarget);

    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.18, 0.12), sharedCrimsonLaserMat);
    eye.position.set(0, 1.15, 0.92);
    group.add(eye);

    const blinkMatL = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xffa000,
      emissiveIntensity: 0,
    });
    const blinkMatR = blinkMatL.clone();
    const blinkerLeft = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), blinkMatL);
    blinkerLeft.position.set(-0.78, 1.25, 0.45);
    group.add(blinkerLeft);

    const blinkerRight = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), blinkMatR);
    blinkerRight.position.set(0.78, 1.25, 0.45);
    group.add(blinkerRight);

    const telegraphMat = createTelegraphChevronShader();
    const telegraphPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.2), telegraphMat);
    telegraphPlane.rotation.x = -Math.PI / 2;
    telegraphPlane.position.set(0, 0.08, 0.2);
    telegraphPlane.visible = false;
    group.add(telegraphPlane);

    return { group, spinTarget, blinkerLeft, blinkerRight, telegraphPlane, telegraphMat };
  }

  if (kind === 'glitchcat') {
    // 躺平死循环全息电猫 while(true) + 发光脉冲环
    const halo = new THREE.Mesh(
      new THREE.RingGeometry(0.72, 0.96, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    halo.rotation.x = -Math.PI / 2;
    halo.position.y = 0.05;
    group.add(halo);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.42, 0.62), sharedCatHoloMat);
    body.position.set(0, 0.26, 0);
    group.add(body);

    const core = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.66), sharedCatCoreMat);
    core.position.set(0, 0.24, 0);
    group.add(core);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 0.38), sharedCatHoloMat);
    head.position.set(0.46, 0.4, 0);
    group.add(head);

    for (const ez of [-0.12, 0.12]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.18, 4), sharedCatHoloMat);
      ear.position.set(0.5, 0.64, ez);
      group.add(ear);
    }

    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.56, 8), sharedCatHoloMat);
    tail.rotation.z = 0.6;
    tail.position.set(-0.56, 0.46, 0);
    group.add(tail);

    return { group, spinTarget: tail };
  }

  if (kind === 'laserbar') {
    // 语法报错低空红色激光栏（可跳跃飞跃或超频粉碎！）
    for (const sx of [-0.88, 0.88]) {
      const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.82, 8), sharedChromeMat);
      emitter.position.set(sx, 0.41, 0);
      group.add(emitter);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.18, 0.18), sharedCrimsonLaserMat);
    beam.position.set(0, 0.62, 0);
    group.add(beam);
    const lowerBeam = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.1, 0.1), sharedCrimsonLaserMat);
    lowerBeam.position.set(0, 0.3, 0);
    group.add(lowerBeam);
    return { group };
  }

  if (kind === 'lagstrip') {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 0.92), sharedAmberMat);
    strip.position.y = 0.11;
    group.add(strip);
    for (let sx = -1.0; sx <= 1.0; sx += 0.5) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.95), sharedObsidianMat);
      bar.position.set(sx, 0.11, 0);
      group.add(bar);
    }
    return { group };
  }

  if (kind === 'heatzone') {
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(1.38, 20),
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 1.5,
        transparent: true,
        opacity: 0.72,
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.scale.set(0.95, 1.45, 1);
    disc.position.y = 0.04;
    group.add(disc);
    return { group };
  }

  if (kind === 'ddos') {
    // 慢速飘浮 DDoS 碎片方阵（可起跳越过）
    const cluster = new THREE.Group();
    cluster.position.y = 0.46;
    const offsets = [
      [-0.42, 0.0, -0.25],
      [0.42, 0.08, 0.18],
      [0.0, 0.24, -0.05],
    ];
    for (const [ox, oy, oz] of offsets) {
      const cube = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.52, 0.52),
        entity.colorIndex % 2 === 0 ? sharedCrimsonLaserMat : sharedVioletMat
      );
      cube.position.set(ox, oy, oz);
      cube.rotation.set(ox, oy, oz);
      cluster.add(cube);
    }
    group.add(cluster);
    return { group, spinTarget: cluster };
  }

  // 能量补给品：液冷算力晶体 (`crystal`) 与 ROOT 超级权限密钥 (`rootkey`)
  const isCrystal = kind === 'crystal';
  const beamColor = isCrystal ? 0x22d3ee : 0x76b900;
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.44, 5.8, 12, 1, true),
    new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.26,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  beam.position.y = 2.9;
  group.add(beam);

  const spinTarget = new THREE.Group();
  spinTarget.position.y = 1.1;
  group.add(spinTarget);

  if (isCrystal) {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.48, 0),
      new THREE.MeshStandardMaterial({
        color: 0x67e8f9,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.9,
        roughness: 0.1,
        metalness: 0.4,
      })
    );
    gem.scale.set(0.82, 1.35, 0.82);
    spinTarget.add(gem);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.62, 0.04, 8, 20),
      new THREE.MeshBasicMaterial({ color: 0x76b900 })
    );
    ring.rotation.x = Math.PI / 3;
    spinTarget.add(ring);
  } else {
    const shieldCore = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.46, 0),
      new THREE.MeshStandardMaterial({
        color: 0x76b900,
        emissive: 0x4ade80,
        emissiveIntensity: 1.9,
        roughness: 0.15,
      })
    );
    spinTarget.add(shieldCore);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(0.68, 0.055, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    spinTarget.add(halo);
  }

  return { group, spinTarget };
}

export interface SignalGantryRig {
  group: THREE.Group;
  redMat: THREE.MeshStandardMaterial;
  yellowMat: THREE.MeshStandardMaterial;
  greenMat: THREE.MeshStandardMaterial;
  redBlockers: THREE.Group;
  gapMarker: THREE.Mesh;
}

/**
 * 赛博 API 限流安全闸门龙门架（200 OK / 429 WARN / 503 BLOCK）：
 * 503 红灯时降下全息红色激光封锁网，唯独在代理后门通道亮起青色脉冲穿越门！
 */
export function createRateLimitGateMesh(openLaneOnRed: number): SignalGantryRig {
  const group = new THREE.Group();

  const postGeo = new THREE.BoxGeometry(0.52, 7.8, 0.52);
  for (const sx of [-6.95, 6.95]) {
    const post = new THREE.Mesh(postGeo, sharedChromeMat);
    post.position.set(sx, 3.9, 0);
    group.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.65, 0.65), sharedChromeMat);
  beam.position.set(0, 7.45, 0);
  group.add(beam);

  const redMat = new THREE.MeshStandardMaterial({
    color: 0x450a0a,
    emissive: 0xff1e42,
    emissiveIntensity: 0.1,
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0x451a03,
    emissive: 0xffb703,
    emissiveIntensity: 0.1,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    color: 0x052e16,
    emissive: 0x76b900,
    emissiveIntensity: 2.6,
  });

  const pod = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.35, 0.8), sharedObsidianMat);
  pod.position.set(0, 7.45, 0.35);
  group.add(pod);

  const rOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), redMat);
  rOrb.position.set(-1.55, 7.45, 0.8);
  group.add(rOrb);

  const yOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), yellowMat);
  yOrb.position.set(0, 7.45, 0.8);
  group.add(yOrb);

  const gOrb = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), greenMat);
  gOrb.position.set(1.55, 7.45, 0.8);
  group.add(gOrb);

  // 503 红灯激光封锁墙（空出代理后门通道）
  const redBlockers = new THREE.Group();
  for (let lane = 0; lane < 4; lane++) {
    if (lane === openLaneOnRed) continue;
    const lx = LANE_CENTERS[lane];
    for (const ly of [0.65, 1.45, 2.25]) {
      const laser = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.14, 0.14), sharedCrimsonLaserMat);
      laser.position.set(lx, ly, 0);
      redBlockers.add(laser);
    }
  }
  redBlockers.visible = false;
  group.add(redBlockers);

  // 青色代理后门通道全息门框
  const gapMarker = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 6.4),
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  gapMarker.rotation.x = -Math.PI / 2;
  gapMarker.position.set(LANE_CENTERS[openLaneOnRed], 0.06, 0);
  gapMarker.visible = false;
  group.add(gapMarker);

  return { group, redMat, yellowMat, greenMat, redBlockers, gapMarker };
}

/**
 * 赛道终点：宏伟发光量子「HTTP 200 OK · OUTPUT PORT」巨型星门！
 */
export function createOutputPortalMesh(): { group: THREE.Group; spinRing: THREE.Object3D } {
  const group = new THREE.Group();

  const neonGreenMat = new THREE.MeshStandardMaterial({
    color: 0x76b900,
    emissive: 0x76b900,
    emissiveIntensity: 2.2,
  });
  const neonCyanMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x22d3ee,
    emissiveIntensity: 2.0,
  });

  // 左右巨型量子门塔
  for (const sx of [-7.9, 7.9]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(2.4, 11.2, 2.4), sharedObsidianMat);
    tower.position.set(sx, 5.6, 0);
    group.add(tower);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 11.2, 2.52), neonGreenMat);
    trim.position.set(sx - Math.sign(sx) * 1.15, 5.6, 0);
    group.add(trim);
  }

  // 顶部能量主梁
  const beam = new THREE.Mesh(new THREE.BoxGeometry(19.2, 2.2, 2.8), sharedObsidianMat);
  beam.position.set(0, 10.6, 0);
  group.add(beam);

  // 「200 OK · OUTPUT PORT」发光匾额
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(7.8, 2.8),
    new THREE.MeshBasicMaterial({ map: createOutputPortalPlaqueTexture() })
  );
  plaque.position.set(0, 10.6, 1.48);
  group.add(plaque);

  // 中央旋转量子星门光环
  const spinRing = new THREE.Mesh(new THREE.TorusGeometry(6.6, 0.24, 12, 32), neonCyanMat);
  spinRing.position.set(0, 5.2, -0.2);
  group.add(spinRing);

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(13.2, 1.5),
    new THREE.MeshBasicMaterial({ map: createPortalBannerTexture() })
  );
  banner.position.set(0, 7.2, 1.25);
  group.add(banner);

  return { group, spinRing };
}
