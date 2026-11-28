import * as THREE from 'three';
import type { SimEntity } from '../sim/types';
import { createPulseRingShader } from './shaders3d';
import { createBadgeSprite } from './textures3d';

const CAR_COLORS = [0xf1f5f9, 0x3b82f6, 0xef4444, 0x475569, 0x6366f1];
const BACKPACK_COLORS = [0xf97316, 0x2563eb, 0xec4899, 0x10b981, 0x8b5cf6];
const SHIRT_COLORS = [0xf8fafc, 0x93c5fd, 0xfca5a5, 0xfde68a, 0xa7f3d0];
const UMBRELLA_COLORS = [0x0ea5e9, 0xf43f5e, 0xf59e0b, 0x10b981, 0x8b5cf6];
const DELIVERY_COLORS = [0xfacc15, 0x0284c7, 0xfacc15, 0x0ea5e9, 0xf97316];

// 共享基础几何体与材质（标记 shared 防止实体回收时被误销毁）
const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12);
wheelGeo.rotateX(Math.PI / 2);
wheelGeo.name = 'shared';
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
wheelMat.name = 'shared';
const glassMat = new THREE.MeshStandardMaterial({
  color: 0x1e293b,
  roughness: 0.14,
  metalness: 0.72,
});
glassMat.name = 'shared';
const headlightMat = new THREE.MeshStandardMaterial({
  color: 0xfef9c3,
  emissive: 0xfef08a,
  emissiveIntensity: 1.15,
});
headlightMat.name = 'shared';

export interface EntityMeshBundle {
  group: THREE.Group;
  /** 车身悬架容器（刹车点头 / 起步抬头 / 怠速微振） */
  bodyPivot?: THREE.Group;
  wheels?: THREE.Mesh[];
  brakeMat?: THREE.MeshStandardMaterial;
  busHaloMat?: THREE.ShaderMaterial;
  busHaloMesh?: THREE.Mesh;
  busPriorityMat?: THREE.ShaderMaterial;
  busPriorityMesh?: THREE.Mesh;
  busBadge?: THREE.Sprite;
  lateMarker?: THREE.Mesh;
  leftLeg?: THREE.Mesh;
  rightLeg?: THREE.Mesh;
  ebikeFrameMat?: THREE.MeshStandardMaterial;
  /** 纯视觉速度历史，用于计算加减速悬架俯仰 */
  prevSpeed: number;
  pitchAngle: number;
  wasPriority: boolean;
}

function buildCarMesh(entity: SimEntity, isTaxi: boolean): EntityMeshBundle {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const bodyColor = isTaxi ? 0x10b981 : CAR_COLORS[entity.colorVariant % CAR_COLORS.length];
  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.3,
    metalness: 0.38,
  });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.9, 2.1), bodyMat);
  chassis.position.set(0, 0.72, 0);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyPivot.add(chassis);

  const cabinMat = isTaxi
    ? new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35, metalness: 0.2 })
    : bodyMat;
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.72, 1.82), cabinMat);
  cabin.position.set(-0.2, 1.48, 0);
  cabin.castShadow = true;
  bodyPivot.add(cabin);

  const windShield = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.52, 1.88), glassMat);
  windShield.position.set(-0.2, 1.44, 0);
  bodyPivot.add(windShield);

  if (isTaxi) {
    const roofSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.26, 0.75),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.95,
      })
    );
    roofSign.position.set(-0.1, 1.98, 0);
    bodyPivot.add(roofSign);
  }

  const wheels: THREE.Mesh[] = [];
  for (const wx of [-1.25, 1.25]) {
    for (const wz of [-1.02, 1.02]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.38, wz);
      w.castShadow = true;
      group.add(w);
      wheels.push(w);
    }
  }

  for (const lz of [-0.66, 0.66]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.36), headlightMat);
    hl.position.set(2.12, 0.76, lz);
    bodyPivot.add(hl);
  }

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.2,
  });
  for (const lz of [-0.68, 0.68]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.38), brakeMat);
    bl.position.set(-2.12, 0.78, lz);
    bodyPivot.add(bl);
  }

  return { group, bodyPivot, wheels, brakeMat, prevSpeed: entity.speed, pitchAngle: 0, wasPriority: false };
}

function buildBusMesh(entity: SimEntity): EntityMeshBundle {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.28,
    metalness: 0.22,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.5 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(7.5, 2.35, 2.5), yellowMat);
  body.position.set(0, 1.55, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  bodyPivot.add(body);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(7.56, 0.22, 2.54), trimMat);
  stripe.position.set(0, 1.15, 0);
  bodyPivot.add(stripe);

  const windows = new THREE.Mesh(new THREE.BoxGeometry(7.1, 0.92, 2.55), glassMat);
  windows.position.set(0.12, 1.95, 0);
  bodyPivot.add(windows);

  const acMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  for (const ax of [-1.6, 1.2]) {
    const ac = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.32, 1.4), acMat);
    ac.position.set(ax, 2.86, 0);
    ac.castShadow = true;
    bodyPivot.add(ac);
  }

  for (const lz of [-0.85, 0.85]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.3, 0.42), headlightMat);
    hl.position.set(3.78, 0.9, lz);
    bodyPivot.add(hl);
  }

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xef4444,
    emissiveIntensity: 0.25,
  });
  for (const lz of [-0.85, 0.85]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.36, 0.36), brakeMat);
    bl.position.set(-3.78, 1.0, lz);
    bodyPivot.add(bl);
  }

  const wheels: THREE.Mesh[] = [];
  const busWheelGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.35, 14);
  busWheelGeo.rotateX(Math.PI / 2);
  for (const wx of [-2.2, 2.2]) {
    for (const wz of [-1.22, 1.22]) {
      const w = new THREE.Mesh(busWheelGeo, wheelMat);
      w.position.set(wx, 0.5, wz);
      w.castShadow = true;
      group.add(w);
      wheels.push(w);
    }
  }

  // 自定义 GLSL 脉冲能量环（金色提示环 & 翠绿绿波直通环）
  const haloPlane = new THREE.PlaneGeometry(10.2, 10.2);
  haloPlane.rotateX(-Math.PI / 2);

  const busHaloMat = createPulseRingShader(0xf59e0b, 1.35, 2.0);
  const busHaloMesh = new THREE.Mesh(haloPlane, busHaloMat);
  busHaloMesh.position.set(0, 0.13, 0);
  group.add(busHaloMesh);

  const busPriorityMat = createPulseRingShader(0x16c47f, 2.1, 2.4);
  const busPriorityMesh = new THREE.Mesh(haloPlane, busPriorityMat);
  busPriorityMesh.position.set(0, 0.15, 0);
  busPriorityMesh.visible = false;
  group.add(busPriorityMesh);

  const busBadge = createBadgeSprite('点击校巴 · 开绿波', '#D97706', '#FFFFFF', '#FEF08A');
  busBadge.position.set(0, 4.75, 0);
  group.add(busBadge);

  group.traverse((obj) => {
    obj.userData.hitType = 'bus';
    obj.userData.entityId = entity.id;
  });

  return {
    group,
    bodyPivot,
    wheels,
    brakeMat,
    busHaloMat,
    busHaloMesh,
    busPriorityMat,
    busPriorityMesh,
    busBadge,
    prevSpeed: entity.speed,
    pitchAngle: 0,
    wasPriority: entity.priorityGranted,
  };
}

function buildScooterMesh(entity: SimEntity, isDelivery: boolean): EntityMeshBundle {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const accentColor = isDelivery
    ? DELIVERY_COLORS[entity.colorVariant % DELIVERY_COLORS.length]
    : 0x0ea5e9;

  const frameMat = new THREE.MeshStandardMaterial({
    color: isDelivery ? 0x1e293b : accentColor,
    roughness: 0.4,
    metalness: 0.25,
  });

  const deck = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.85), frameMat);
  deck.position.set(0, 0.48, 0);
  deck.castShadow = true;
  bodyPivot.add(deck);

  const stem = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.95, 0.34), frameMat);
  stem.position.set(0.75, 0.95, 0);
  bodyPivot.add(stem);

  const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 1.05), wheelMat);
  handlebar.position.set(0.76, 1.38, 0);
  bodyPivot.add(handlebar);

  const hl = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.2, 0.24), headlightMat);
  hl.position.set(0.95, 1.1, 0);
  bodyPivot.add(hl);

  const wheels: THREE.Mesh[] = [];
  const scWheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 10);
  scWheelGeo.rotateX(Math.PI / 2);
  for (const wx of [-0.72, 0.78]) {
    const w = new THREE.Mesh(scWheelGeo, wheelMat);
    w.position.set(wx, 0.3, 0);
    group.add(w);
    wheels.push(w);
  }

  const riderBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.95, 0.72),
    new THREE.MeshStandardMaterial({
      color: isDelivery ? accentColor : 0x334155,
      roughness: 0.65,
    })
  );
  riderBody.position.set(0.05, 1.25, 0);
  riderBody.castShadow = true;
  bodyPivot.add(riderBody);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.36, 12, 10),
    new THREE.MeshStandardMaterial({
      color: isDelivery ? accentColor : 0xf8fafc,
      roughness: 0.25,
      metalness: 0.15,
    })
  );
  helmet.position.set(0.1, 1.98, 0);
  helmet.castShadow = true;
  bodyPivot.add(helmet);

  if (isDelivery) {
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.92, 0.92),
      new THREE.MeshStandardMaterial({
        color: accentColor,
        roughness: 0.35,
        metalness: 0.1,
      })
    );
    box.position.set(-0.82, 1.2, 0);
    box.castShadow = true;
    bodyPivot.add(box);
  }

  const lateMarker = buildLateMarker();
  lateMarker.position.set(0, 2.95, 0);
  lateMarker.visible = false;
  group.add(lateMarker);

  return {
    group,
    bodyPivot,
    wheels,
    lateMarker,
    ebikeFrameMat: isDelivery ? undefined : frameMat,
    prevSpeed: entity.speed,
    pitchAngle: 0,
    wasPriority: false,
  };
}

function buildStudentMesh(entity: SimEntity): EntityMeshBundle {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const shirtColor = SHIRT_COLORS[entity.colorVariant % SHIRT_COLORS.length];
  const packColor = BACKPACK_COLORS[entity.colorVariant % BACKPACK_COLORS.length];

  const legGeo = new THREE.BoxGeometry(0.24, 0.68, 0.24);
  const legMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const leftLeg = new THREE.Mesh(legGeo, legMat);
  leftLeg.position.set(0, 0.34, -0.18);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, legMat);
  rightLeg.position.set(0, 0.34, 0.18);
  rightLeg.castShadow = true;
  group.add(rightLeg);

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.78, 0.68),
    new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.75 })
  );
  torso.position.set(0, 1.05, 0);
  torso.castShadow = true;
  bodyPivot.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 })
  );
  head.position.set(0, 1.72, 0);
  head.castShadow = true;
  bodyPivot.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.33, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
  );
  hair.position.set(-0.04, 1.76, 0);
  bodyPivot.add(hair);

  if (entity.hasSuitcase) {
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.7 })
    );
    handle.rotation.z = -0.65;
    handle.position.set(-0.62, 0.95, 0.22);
    bodyPivot.add(handle);

    const suitcase = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 0.85, 0.68),
      new THREE.MeshStandardMaterial({
        color: BACKPACK_COLORS[(entity.colorVariant + 2) % BACKPACK_COLORS.length],
        roughness: 0.35,
        metalness: 0.2,
      })
    );
    suitcase.position.set(-1.05, 0.52, 0.24);
    suitcase.rotation.z = -0.22;
    suitcase.castShadow = true;
    bodyPivot.add(suitcase);
  } else {
    const backpack = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.64, 0.56),
      new THREE.MeshStandardMaterial({ color: packColor, roughness: 0.65 })
    );
    backpack.position.set(-0.38, 1.06, 0);
    backpack.castShadow = true;
    bodyPivot.add(backpack);
  }

  if (entity.hasUmbrella) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.15, 6), wheelMat);
    shaft.position.set(0.1, 1.85, 0.2);
    bodyPivot.add(shaft);

    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.05, 0.42, 8),
      new THREE.MeshStandardMaterial({
        color: UMBRELLA_COLORS[entity.colorVariant % UMBRELLA_COLORS.length],
        roughness: 0.35,
        side: THREE.DoubleSide,
      })
    );
    canopy.position.set(0.08, 2.48, 0.14);
    canopy.castShadow = true;
    bodyPivot.add(canopy);
  }

  const lateMarker = buildLateMarker();
  lateMarker.position.set(0, entity.hasUmbrella ? 3.25 : 2.65, 0);
  lateMarker.visible = false;
  group.add(lateMarker);

  return { group, bodyPivot, lateMarker, leftLeg, rightLeg, prevSpeed: entity.speed, pitchAngle: 0, wasPriority: false };
}

function buildLateMarker(): THREE.Mesh {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
  });
  return new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat);
}

export function createEntityMeshBundle(entity: SimEntity): EntityMeshBundle {
  switch (entity.kind) {
    case 'car':
      return buildCarMesh(entity, false);
    case 'taxi':
      return buildCarMesh(entity, true);
    case 'bus':
      return buildBusMesh(entity);
    case 'delivery':
      return buildScooterMesh(entity, true);
    case 'ebike':
      return buildScooterMesh(entity, false);
    case 'student':
      return buildStudentMesh(entity);
  }
}

export function buildCampusCatMesh(): {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  tail: THREE.Mesh;
  ring: THREE.Mesh;
  ringMat: THREE.ShaderMaterial;
  badge: THREE.Sprite;
} {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xfb923c, roughness: 0.65 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.7 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xffedd5, roughness: 0.7 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.82, 1.02), orangeMat);
  body.position.set(-0.1, 0.55, 0);
  body.castShadow = true;
  bodyPivot.add(body);

  for (const sx of [-0.45, 0.05]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.85, 1.05), stripeMat);
    stripe.position.set(sx, 0.56, 0);
    bodyPivot.add(stripe);
  }

  for (const px of [-0.55, 0.45]) {
    for (const pz of [-0.34, 0.34]) {
      const paw = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.25, 0.26), creamMat);
      paw.position.set(px, 0.14, pz);
      bodyPivot.add(paw);
    }
  }

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.78, 0.86), orangeMat);
  head.position.set(0.85, 0.95, 0);
  head.castShadow = true;
  bodyPivot.add(head);

  const earGeo = new THREE.ConeGeometry(0.2, 0.42, 4);
  for (const ez of [-0.26, 0.26]) {
    const ear = new THREE.Mesh(earGeo, orangeMat);
    ear.position.set(0.86, 1.48, ez);
    bodyPivot.add(ear);
  }

  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.22, 0.22), stripeMat);
  tail.position.set(-1.18, 0.88, 0);
  tail.rotation.z = 0.5;
  bodyPivot.add(tail);

  const ringPlane = new THREE.PlaneGeometry(5.6, 5.6);
  ringPlane.rotateX(-Math.PI / 2);
  const ringMat = createPulseRingShader(0xea580c, 1.65, 2.0);
  const ring = new THREE.Mesh(ringPlane, ringMat);
  ring.position.set(0, 0.13, 0);
  group.add(ring);

  const hitSphere = new THREE.Mesh(
    new THREE.SphereGeometry(3.6, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitSphere.position.set(0, 1.1, 0);
  group.add(hitSphere);

  const badge = createBadgeSprite('橘猫占道 · 点我赶走', '#EA580C', '#FFFFFF', '#FFEDD5');
  badge.position.set(0, 3.25, 0);
  group.add(badge);

  group.traverse((obj) => {
    obj.userData.hitType = 'cat';
  });

  return { group, bodyPivot, tail, ring, ringMat, badge };
}

export function buildSecurityUncleMesh(): {
  group: THREE.Group;
  batonPivot: THREE.Group;
  waveRing: THREE.Mesh;
  waveMat: THREE.ShaderMaterial;
} {
  const group = new THREE.Group();
  const uniformMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.65 });
  const vestMat = new THREE.MeshStandardMaterial({
    color: 0x84cc16,
    emissive: 0x4d7c0f,
    emissiveIntensity: 0.35,
  });

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.72), uniformMat);
  legs.position.set(0, 0.45, 0);
  legs.castShadow = true;
  group.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.0, 0.9), vestMat);
  torso.position.set(0, 1.38, 0);
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xfde68a, roughness: 0.6 })
  );
  head.position.set(0, 2.2, 0);
  group.add(head);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.42, 0.25, 12), uniformMat);
  cap.position.set(0, 2.58, 0);
  group.add(cap);

  const batonPivot = new THREE.Group();
  batonPivot.position.set(0.25, 1.55, 0.55);
  const baton = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1.4, 8),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.3,
    })
  );
  baton.position.set(0, 0.65, 0);
  batonPivot.add(baton);
  group.add(batonPivot);

  const wavePlane = new THREE.PlaneGeometry(8.5, 8.5);
  wavePlane.rotateX(-Math.PI / 2);
  const waveMat = createPulseRingShader(0xef4444, 2.4, 2.6);
  const waveRing = new THREE.Mesh(wavePlane, waveMat);
  waveRing.position.set(0, 0.16, 0);
  group.add(waveRing);

  const badge = createBadgeSprite('保安大叔疏通中 -10s', '#DC2626', '#FFFFFF', '#FECACA');
  badge.position.set(0, 4.15, 0);
  group.add(badge);

  return { group, batonPivot, waveRing, waveMat };
}
