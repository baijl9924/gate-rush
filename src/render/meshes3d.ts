import * as THREE from 'three';
import { CEILING_HEIGHT } from '../config/constants';
import { CORRIDOR_EXIT_SIGNS, DORM_FLOOR_WALLS } from '../config/scenarios';
import { DoorState, FireState, InteractableState } from '../sim/types';
import {
  createFresnelLightPoolShader,
  createNightSkyDomeShader,
  createVolumetricFireShader,
} from './shaders3d';
import {
  createCeilingSootTexture,
  createContactShadowTexture,
  createDoorSurfaceTexture,
  createDormWindowTexture,
  createExitSignTexture,
  createFirePlateTexture,
  createFireTruckLiveryTexture,
  createFloorRoughnessAndBumpMaps,
  createSignPlaqueTexture,
  createWallGrimeRoughnessMap,
  createWetQuadRoughnessMap,
  loadRealPbrTextures,
} from './textures3d';

/**
 * 构建整层 3D 大学宿舍建筑骨架（实拍 CC0 PBR 材质 + 程序化粗糙度/微凹凸反射贴图 + 3D 屋顶结构横梁/消防喷淋管 +
 * 走廊悬吊发光出口牌 + 菲涅尔体积光雾锥 + 夜间渐变天穹 + 3D 消防云梯车！）。
 */
export function buildDormArchitecture(onTextureProgress?: (pct: number) => void): {
  group: THREE.Group;
  outdoorGroup: THREE.Group;
  strobeBulbs: THREE.MeshStandardMaterial[];
  strobeMistMats: THREE.ShaderMaterial[];
  ceilingFixtureMats: THREE.MeshStandardMaterial[];
  ceilingMistMats: THREE.ShaderMaterial[];
  balconyGlassLeft: THREE.Mesh;
  balconyGlassRight: THREE.Mesh;
  faucetWaterStream: THREE.Mesh;
  deskLampShadeMat: THREE.MeshStandardMaterial;
  rescueTruckGroup: THREE.Group;
  truckRedBeacon: THREE.PointLight;
  truckBlueBeacon: THREE.PointLight;
} {
  const group = new THREE.Group();
  const strobeBulbs: THREE.MeshStandardMaterial[] = [];
  const strobeMistMats: THREE.ShaderMaterial[] = [];
  const ceilingFixtureMats: THREE.MeshStandardMaterial[] = [];
  const ceilingMistMats: THREE.ShaderMaterial[] = [];

  const pbr = loadRealPbrTextures(onTextureProgress);
  const floorPbr = createFloorRoughnessAndBumpMaps();
  const wallRoughnessMap = createWallGrimeRoughnessMap();
  const contactShadowTex = createContactShadowTexture();
  const addContactShadow = (parent: THREE.Object3D, x: number, z: number, sx: number, sz: number, opacity = 0.65) => {
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(sx, sz),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.set(x, 0.008, z);
    parent.add(blob);
  };

  const floorMat = new THREE.MeshStandardMaterial({
    map: pbr.floorDiff,
    normalMap: pbr.floorNor,
    normalScale: new THREE.Vector2(0.78, 0.78),
    roughnessMap: floorPbr.roughnessMap,
    bumpMap: floorPbr.bumpMap,
    bumpScale: 0.015,
    roughness: 0.96,
    metalness: 0.16,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: pbr.wallDiff,
    normalMap: pbr.wallNor,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: wallRoughnessMap,
    color: 0xd6d3cd,
    roughness: 0.92,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.92 });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    map: pbr.metalDiff,
    normalMap: pbr.metalNor,
    color: 0x64748b,
    roughness: 0.42,
    metalness: 0.65,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: pbr.woodDiff,
    normalMap: pbr.woodNor,
    roughness: 0.72,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    map: pbr.concreteDiff,
    normalMap: pbr.concreteNor,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: 0.88,
  });
  const brickMat = new THREE.MeshStandardMaterial({
    map: pbr.brickDiff,
    normalMap: pbr.brickNor,
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.86,
  });
  const ceramicMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25 });
  const blanketMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.85 });

  // 1. 4F 宿舍与 52m 长主走廊地面与顶棚（严格限定在 Z ∈ [-2.7, 9.9] 室内建筑边界内）
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(53.2, 12.6), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 3.6);
  group.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(66.8, 12.6), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.set(0, CEILING_HEIGHT, 3.6);
  group.add(ceiling);

  // 2. 建筑墙体（跳过家具碰撞体与阳台玻璃栏杆，下面单独精细建模）
  for (const w of DORM_FLOOR_WALLS) {
    if (w.kind === 'furniture' || w.kind === 'glass') continue;
    const sx = w.maxX - w.minX;
    const sz = w.maxZ - w.minZ;
    const h = w.height ?? CEILING_HEIGHT;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), wallMat);
    mesh.position.set((w.minX + w.maxX) * 0.5, h * 0.5, (w.minZ + w.maxZ) * 0.5);
    group.add(mesh);
  }

  // 门洞上方过梁（适配 3.65m 层高、52m 端头安全门与 2.25m 标准门框！）
  const lintelH = CEILING_HEIGHT - 2.25;
  const lintels = [
    { x: 0, z: 2.2, sx: 1.8, sz: 0.42 },
    { x: 0, z: -2.6, sx: 2.5, sz: 0.42 },
    { x: 26.2, z: -0.1, sx: 0.42, sz: 1.9 },
    { x: -26.2, z: -0.1, sx: 0.42, sz: 1.9 },
  ];
  for (const l of lintels) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(l.sx, lintelH, l.sz), wallMat);
    m.position.set(l.x, 2.25 + lintelH * 0.5, l.z);
    group.add(m);
  }

  // 2.5 高校宿舍经典 1.12m 半光油漆灰蓝墙裙 + 腰线 + 深色踢脚线（配微粗糙度贴图，出口绿光与火光在墙裙泛出自然半光反射！）
  const wainscotMat = new THREE.MeshStandardMaterial({
    color: 0x3b4c5e,
    normalMap: pbr.wallNor,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughnessMap: wallRoughnessMap,
    roughness: 0.52,
    metalness: 0.18,
  });
  const trimRailMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5, metalness: 0.15 });
  const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72 });
  const corridorWainscotSegs = [
    // 走廊北墙左段（避让电梯口 X ∈ [-1.2, 1.2] 与 404/406/408 门）
    { x: -24.15, z: -2.385, sx: 3.6, sz: 0.03 },
    { x: -17.85, z: -2.385, sx: 5.5, sz: 0.03 },
    { x: -11.7, z: -2.385, sx: 3.3, sz: 0.03 },
    { x: -4.8, z: -2.385, sx: 7.1, sz: 0.03 },
    // 走廊北墙右段（避让 405/409 门）
    { x: 7.45, z: -2.385, sx: 12.4, sz: 0.03 },
    { x: 18.0, z: -2.385, sx: 5.3, sz: 0.03 },
    { x: 24.15, z: -2.385, sx: 3.6, sz: 0.03 },
    // 走廊南墙左/右段（避让 402 门 X ∈ [-0.85, 0.85] 与 400/401/403/407 门）
    { x: -22.15, z: 1.985, sx: 7.6, sz: 0.03 },
    { x: -13.0, z: 1.985, sx: 7.3, sz: 0.03 },
    { x: -4.25, z: 1.985, sx: 6.7, sz: 0.03 },
    { x: 6.4, z: 1.985, sx: 11.1, sz: 0.03 },
    { x: 16.9, z: 1.985, sx: 6.5, sz: 0.03 },
    { x: 23.9, z: 1.985, sx: 4.1, sz: 0.03 },
  ];
  for (const seg of corridorWainscotSegs) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(seg.sx, 1.08, seg.sz), wainscotMat);
    panel.position.set(seg.x, 0.54, seg.z);
    group.add(panel);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(seg.sx, 0.045, seg.sz + 0.015), trimRailMat);
    rail.position.set(seg.x, 1.1, seg.z);
    group.add(rail);
    const base = new THREE.Mesh(new THREE.BoxGeometry(seg.sx, 0.1, seg.sz + 0.012), baseboardMat);
    base.position.set(seg.x, 0.05, seg.z);
    group.add(base);
  }

  // 3. 宿舍 402 精细生活化家具（带护栏爬梯与枕头的铁艺上下铺 + 笔记本/课本/台灯书桌 + 带镜子鹅颈水龙头洗手台 + 真实阳台晾衣杆与铝框推拉窗！）
  const chromeDormMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });
  const pillowMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });

  // 铁艺上下铺（贴靠拓宽后的西墙 x=-4.25, z=5.4）+ 底部接触软阴影
  addContactShadow(group, -4.25, 5.4, 2.25, 4.35, 0.62);
  for (const px of [-5.05, -3.45]) {
    for (const pz of [3.55, 7.25]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.35, 0.08), darkMetalMat);
      post.position.set(px, 1.175, pz);
      group.add(post);
    }
  }
  for (const by of [0.55, 1.68]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 3.75), darkMetalMat);
    frame.position.set(-4.25, by, 5.4);
    group.add(frame);
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 3.55), ceramicMat);
    mattress.position.set(-4.25, by + 0.11, 5.4);
    group.add(mattress);
    const quilt = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 2.2), blanketMat);
    quilt.position.set(-4.25, by + 0.16, 5.85);
    group.add(quilt);
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.12, 0.42), pillowMat);
    pillow.position.set(-4.25, by + 0.23, 4.18);
    group.add(pillow);
  }
  // 上铺安全护栏（面向走廊东侧 x=-3.45）+ 4 级铁艺爬梯
  const topGuard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.55), darkMetalMat);
  topGuard.position.set(-3.45, 2.12, 5.75);
  group.add(topGuard);
  for (const gpz of [4.65, 5.75, 6.85]) {
    const gPost = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.42, 0.04), darkMetalMat);
    gPost.position.set(-3.45, 1.9, gpz);
    group.add(gPost);
  }
  for (const lz of [3.85, 4.35]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.95, 0.04), darkMetalMat);
    rail.position.set(-3.42, 1.0, lz);
    group.add(rail);
  }
  for (let r = 0; r < 4; r++) {
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.5), chromeDormMat);
    rung.position.set(-3.42, 0.38 + r * 0.4, 4.1);
    group.add(rung);
  }

  // 书桌（贴靠拓宽后的东墙南侧 x=4.48：笔记本电脑 + 叠放专业教材 + 陶瓷水杯 + 可随断电熄灭的宿舍台灯！）+ 接触软阴影
  addContactShadow(group, 4.42, 7.3, 1.75, 2.85, 0.58);
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.08, 2.4), woodMat);
  deskTop.position.set(4.48, 0.78, 7.3);
  group.add(deskTop);
  const deskLeg = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.76, 2.25), darkMetalMat);
  deskLeg.position.set(4.48, 0.38, 7.3);
  group.add(deskLeg);

  // 书桌笔记本电脑（底座 + 微掀屏盖）
  const laptopMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.28 });
  const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.48), laptopMat);
  laptopBase.position.set(4.46, 0.835, 7.25);
  group.add(laptopBase);
  const laptopLid = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.28, 0.48), laptopMat);
  laptopLid.position.set(4.64, 0.96, 7.25);
  laptopLid.rotation.z = -0.18;
  group.add(laptopLid);
  // 叠放的高校教材（蓝/红/米白书脊）
  const bookColors = [0x1d4ed8, 0x991b1b, 0xd97706];
  for (let b = 0; b < 3; b++) {
    const book = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.045, 0.32),
      new THREE.MeshStandardMaterial({ color: bookColors[b], roughness: 0.78 })
    );
    book.position.set(4.62, 0.845 + b * 0.048, 6.55);
    book.rotation.y = (b - 1) * 0.08;
    group.add(book);
  }
  // 桌面保温水杯
  const mug = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.042, 0.14, 12),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
  );
  mug.position.set(4.25, 0.89, 7.75);
  group.add(mug);
  // 宿舍护眼台灯（断电前发柔和暖光，跳闸断电后熄灭！）
  const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.03, 12), darkMetalMat);
  lampBase.position.set(4.68, 0.835, 8.05);
  group.add(lampBase);
  const lampNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.38, 8), chromeDormMat);
  lampNeck.position.set(4.68, 1.02, 8.05);
  group.add(lampNeck);
  const deskLampShadeMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.15,
    roughness: 0.4,
  });
  const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 14), deskLampShadeMat);
  lampShade.position.set(4.58, 1.22, 8.02);
  lampShade.rotation.z = 0.35;
  group.add(lampShade);

  // 洗手台（东墙北侧 x=4.58, z=4.0：瓷砖台面 + 嵌入式水盆 + 弯曲鹅颈镀铬水龙头 + 流动水柱 + 带框浴室镜 + 墙面毛巾杆！）
  const counter = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 1.7), ceramicMat);
  counter.position.set(4.58, 0.425, 4.0);
  group.add(counter);
  const basin = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.14, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.2, metalness: 0.25 })
  );
  basin.position.set(4.5, 0.86, 4.0);
  group.add(basin);
  // 弯曲鹅颈镀铬水龙头 + 阀柄
  const faucetStem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.03, 0.3, 10), chromeDormMat);
  faucetStem.position.set(4.94, 1.0, 4.0);
  group.add(faucetStem);
  const faucetSpout = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.24, 10), chromeDormMat);
  faucetSpout.rotation.z = Math.PI / 2;
  faucetSpout.position.set(4.82, 1.14, 4.0);
  group.add(faucetSpout);
  const faucetTip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.06, 10), chromeDormMat);
  faucetTip.position.set(4.71, 1.11, 4.0);
  group.add(faucetTip);
  // 拧开水龙头时涌出的清澈动态水流（浸湿毛巾时可见！）
  const faucetWaterStream = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.022, 0.28, 10),
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.85,
      transparent: true,
      opacity: 0.78,
    })
  );
  faucetWaterStream.position.set(4.71, 0.96, 4.0);
  faucetWaterStream.visible = false;
  group.add(faucetWaterStream);
  // 东墙带铝框宿舍浴室镜 + 侧墙不锈钢毛巾杆
  const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.92, 1.16), darkMetalMat);
  mirrorFrame.position.set(5.16, 1.66, 4.0);
  group.add(mirrorFrame);
  const mirrorGlass = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.82, 1.06),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.92, roughness: 0.08 })
  );
  mirrorGlass.position.set(5.15, 1.66, 4.0);
  group.add(mirrorGlass);
  const towelRack = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 8), chromeDormMat);
  towelRack.rotation.x = Math.PI / 2;
  towelRack.position.set(5.08, 1.14, 4.62);
  group.add(towelRack);

  // 南侧阳台矮墙 + 窗框上方过梁（封齐 3.65m 挑高天花板）+ 带铝框锁扣推拉玻璃窗 + 头顶不锈钢晾衣杆
  const railWall = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.05, 0.32), wallMat);
  railWall.position.set(0, 0.525, 9.8);
  group.add(railWall);
  const winHeaderH = Math.max(0.25, CEILING_HEIGHT - 2.95);
  const winHeader = new THREE.Mesh(new THREE.BoxGeometry(2.9, winHeaderH, 0.38), wallMat);
  winHeader.position.set(0, 2.95 + winHeaderH * 0.5, 9.8);
  group.add(winHeader);
  const clothesline = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.7, 10), chromeDormMat);
  clothesline.rotation.z = Math.PI / 2;
  clothesline.position.set(0, 2.75, 9.35);
  group.add(clothesline);

  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.26,
    roughness: 0.1,
    metalness: 0.5,
  });
  const winFrameMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.55, roughness: 0.35 });
  const balconyGlassLeft = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.9, 0.06), glassMat);
  balconyGlassLeft.position.set(-0.69, 2.0, 9.75);
  const leftWinHandle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.09), darkMetalMat);
  leftWinHandle.position.set(0.58, -0.1, -0.03);
  balconyGlassLeft.add(leftWinHandle);
  const leftWinBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.92, 0.08), winFrameMat);
  leftWinBar.position.set(0.67, 0, 0);
  balconyGlassLeft.add(leftWinBar);
  group.add(balconyGlassLeft);

  const balconyGlassRight = new THREE.Mesh(new THREE.BoxGeometry(1.38, 1.9, 0.06), glassMat);
  balconyGlassRight.position.set(0.69, 2.0, 9.82);
  const rightWinBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.92, 0.08), winFrameMat);
  rightWinBar.position.set(-0.67, 0, 0);
  balconyGlassRight.add(rightWinBar);
  group.add(balconyGlassRight);

  // 4. 走廊装饰性隔壁寝室门牌 + 3D 凸出深木门框（沿 52m 长走廊排布 400–409 真实高校寝室门列！）
  const fakeDormDoors = [
    { x: -17.5, z: 2.02, num: '400', dir: -1 },
    { x: -8.5, z: 2.02, num: '401', dir: -1 },
    { x: 12.8, z: 2.02, num: '403', dir: -1 },
    { x: 21.0, z: 2.02, num: '407', dir: -1 },
    { x: -21.5, z: -2.38, num: '408', dir: 1 },
    { x: -14.2, z: -2.38, num: '406', dir: 1 },
    { x: 14.5, z: -2.38, num: '405', dir: 1 },
    { x: 21.5, z: -2.38, num: '409', dir: 1 },
  ];
  const jambMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.62, metalness: 0.08 });
  for (const fd of fakeDormDoors) {
    const tex = createDoorSurfaceTexture(fd.num, 'wood');
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 2.2, 0.08),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.56, metalness: 0.06 })
    );
    panel.position.set(fd.x, 1.1, fd.z);
    group.add(panel);
    for (const side of [-0.79, 0.79]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 2.28, 0.13), jambMat);
      post.position.set(fd.x + side, 1.14, fd.z + fd.dir * 0.03);
      group.add(post);
    }
    const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.1, 0.13), jambMat);
    topBar.position.set(fd.x, 2.24, fd.z + fd.dir * 0.03);
    group.add(topBar);
  }

  // 4.5 真实建筑 3D 结构天花板横梁（每 4m 一道纵深骨架）+ 52m 消防红色喷淋干管 + 4 块悬吊发光安全出口牌！
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.86 });
  for (let bx = -24; bx <= 24; bx += 4) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.28, 4.45), beamMat);
    beam.position.set(bx, CEILING_HEIGHT - 0.14, -0.2);
    group.add(beam);
  }
  const dormBeam = new THREE.Mesh(new THREE.BoxGeometry(10.4, 0.26, 0.3), beamMat);
  dormBeam.position.set(0, CEILING_HEIGHT - 0.13, 6.0);
  group.add(dormBeam);

  // 贯穿 52m 走廊顶部的消防红色喷淋管道 + 吊架 + 向下喷淋头 + 走廊烟感报警器（静态几何 0 帧率损耗，极大提升真实宿舍走廊质感！）
  const sprinklerPipeMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    roughness: 0.36,
    metalness: 0.66,
  });
  const brassHeadMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    roughness: 0.28,
    metalness: 0.82,
  });
  const smokeDetMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 });
  const smokeDetLedMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xff2222,
    emissiveIntensity: 1.8,
  });
  const mainPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 51.8, 10), sprinklerPipeMat);
  mainPipe.rotation.z = Math.PI / 2;
  mainPipe.position.set(0, CEILING_HEIGHT - 0.34, -1.75);
  group.add(mainPipe);
  for (let px = -24; px <= 24; px += 6) {
    const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), darkMetalMat);
    hanger.position.set(px, CEILING_HEIGHT - 0.17, -1.75);
    group.add(hanger);
    // 消防管接头法兰环 + 下垂式黄铜喷淋头
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.07, 8), sprinklerPipeMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.set(px, CEILING_HEIGHT - 0.34, -1.75);
    group.add(collar);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.028, 0.09, 6), brassHeadMat);
    nozzle.position.set(px, CEILING_HEIGHT - 0.41, -1.75);
    group.add(nozzle);
  }
  for (const dx of [-18, -9.5, 0, 9.5, 18]) {
    const det = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.045, 12), smokeDetMat);
    det.position.set(dx, CEILING_HEIGHT - 0.028, 0.72);
    group.add(det);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), smokeDetLedMat);
    led.position.set(dx + 0.045, CEILING_HEIGHT - 0.052, 0.72);
    group.add(led);
  }

  // 走廊悬吊式垂直双面背光「安全出口」灯牌（顺 52m 长走廊远望形成层层电影引导透视！）
  const bladeTexE = createExitSignTexture('安全出口 ➔');
  const bladeTexW = createExitSignTexture('⬅ 安全出口');
  const bladeConfigs = [
    { x: 9.2, tex: bladeTexE },
    { x: 19.6, tex: bladeTexE },
    { x: -9.2, tex: bladeTexW },
    { x: -19.6, tex: bladeTexW },
  ];
  for (const bc of bladeConfigs) {
    for (const rz of [-0.42, 0.42]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 6), darkMetalMat);
      rod.position.set(bc.x, CEILING_HEIGHT - 0.31, -0.1 + rz);
      group.add(rod);
    }
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.34, 1.05),
      new THREE.MeshStandardMaterial({
        map: bc.tex,
        emissive: 0x22c55e,
        emissiveMap: bc.tex,
        emissiveIntensity: 1.65,
        roughness: 0.22,
      })
    );
    blade.position.set(bc.x, CEILING_HEIGHT - 0.72, -0.1);
    group.add(blade);
  }

  // 走廊与 402 吸顶条形荧光灯盘 + 柔和菲涅尔光雾池（沿 52m 走廊排布，断电时同步熄灭！）
  const fixtureHousingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 });
  const fixturePositions: Array<{ x: number; z: number; rotY: number }> = [
    { x: -21.5, z: -0.1, rotY: 0 },
    { x: -13.0, z: -0.1, rotY: 0 },
    { x: -4.2, z: -0.1, rotY: 0 },
    { x: 4.2, z: -0.1, rotY: 0 },
    { x: 13.0, z: -0.1, rotY: 0 },
    { x: 21.5, z: -0.1, rotY: 0 },
    { x: 0, z: 6.2, rotY: Math.PI / 2 },
  ];
  const mistConeGeo = new THREE.ConeGeometry(1.55, 2.95, 20, 1, true);
  mistConeGeo.translate(0, -1.475, 0);
  for (const fp of fixturePositions) {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.06, 0.26), fixtureHousingMat);
    housing.position.set(fp.x, CEILING_HEIGHT - 0.04, fp.z);
    housing.rotation.y = fp.rotY;
    group.add(housing);

    const tubeMat = new THREE.MeshStandardMaterial({
      color: 0xeef6ff,
      emissive: 0xdbeafe,
      emissiveIntensity: 1.35,
      roughness: 0.25,
    });
    ceilingFixtureMats.push(tubeMat);
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.04, 0.16), tubeMat);
    tube.position.set(fp.x, CEILING_HEIGHT - 0.085, fp.z);
    tube.rotation.y = fp.rotY;
    group.add(tube);

    const cMistMat = createFresnelLightPoolShader(0xdbeafe, 0.055);
    ceilingMistMats.push(cMistMat);
    const cMist = new THREE.Mesh(mistConeGeo, cMistMat);
    cMist.position.set(fp.x, CEILING_HEIGHT - 0.1, fp.z);
    cMist.renderOrder = 3;
    group.add(cMist);
  }

  // 宿管安全公告栏（走廊北墙西段 x=-16.4，避让 x=-9.2 的 404 真实高温起火门！）
  const noticeFrame = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.0, 0.06), darkMetalMat);
  noticeFrame.position.set(-16.4, 1.62, -2.36);
  group.add(noticeFrame);
  const noticeBoard = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.86),
    new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('4号楼 · 严禁飞线充电', '#1e3a5f', '#e0f2fe') })
  );
  noticeBoard.position.set(-16.4, 1.62, -2.32);
  group.add(noticeBoard);

  // 走廊公用开水饮水机（西走廊北墙 x=-19.5）+ 底部接触软阴影
  addContactShadow(group, -19.5, -2.02, 1.15, 0.95, 0.58);
  const dispenser = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.38, 0.56), ceramicMat);
  dispenser.position.set(-19.5, 0.69, -2.05);
  group.add(dispenser);
  const dispPanel = new THREE.Mesh(
    new THREE.BoxGeometry(0.54, 0.34, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3 })
  );
  dispPanel.position.set(-19.5, 1.08, -1.76);
  group.add(dispPanel);
  const redDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.032, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 2.0 })
  );
  redDot.position.set(-19.62, 1.15, -1.72);
  group.add(redDot);

  // 走廊墙面红色消火栓箱（东段北墙 x=18.2）
  const hydrantBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.76, 1.05, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.45, metalness: 0.25 })
  );
  hydrantBox.position.set(18.2, 1.32, -2.34);
  group.add(hydrantBox);
  const hydrantLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.64, 0.32),
    new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('消火栓', '#7f1d1d', '#fef08a') })
  );
  hydrantLabel.position.set(18.2, 1.56, -2.26);
  group.add(hydrantLabel);

  // 5. 高位 + 贴地 0.45m 荧光绿「安全出口 EXIT」指示灯箱（弯腰低姿时的救命指路明灯！）
  for (const sign of CORRIDOR_EXIT_SIGNS) {
    const tex = createExitSignTexture(sign.text);
    const w = sign.lowLevel ? 1.15 : 1.55;
    const h = sign.lowLevel ? 0.34 : 0.48;
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, 0.08),
      new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0x22c55e,
        emissiveMap: tex,
        emissiveIntensity: sign.lowLevel ? 2.1 : 1.9,
        roughness: 0.2,
      })
    );
    box.position.set(sign.x, sign.y, sign.z);
    box.rotation.y = sign.rotY;
    group.add(box);
  }

  // 6. 走廊顶部消防应急红闪警示灯具 + 菲涅尔红色体积光雾锥（沿 52m 走廊 6 组布设！）
  const strobeConeGeo = new THREE.ConeGeometry(1.65, 3.15, 20, 1, true);
  strobeConeGeo.translate(0, -1.575, 0);
  for (const sx of [-22, -14, -5.5, 5.5, 14, 22]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.08, 12), darkMetalMat);
    base.position.set(sx, CEILING_HEIGHT - 0.05, -0.1);
    group.add(base);

    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xff1e24,
      emissiveIntensity: 2.0,
    });
    strobeBulbs.push(bulbMat);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), bulbMat);
    bulb.position.set(sx, CEILING_HEIGHT - 0.14, -0.1);
    group.add(bulb);

    const sMistMat = createFresnelLightPoolShader(0xff2a2a, 0.11);
    strobeMistMats.push(sMistMat);
    const sMist = new THREE.Mesh(strobeConeGeo, sMistMat);
    sMist.position.set(sx, CEILING_HEIGHT - 0.14, -0.1);
    sMist.renderOrder = 3;
    group.add(sMist);
  }

  // 东西安全出口绿色菲涅尔指引光雾（浓烟远景中柔和泛出希望绿光！）
  const exitConeGeo = new THREE.ConeGeometry(1.5, 2.8, 18, 1, true);
  exitConeGeo.translate(0, -1.4, 0);
  const exitMistMat = createFresnelLightPoolShader(0x22c55e, 0.095);
  for (const ex of [-25.4, 25.4]) {
    const eMist = new THREE.Mesh(exitConeGeo, exitMistMat);
    eMist.position.set(ex, 2.75, -0.1);
    eMist.renderOrder = 3;
    group.add(eMist);
  }

  // 6.5 真实 3D 混凝土防烟楼梯间下行台阶（东/西双侧：4F 平台 x=±26.0 -> 12 级下行混凝土阶梯 -> 1F 推杆逃生门 x=±32.4！）
  const nosingMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const pushDoorMat = new THREE.MeshStandardMaterial({
    color: 0x15803d,
    emissive: 0x166534,
    emissiveIntensity: 0.4,
    roughness: 0.45,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.2 });

  const stairOff = 10.8;
  for (const dir of [-1, 1]) {
    // 4F 入口楼梯平台 (|x| 26.0..26.9)
    const topLanding = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.2, 4.6), concreteMat);
    topLanding.position.set(dir * (15.65 + stairOff), -0.1, -0.1);
    group.add(topLanding);

    // 12 级真实混凝土下行阶梯（带醒目黄色防滑条）
    const stepsCount = 12;
    for (let i = 0; i < stepsCount; i++) {
      const sx = dir * (16.2 + stairOff + i * 0.36);
      const sy = -((i + 1) / stepsCount) * 2.55;
      const tread = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 4.4), concreteMat);
      tread.position.set(sx, sy - 0.12, -0.1);
      group.add(tread);

      const nosing = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 4.3), nosingMat);
      nosing.position.set(sx - dir * 0.17, sy + 0.015, -0.1);
      group.add(nosing);
    }

    // 1F 底层出口平台 (|x| 31.1..32.8, y = -2.55)
    const botLanding = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.2, 4.6), concreteMat);
    botLanding.position.set(dir * (21.1 + stairOff), -2.65, -0.1);
    group.add(botLanding);

    // 楼梯间深延侧墙 + 端头实体混凝土背墙（一直延伸到 1F 地面以下，绝无视觉缝隙！）
    for (const wz of [-2.45, 2.25]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(6.9, 6.4, 0.24), concreteMat);
      sw.position.set(dir * (18.6 + stairOff), 0.35, wz);
      group.add(sw);
    }
    const endWall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 6.6, 4.9), concreteMat);
    endWall.position.set(dir * (21.85 + stairOff), 0.35, -0.1);
    group.add(endWall);

    // 双侧金属扶手
    for (const rz of [-2.05, 1.85]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.07, 0.07), darkMetalMat);
      rail.position.set(dir * (18.2 + stairOff), -0.32, rz);
      rail.rotation.z = dir * -0.52;
      group.add(rail);
    }

    // 1F 推杆安全逃生门（金属门框 + 安全玻璃视窗 + 银色推杆 + 发光顶标）
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.52, 2.34), darkMetalMat);
    doorFrame.position.set(dir * (21.68 + stairOff), -1.32, -0.1);
    group.add(doorFrame);
    const pushDoor = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 2.1), pushDoorMat);
    pushDoor.position.set(dir * (21.62 + stairOff), -1.38, -0.1);
    group.add(pushDoor);
    const doorGlass = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.72, 0.32),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x0284c7, emissiveIntensity: 0.4, roughness: 0.15 })
    );
    doorGlass.position.set(dir * (21.6 + stairOff), -0.82, -0.1);
    group.add(doorGlass);
    const pushBar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 1.5), chromeMat);
    pushBar.position.set(dir * (21.5 + stairOff), -1.48, -0.1);
    group.add(pushBar);

    const stairSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.45),
      new THREE.MeshBasicMaterial({ map: createExitSignTexture('1F 推杆逃生门 ↓') })
    );
    stairSign.position.set(dir * (21.5 + stairOff), 0.18, -0.1);
    stairSign.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(stairSign);

    // 暖白防烟楼梯顶灯（让 12 级混凝土阶梯与黄色防滑条立体分明！）+ 门顶柔绿光
    const stairWarmLight = new THREE.PointLight(0xfff3d6, 3.8, 12, 1.35);
    stairWarmLight.position.set(dir * (18.2 + stairOff), 1.5, -0.1);
    group.add(stairWarmLight);
    const stairLight = new THREE.PointLight(0x4ade80, 2.4, 7, 1.6);
    stairLight.position.set(dir * (20.6 + stairOff), -0.1, -0.1);
    group.add(stairLight);
  }

  // 7. 室外夜空校园广场 + 4 号宿舍楼砖墙外立面 + 3D 消防云梯车（专供获救/云梯大结局 3D 动画！）
  const outdoorGroup = new THREE.Group();
  // 夜间微湿广场地面（程序化水渍粗糙度贴图：消防车红蓝爆闪与校园路灯在夜地上拉出电影镜面反射！）
  const quadGround = new THREE.Mesh(
    new THREE.PlaneGeometry(56, 36),
    new THREE.MeshStandardMaterial({
      map: pbr.concreteDiff,
      roughnessMap: createWetQuadRoughnessMap(),
      color: 0x334155,
      roughness: 1.0,
      metalness: 0.16,
    })
  );
  quadGround.rotation.x = -Math.PI / 2;
  quadGround.position.set(0, -2.55, 22);
  outdoorGroup.add(quadGround);

  // 夜间大气渐变天穹（替代死板纯黑 ClearColor，从 402 阳台与室外结局望去极具电影夜空层次！）
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(64, 24, 16), createNightSkyDomeShader());
  skyDome.position.set(0, 0, 14);
  outdoorGroup.add(skyDome);

  // 4 号宿舍楼外部红砖立面（匹配完整 52m 楼栋 + 两侧楼梯间，留出 402 阳台窗口 X ∈ [-1.45, 1.45], Y ∈ [1.0, 2.9]）
  const facadeLeft = new THREE.Mesh(new THREE.BoxGeometry(33, 10.5, 0.35), brickMat);
  facadeLeft.position.set(-18.0, 2.4, 10.15);
  outdoorGroup.add(facadeLeft);
  const facadeRight = new THREE.Mesh(new THREE.BoxGeometry(33, 10.5, 0.35), brickMat);
  facadeRight.position.set(18.0, 2.4, 10.15);
  outdoorGroup.add(facadeRight);
  const facadeLow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.55, 0.35), brickMat);
  facadeLow.position.set(0, -0.78, 10.15);
  outdoorGroup.add(facadeLow);
  const facadeTop = new THREE.Mesh(new THREE.BoxGeometry(3.2, 4.7, 0.35), brickMat);
  facadeTop.position.set(0, 5.3, 10.15);
  outdoorGroup.add(facadeTop);

  // 楼顶发光标识牌「4号学生宿舍楼」
  const dormSign = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 1.05),
    new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('4号学生宿舍楼', '#7f1d1d', '#fef08a') })
  );
  dormSign.position.set(0, 6.5, 10.38);
  outdoorGroup.add(dormSign);

  // 4 号宿舍楼外立面写实三格推拉窗 + 混凝土窗台板（1F–4F，带窗帘/室内剪影，告别纯白发光块！）
  const litWinTex = createDormWindowTexture(true);
  const darkWinTex = createDormWindowTexture(false);
  const litWinMat = new THREE.MeshStandardMaterial({
    map: litWinTex,
    emissive: 0xf59e0b,
    emissiveMap: litWinTex,
    emissiveIntensity: 0.72,
    roughness: 0.25,
  });
  const darkWinMat = new THREE.MeshStandardMaterial({
    map: darkWinTex,
    roughness: 0.18,
    metalness: 0.55,
  });
  const sillMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  for (const wy of [-0.9, 1.85, 4.45]) {
    for (const wx of [-24.4, -20.2, -16.0, -11.8, -7.8, -4.4, 4.4, 7.8, 11.8, 16.0, 20.2, 24.4]) {
      const lit = Math.abs(Math.sin(wx * 1.7 + wy * 2.3)) > 0.38;
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.25, 0.08), lit ? litWinMat : darkWinMat);
      win.position.set(wx, wy, 10.35);
      outdoorGroup.add(win);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(1.94, 0.1, 0.22), sillMat);
      sill.position.set(wx, wy - 0.66, 10.42);
      outdoorGroup.add(sill);
    }
  }

  // 1F 地面疏散出口门廊 + 绿色「安全出口」室外灯牌
  const groundExitFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 2.5, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 })
  );
  groundExitFrame.position.set(-4.4, -1.3, 10.4);
  outdoorGroup.add(groundExitFrame);
  const groundExitSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.44),
    new THREE.MeshBasicMaterial({ map: createExitSignTexture('4号楼 1F 安全出口') })
  );
  groundExitSign.position.set(-4.4, 0.2, 10.42);
  outdoorGroup.add(groundExitSign);

  // 室外夜空繁星点点
  const starGeo = new THREE.BufferGeometry();
  const starPositions: number[] = [];
  for (let i = 0; i < 120; i++) {
    const angle = (i / 120) * Math.PI * 2;
    const rad = 22 + (i % 7) * 2.4;
    starPositions.push(Math.cos(angle) * rad, 8 + (i % 11) * 1.6, 16 + Math.sin(angle) * 14);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  const starField = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.22, transparent: true, opacity: 0.8 })
  );
  outdoorGroup.add(starField);

  // 3D 红色重型消防云梯车（停在 4 号楼外广场 x=2.4, z=17.4, y=-2.55）
  const truckGroup = new THREE.Group();
  truckGroup.position.set(2.4, -2.55, 17.4);
  const truckRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.35 });
  const truckStripe = new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.35 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.92 });

  const chassis = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.75, 2.35), truckRed);
  chassis.position.set(0, 1.32, 0);
  truckGroup.add(chassis);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.15, 2.32), truckRed);
  cab.position.set(-2.5, 1.55, 0);
  truckGroup.add(cab);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(6.85, 0.22, 2.38), truckStripe);
  stripe.position.set(0, 1.25, 0);
  truckGroup.add(stripe);
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 0.85, 2.0),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.1, metalness: 0.7 })
  );
  windshield.position.set(-3.6, 1.9, 0);
  truckGroup.add(windshield);

  // 车头镀铬进气格栅 + 保险杠 + 应急车牌「消A·0119应急」+ 后视镜 + 发光双前大灯 + 车身「中国消防 119」涂装
  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.42, 1.35), chromeMat);
  grille.position.set(-3.62, 1.05, 0);
  truckGroup.add(grille);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 2.48), chromeMat);
  bumper.position.set(-3.64, 0.56, 0);
  truckGroup.add(bumper);
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.22),
    new THREE.MeshBasicMaterial({ map: createFirePlateTexture() })
  );
  plate.rotation.y = -Math.PI / 2;
  plate.position.set(-3.77, 0.56, 0);
  truckGroup.add(plate);
  for (const mz of [-1.24, 1.24]) {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.12), darkMetalMat);
    mirror.position.set(-3.38, 1.95, mz);
    truckGroup.add(mirror);
  }
  const liveryMat = new THREE.MeshStandardMaterial({
    map: createFireTruckLiveryTexture(),
    roughness: 0.35,
    metalness: 0.15,
  });
  for (const lz of [-1.21, 1.21]) {
    const sideBadge = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.68), liveryMat);
    sideBadge.position.set(0.95, 1.98, lz);
    if (lz < 0) sideBadge.rotation.y = Math.PI;
    truckGroup.add(sideBadge);
  }
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 3.2,
  });
  for (const hz of [-0.85, 0.85]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.34), headLightMat);
    hl.position.set(-3.62, 1.02, hz);
    truckGroup.add(hl);
  }
  const shutterMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.72, roughness: 0.32 });
  for (const sx of [-0.5, 1.2, 2.6]) {
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.95, 2.4), shutterMat);
    shutter.position.set(sx, 1.38, 0);
    truckGroup.add(shutter);
  }
  const sideWin = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 0.72, 2.38),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.12, metalness: 0.75 })
  );
  sideWin.position.set(-2.5, 1.95, 0);
  truckGroup.add(sideWin);

  for (const wx of [-2.4, 0.8, 2.4]) {
    for (const wz of [-1.18, 1.18]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.32, 14), tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.52, wz);
      truckGroup.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.35, 12), chromeMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.52, wz);
      truckGroup.add(hub);
    }
  }

  // 伸向 402 阳台的镂空银色钢架液压云梯（双纵梁 + 16 级横档 + 两侧护栏 + 顶部黄色救援吊篮，彻底告别实心灰板！）
  const ladderGroup = new THREE.Group();
  ladderGroup.position.set(-1.35, 3.35, -3.25);
  ladderGroup.rotation.x = 0.44;
  ladderGroup.rotation.y = 0.24;

  const ladderLen = 8.8;
  const railGeo = new THREE.BoxGeometry(0.08, 0.14, ladderLen);
  const topRailGeo = new THREE.BoxGeometry(0.05, 0.05, ladderLen);
  for (const rx of [-0.42, 0.42]) {
    const mainRail = new THREE.Mesh(railGeo, chromeMat);
    mainRail.position.set(rx, 0, 0);
    ladderGroup.add(mainRail);
    const guardRail = new THREE.Mesh(topRailGeo, chromeMat);
    guardRail.position.set(rx, 0.42, 0);
    ladderGroup.add(guardRail);
  }
  const rungGeo = new THREE.BoxGeometry(0.84, 0.05, 0.06);
  const postGeo = new THREE.BoxGeometry(0.04, 0.42, 0.04);
  for (let i = 0; i < 16; i++) {
    const rz = -ladderLen * 0.46 + (i / 15) * (ladderLen * 0.92);
    const rung = new THREE.Mesh(rungGeo, chromeMat);
    rung.position.set(0, -0.02, rz);
    ladderGroup.add(rung);
    if (i % 3 === 0) {
      for (const rx of [-0.42, 0.42]) {
        const post = new THREE.Mesh(postGeo, chromeMat);
        post.position.set(rx, 0.21, rz);
        ladderGroup.add(post);
      }
    }
  }
  // 梯顶贴近 402 窗台的黄银消防救援吊篮（镂空栏杆框）
  const basketBase = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 1.05), truckStripe);
  basketBase.position.set(0, 0.05, -ladderLen * 0.5 - 0.38);
  ladderGroup.add(basketBase);
  for (const bx of [-0.56, 0.56]) {
    const bBar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 1.05), truckStripe);
    bBar.position.set(bx, 0.44, -ladderLen * 0.5 - 0.38);
    ladderGroup.add(bBar);
  }
  const bFront = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.12, 0.06), truckStripe);
  bFront.position.set(0, 0.74, -ladderLen * 0.5 - 0.88);
  ladderGroup.add(bFront);
  truckGroup.add(ladderGroup);

  // 云梯底座液压转盘与撑杆
  const turntable = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.85, 0.45, 16), chromeMat);
  turntable.position.set(0.3, 2.38, 0);
  truckGroup.add(turntable);

  // 消防车顶红蓝爆闪警灯光源（直接挂在主建筑 group 下而非 truckGroup，切换消防车可见性时不改变场景光源数，零着色器重编译！）
  const truckRedBeacon = new THREE.PointLight(0xef4444, 0, 22, 1.4);
  truckRedBeacon.position.set(2.4 - 2.5, -2.55 + 3.0, 17.4 - 0.65);
  group.add(truckRedBeacon);
  const truckBlueBeacon = new THREE.PointLight(0x38bdf8, 0, 22, 1.4);
  truckBlueBeacon.position.set(2.4 - 2.5, -2.55 + 3.0, 17.4 + 0.65);
  group.add(truckBlueBeacon);

  const beaconBarRed = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.24, 0.8),
    new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 3.0 })
  );
  beaconBarRed.position.set(-2.5, 2.75, -0.55);
  truckGroup.add(beaconBarRed);
  const beaconBarBlue = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.24, 0.8),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 3.0 })
  );
  beaconBarBlue.position.set(-2.5, 2.75, 0.55);
  truckGroup.add(beaconBarBlue);

  outdoorGroup.add(truckGroup);

  // 室外广场消防警戒锥桶（5 个红白反光锥桶 + 展平的帆布消防水带，营造真实 119 救援警戒线！）
  const coneOrangeMat = new THREE.MeshStandardMaterial({
    color: 0xf97316,
    emissive: 0xc2410c,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });
  const coneReflectMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    emissive: 0xe2e8f0,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });
  const coneBaseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });
  const coneCoords: Array<[number, number]> = [
    [-4.8, 15.2],
    [-3.6, 17.8],
    [-1.4, 19.6],
    [1.8, 20.4],
    [5.2, 19.8],
  ];
  for (const [cx, cz] of coneCoords) {
    const coneGroup = new THREE.Group();
    coneGroup.position.set(cx, -2.55, cz);
    const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.06, 0.42), coneBaseMat);
    cBase.position.y = 0.03;
    coneGroup.add(cBase);
    const cBody = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.62, 12), coneOrangeMat);
    cBody.position.y = 0.34;
    coneGroup.add(cBody);
    const cStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 0.14, 12), coneReflectMat);
    cStripe.position.y = 0.38;
    coneGroup.add(cStripe);
    outdoorGroup.add(coneGroup);
  }
  // 从消防车接口铺向 4 号楼 1F 入口的应急水带
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.75 });
  const hose1 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 4.8, 10), hoseMat);
  hose1.rotation.z = Math.PI / 2;
  hose1.rotation.y = 0.38;
  hose1.position.set(-1.7, -2.5, 15.6);
  outdoorGroup.add(hose1);
  const hose2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 3.6, 10), hoseMat);
  hose2.rotation.x = Math.PI / 2;
  hose2.rotation.z = 0.25;
  hose2.position.set(-3.9, -2.5, 12.8);
  outdoorGroup.add(hose2);

  // 两名穿深蓝反光条消防战斗服 + 消防头盔护目镜的立体消防员（带双腿、双臂与手提强光灯！）
  const suitMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.82 });
  const hiVisMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.55,
    roughness: 0.45,
  });
  const bootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 });
  const skinFfMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25, metalness: 0.2 });

  for (const fx of [-2.55, -0.65]) {
    const ff = new THREE.Group();
    ff.position.set(fx, -2.55, 14.5);
    // 双腿与胶靴
    for (const lx of [-0.11, 0.11]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.72, 0.16), suitMat);
      leg.position.set(lx, 0.42, 0);
      ff.add(leg);
      const legStripe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.17), hiVisMat);
      legStripe.position.set(lx, 0.26, 0);
      ff.add(legStripe);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.14, 0.22), bootMat);
      boot.position.set(lx, 0.07, 0.03);
      ff.add(boot);
    }
    // 躯干战斗服 + 荧光反光横带
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.64, 0.24), suitMat);
    torso.position.y = 1.08;
    ff.add(torso);
    for (const sy of [0.92, 1.18]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.08, 0.26), hiVisMat);
      band.position.y = sy;
      ff.add(band);
    }
    // 双臂（右臂微抬招手/持强光灯）
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.13), suitMat);
    leftArm.position.set(-0.27, 1.08, 0.04);
    leftArm.rotation.z = 0.18;
    ff.add(leftArm);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.52, 0.13), suitMat);
    rightArm.position.set(0.28, 1.24, 0.14);
    rightArm.rotation.x = -0.65;
    rightArm.rotation.z = -0.28;
    ff.add(rightArm);
    // 头部 + 带帽檐消防盔
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), skinFfMat);
    head.position.set(0, 1.54, 0);
    ff.add(head);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat);
    helm.position.set(0, 1.56, 0);
    ff.add(helm);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.035, 12), helmetMat);
    brim.position.set(0, 1.55, -0.02);
    ff.add(brim);
    outdoorGroup.add(ff);
  }

  // 校园路灯灯杆 + 暖色灯球 + 菲涅尔柔和体积光雾锥（柔和消散在夜雾里，零硬边锯齿！）
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 6.4, 10), darkMetalMat);
  lampPole.position.set(-7.8, 0.65, 19.2);
  outdoorGroup.add(lampPole);
  const lampHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xfef3c7 })
  );
  lampHead.position.set(-7.8, 3.85, 19.2);
  outdoorGroup.add(lampHead);
  const streetConeGeo = new THREE.ConeGeometry(3.2, 6.2, 24, 1, true);
  streetConeGeo.translate(0, -3.1, 0);
  const streetMist = new THREE.Mesh(streetConeGeo, createFresnelLightPoolShader(0xfde68a, 0.14));
  streetMist.position.set(-7.8, 3.82, 19.2);
  streetMist.renderOrder = 3;
  outdoorGroup.add(streetMist);

  // 室外广场补光挂在主 group 下（室内隐藏 outdoorGroup 仅剔除室外网格，不改变 NUM_POINT_LIGHTS，彻底消除着色器重编译卡顿！）
  const streetLamp = new THREE.PointLight(0xfde68a, 5.8, 32, 1.25);
  streetLamp.position.set(-7.8, 3.8, 19.2);
  group.add(streetLamp);
  const quadFlood = new THREE.PointLight(0xe0f2fe, 5.2, 34, 1.2);
  quadFlood.position.set(5.5, 4.8, 22.0);
  group.add(quadFlood);

  group.add(outdoorGroup);

  // 先完整烘焙整棵静态场景树的世界矩阵，再冻结静态网格矩阵（每帧跳过 ~200 次冗余矩阵计算，零画质变化！）
  group.updateMatrixWorld(true);
  const dynamicSet = new Set<THREE.Object3D>([
    group,
    outdoorGroup,
    truckGroup,
    balconyGlassLeft,
    balconyGlassRight,
    faucetWaterStream,
  ]);
  group.traverse((obj) => {
    if (dynamicSet.has(obj)) return;
    obj.updateMatrix();
    obj.matrixAutoUpdate = false;
  });

  return {
    group,
    outdoorGroup,
    strobeBulbs,
    strobeMistMats,
    ceilingFixtureMats,
    ceilingMistMats,
    balconyGlassLeft,
    balconyGlassRight,
    faucetWaterStream,
    deskLampShadeMat,
    rescueTruckGroup: truckGroup,
    truckRedBeacon,
    truckBlueBeacon,
  };
}

export interface DoorRig {
  pivot: THREE.Group;
  hotGlowRim: THREE.Group;
  hotEmberMat: THREE.MeshBasicMaterial;
  hotLight: THREE.PointLight | null;
  sealTowelMesh: THREE.Mesh;
}

export function createDoorMesh(door: DoorState): DoorRig {
  const pivot = new THREE.Group();
  const variant =
    door.role === 'elevator'
      ? 'elevator'
      : door.role === 'dorm' || door.role === 'hot_room'
        ? 'wood'
        : 'fire_exit';
  const doorCode = door.role === 'dorm' ? '402' : door.role === 'hot_room' ? '404' : door.label;
  const tex = createDoorSurfaceTexture(doorCode, variant);

  const panelW = door.width;
  const panelH = 2.24;
  const panelGeo = new THREE.BoxGeometry(
    door.axis === 'x' ? panelW : 0.14,
    panelH,
    door.axis === 'x' ? 0.14 : panelW
  );
  const panelMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.65 });
  const panel = new THREE.Mesh(panelGeo, panelMat);

  // 合页定位在门一侧边缘，推门时绕门轴真实旋转打开！
  if (door.axis === 'x') {
    pivot.position.set(door.x - panelW * 0.5, 0, door.z);
    panel.position.set(panelW * 0.5, panelH * 0.5, 0);
  } else {
    pivot.position.set(door.x, 0, door.z - panelW * 0.5);
    panel.position.set(0, panelH * 0.5, panelW * 0.5);
  }
  pivot.add(panel);

  // 门把手（银色金属）
  const handle = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.06, 0.22),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
  );
  if (door.axis === 'x') {
    handle.position.set(panelW - 0.22, 1.05, 0);
  } else {
    handle.position.set(0, 1.05, panelW - 0.22);
  }
  pivot.add(handle);

  // 高温警示火光门缝灯带（门框四周与底缝透出炽热红橙火光 + 真实动态火光外溢点光源，让 94°C 404 火门极富压迫感！）
  const hotGlowRim = new THREE.Group();
  const hotEmberMat = new THREE.MeshBasicMaterial({
    color: 0xff3b0a,
    transparent: true,
    opacity: 0.85,
  });
  const botCrack = new THREE.Mesh(
    new THREE.BoxGeometry(door.axis === 'x' ? panelW : 0.2, 0.065, door.axis === 'x' ? 0.2 : panelW),
    hotEmberMat
  );
  botCrack.position.set(panel.position.x, 0.04, panel.position.z);
  hotGlowRim.add(botCrack);
  const topCrack = new THREE.Mesh(
    new THREE.BoxGeometry(door.axis === 'x' ? panelW : 0.18, 0.045, door.axis === 'x' ? 0.18 : panelW),
    hotEmberMat
  );
  topCrack.position.set(panel.position.x, panelH - 0.02, panel.position.z);
  hotGlowRim.add(topCrack);
  for (const offset of [0.02, panelW - 0.02]) {
    const sideCrack = new THREE.Mesh(new THREE.BoxGeometry(0.05, panelH, 0.18), hotEmberMat);
    if (door.axis === 'x') {
      sideCrack.position.set(offset, panelH * 0.5, 0);
    } else {
      sideCrack.position.set(0, panelH * 0.5, offset);
      sideCrack.rotation.y = Math.PI / 2;
    }
    hotGlowRim.add(sideCrack);
  }
  hotGlowRim.visible = false;
  pivot.add(hotGlowRim);

  let hotLight: THREE.PointLight | null = null;
  if (door.isHot) {
    hotLight = new THREE.PointLight(0xff4500, 0, 5.6, 1.5);
    hotLight.position.set(panel.position.x, 0.65, door.axis === 'x' ? 0.42 : 0);
    pivot.add(hotLight);
  }

  // 场景 3 封堵门缝用的折叠湿毛巾长条
  const sealTowelMesh = new THREE.Mesh(
    new THREE.BoxGeometry(door.axis === 'x' ? panelW : 0.28, 0.16, door.axis === 'x' ? 0.28 : panelW),
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.8,
    })
  );
  sealTowelMesh.position.set(panel.position.x, 0.08, panel.position.z);
  sealTowelMesh.visible = false;
  pivot.add(sealTowelMesh);

  // 违规杂物锁堵门路障（纸箱堆 + 警示牌，直观警示“严禁堵塞安全出口”！）
  if (door.blockedByClutter) {
    const clutterGroup = new THREE.Group();
    const inwardX = door.role === 'west_exit' ? 0.62 : -0.62;
    const boxMat = new THREE.MeshStandardMaterial({ color: 0xb48454, roughness: 0.85 });
    const tapeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xb45309, emissiveIntensity: 0.35 });
    const box1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.62, 0.78), boxMat);
    box1.position.set(inwardX, 0.31, panel.position.z - 0.36);
    box1.rotation.y = 0.14;
    clutterGroup.add(box1);

    const box2 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.68), boxMat);
    box2.position.set(inwardX + (door.role === 'west_exit' ? 0.06 : -0.06), 0.28, panel.position.z + 0.34);
    box2.rotation.y = -0.22;
    clutterGroup.add(box2);

    const box3 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.48, 0.62), tapeMat);
    box3.position.set(inwardX, 0.84, panel.position.z - 0.1);
    box3.rotation.y = 0.28;
    clutterGroup.add(box3);

    const warnSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.42),
      new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('杂物锁堵 · 禁堵出口', '#991b1b', '#fef08a') })
    );
    warnSign.position.set(inwardX + (door.role === 'west_exit' ? 0.36 : -0.36), 1.48, panel.position.z);
    warnSign.rotation.y = door.role === 'west_exit' ? Math.PI / 2 : -Math.PI / 2;
    clutterGroup.add(warnSign);
    pivot.add(clutterGroup);
  }

  return { pivot, hotGlowRim, hotEmberMat, hotLight, sealTowelMesh };
}

export interface FireRig {
  group: THREE.Group;
  /** 仅包含 3 片体积火焰面片；扑灭后仅隐藏火焰，保留焦黑电瓶车/电池与干粉残留！ */
  flameGroup: THREE.Group;
  /** 扑灭后覆盖在焦黑电瓶与地面的白色干粉残留 */
  powderDustGroup: THREE.Group;
  charredMat: THREE.MeshStandardMaterial;
  fairingMat?: THREE.MeshStandardMaterial;
  batteryMat?: THREE.MeshStandardMaterial;
  cordMat?: THREE.MeshStandardMaterial;
  stripLedMat?: THREE.MeshStandardMaterial;
  shaderMat: THREE.ShaderMaterial;
  light: THREE.PointLight;
}

let sharedPowderDustTex: THREE.CanvasTexture | null = null;

function getPowderDustTexture(): THREE.CanvasTexture | null {
  if (sharedPowderDustTex) return sharedPowderDustTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 256);
  // 中心微焦黑底印 + 外圈柔和羽化白色 ABC 干粉散射层，彻底告别硬边圆盘感
  const dustGrad = ctx.createRadialGradient(128, 128, 14, 128, 128, 122);
  dustGrad.addColorStop(0.0, 'rgba(38, 38, 42, 0.72)');
  dustGrad.addColorStop(0.28, 'rgba(203, 213, 225, 0.68)');
  dustGrad.addColorStop(0.58, 'rgba(226, 232, 240, 0.42)');
  dustGrad.addColorStop(0.84, 'rgba(226, 232, 240, 0.12)');
  dustGrad.addColorStop(1.0, 'rgba(226, 232, 240, 0.0)');
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, 0, 256, 256);

  // 散落细微白粉颗粒与喷扫轨迹（确定性伪随机）
  let s = 48271;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 160; i++) {
    const ang = rnd() * Math.PI * 2;
    const dist = Math.pow(rnd(), 0.72) * 116;
    const x = 128 + Math.cos(ang) * dist;
    const y = 128 + Math.sin(ang) * dist;
    const r = 2 + rnd() * 9;
    const alpha = (1 - dist / 124) * (0.12 + rnd() * 0.24);
    ctx.fillStyle = `rgba(241, 245, 249, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  sharedPowderDustTex = tex;
  return tex;
}

export function createFireMesh(fire: FireState): FireRig {
  const group = new THREE.Group();
  group.position.set(fire.x, 0, fire.z);

  // 焦黑起火杂物 / 带电飞线违规电动车真实踏板车轮廓（扑灭后依然留在走廊，仅熄灭红热余辉并覆上柔边干粉！）
  const charredMat = new THREE.MeshStandardMaterial({
    color: 0x1e222a,
    emissive: 0x7c2d12,
    emissiveIntensity: 0.85,
    roughness: 0.72,
    metalness: 0.22,
  });
  const fairingMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    emissive: 0x6b2112,
    emissiveIntensity: 0.45,
    roughness: 0.42,
    metalness: 0.28,
  });
  let batteryMat: THREE.MeshStandardMaterial | undefined;
  let cordMat: THREE.MeshStandardMaterial | undefined;
  let stripLedMat: THREE.MeshStandardMaterial | undefined;

  // 底部接触软阴影（让电动车/杂物稳稳“踩”在走廊地砖上，零额外阴影 pass！）
  const contactBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(fire.electrical ? 1.85 : 1.55, fire.electrical ? 1.05 : 1.15),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  contactBlob.rotation.x = -Math.PI / 2;
  contactBlob.position.set(0, 0.007, 0);
  group.add(contactBlob);

  // 火源正上方天花板高温熏黑炭化印（强化灾难现场真实感，0 运行时开销）
  const sootDecal = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.8),
    new THREE.MeshBasicMaterial({
      map: createCeilingSootTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  sootDecal.rotation.x = Math.PI / 2;
  sootDecal.position.set(0, CEILING_HEIGHT - 0.014, 0);
  group.add(sootDecal);

  if (fire.electrical) {
    const darkRubberMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.92 });
    const chromeMetalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.82, roughness: 0.25 });
    const fenderMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65, metalness: 0.18 });

    // 1. 低重心平踏板底盘 + 防滑踏板面
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.085, 0.36), charredMat);
    deck.position.set(0.05, 0.24, 0);
    group.add(deck);

    // 2. 后座主体车壳（梯形收尾）+ 加厚软包鞍座 + 后金属扶手靠背 + 红色尾灯
    const rearBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.32, 0.34), fairingMat);
    rearBody.position.set(-0.28, 0.44, 0);
    group.add(rearBody);
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.11, 0.29), darkRubberMat);
    saddle.position.set(-0.28, 0.64, 0);
    group.add(saddle);
    const backrestPost = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.26, 6), chromeMetalMat);
    backrestPost.position.set(-0.56, 0.72, 0);
    backrestPost.rotation.z = 0.22;
    group.add(backrestPost);
    const backrestPad = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.22), darkRubberMat);
    backrestPad.position.set(-0.59, 0.84, 0);
    group.add(backrestPad);
    const tailLight = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.08, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x991b1b, emissive: 0x7f1d1d, emissiveIntensity: 0.45, roughness: 0.3 })
    );
    tailLight.position.set(-0.6, 0.5, 0);
    group.add(tailLight);

    // 3. 鼓包外露的违规改装黑色锂电池仓（带金属警示条与高温红热反馈！）
    batteryMat = new THREE.MeshStandardMaterial({
      color: 0x27272a,
      emissive: 0xdc2626,
      emissiveIntensity: 0.62,
      roughness: 0.55,
      metalness: 0.2,
    });
    const batteryPack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.32), batteryMat);
    batteryPack.position.set(0.02, 0.4, 0);
    group.add(batteryPack);
    const batteryStrap = new THREE.Mesh(new THREE.BoxGeometry(0.375, 0.04, 0.33), chromeMetalMat);
    batteryStrap.position.set(0.02, 0.43, 0);
    group.add(batteryStrap);

    // 4. 前斜护腿挡风罩 + 双前叉减震管 + 圆形大灯罩 + 金属车筐
    const frontShield = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.68, 0.34), fairingMat);
    frontShield.position.set(0.44, 0.62, 0);
    frontShield.rotation.z = -0.22;
    group.add(frontShield);
    for (const fz of [-0.09, 0.09]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8), chromeMetalMat);
      fork.position.set(0.5, 0.48, fz);
      fork.rotation.z = -0.2;
      group.add(fork);
    }
    const headlightHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.082, 0.1, 12), charredMat);
    headlightHousing.rotation.z = Math.PI / 2;
    headlightHousing.position.set(0.55, 0.86, 0);
    group.add(headlightHousing);
    const headlightLens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.064, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.15, metalness: 0.25 })
    );
    headlightLens.rotation.z = Math.PI / 2;
    headlightLens.position.set(0.6, 0.86, 0);
    group.add(headlightLens);
    // 简约金属网格前车筐轮廓
    const basketBottom = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.02, 0.28), fenderMat);
    basketBottom.position.set(0.64, 0.7, 0);
    group.add(basketBottom);
    const basketRim = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.024, 0.3), chromeMetalMat);
    basketRim.position.set(0.66, 0.9, 0);
    group.add(basketRim);

    // 5. 前后车轮（宽胎 + 金属轮毂 + 挡泥板 + 脚撑）
    for (const wx of [-0.52, 0.54]) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.13, 16), darkRubberMat);
      tire.rotation.x = Math.PI / 2;
      tire.position.set(wx, 0.24, 0);
      group.add(tire);
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.145, 12), chromeMetalMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(wx, 0.24, 0);
      group.add(rim);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.16, 8), charredMat);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(wx, 0.24, 0);
      group.add(hub);
      // 上弧挡泥板
      const fender = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.035, 0.16), fenderMat);
      fender.position.set(wx, 0.5, 0);
      group.add(fender);
    }
    const kickstand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.3, 6), chromeMetalMat);
    kickstand.position.set(-0.18, 0.12, 0.2);
    kickstand.rotation.x = 0.42;
    kickstand.rotation.z = 0.28;
    group.add(kickstand);

    // 6. 立管 + 车把 + 橡胶握把 + 仪表小屏
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.036, 0.38, 8), chromeMetalMat);
    stem.position.set(0.49, 1.0, 0);
    stem.rotation.z = -0.18;
    group.add(stem);
    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.62, 8), chromeMetalMat);
    handlebar.rotation.x = Math.PI / 2;
    handlebar.position.set(0.52, 1.17, 0);
    group.add(handlebar);
    for (const gz of [-0.26, 0.26]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 8), darkRubberMat);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0.52, 1.17, gz);
      group.add(grip);
    }
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.16), darkRubberMat);
    dash.position.set(0.52, 1.2, 0);
    dash.rotation.z = -0.35;
    group.add(dash);

    // 7. 从 405 房门缝拖出的橙黄违规飞线电缆 + 地面白色过载插线板（带红开关！）
    cordMat = new THREE.MeshStandardMaterial({
      color: 0xf97316,
      emissive: 0xea580c,
      emissiveIntensity: 0.75,
    });
    const cord = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.028, 2.25), cordMat);
    cord.position.set(0.15, 0.022, -1.12);
    group.add(cord);
    const powerStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.042, 0.11),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.45 })
    );
    powerStrip.position.set(-0.22, 0.024, -0.58);
    powerStrip.rotation.y = 0.25;
    group.add(powerStrip);
    stripLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xff2222,
      emissiveIntensity: 2.4,
    });
    const stripLed = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.04), stripLedMat);
    stripLed.position.set(-0.1, 0.032, -0.55);
    group.add(stripLed);
  } else {
    const debris = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.38, 0.78), charredMat);
    debris.position.y = 0.19;
    group.add(debris);
  }

  // 扑灭后的柔边散射白色干粉 + 中心焦痕残留层（平时隐藏，灭火成功立刻显露在焦黑电瓶车与地砖上！）
  const powderDustGroup = new THREE.Group();
  const powderTex = getPowderDustTexture();
  const powderFloorMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    map: powderTex ?? undefined,
    roughness: 0.96,
    metalness: 0.0,
    transparent: true,
    opacity: powderTex ? 0.92 : 0.42,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const powderFloor = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.35), powderFloorMat);
  powderFloor.rotation.x = -Math.PI / 2;
  powderFloor.position.set(0.05, 0.014, 0.02);
  powderDustGroup.add(powderFloor);

  const powderCapMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
  });
  const powderCap = new THREE.Mesh(
    new THREE.BoxGeometry(fire.electrical ? 0.46 : 0.82, 0.032, fire.electrical ? 0.34 : 0.54),
    powderCapMat
  );
  powderCap.position.set(fire.electrical ? 0.12 : 0, fire.electrical ? 0.57 : 0.39, 0);
  powderDustGroup.add(powderCap);
  powderDustGroup.visible = false;
  group.add(powderDustGroup);

  // 3 片交叉 3D 体积火焰面片独立分组（灭火后只隐藏火焰，绝不把电瓶车一起藏没！）
  const flameGroup = new THREE.Group();
  const shaderMat = createVolumetricFireShader();
  const planeGeo = new THREE.PlaneGeometry(fire.radius * 1.45, 2.25);
  for (let i = 0; i < 3; i++) {
    const p = new THREE.Mesh(planeGeo, shaderMat);
    p.position.y = 1.1;
    p.rotation.y = (i * Math.PI) / 3;
    flameGroup.add(p);
  }
  group.add(flameGroup);

  const light = new THREE.PointLight(0xff6b1a, 5.5, 11, 1.6);
  light.position.set(0, 1.35, 0);
  group.add(light);

  return {
    group,
    flameGroup,
    powderDustGroup,
    charredMat,
    fairingMat,
    batteryMat,
    cordMat,
    stripLedMat,
    shaderMat,
    light,
  };
}

export interface InteractableRig {
  group: THREE.Group;
  beaconRing: THREE.Mesh;
  removableMesh?: THREE.Object3D;
  /** 消防器材箱玻璃前门铰链（拉开后真实旋转敞开） */
  cabinetDoorPivot?: THREE.Group;
  /** 配电箱真实金属闸刀手柄铰链（拉断总闸后从合闸 UP 扳至分闸 DOWN） */
  leverPivot?: THREE.Group;
  /** 配电箱 / 报警按钮状态指示灯材质 */
  statusLedMat?: THREE.MeshStandardMaterial;
}

export function createInteractableMesh(it: InteractableState): InteractableRig {
  const group = new THREE.Group();
  group.position.set(it.x, 0, it.z);

  const ringColor =
    it.kind === 'sink_towel' || it.kind === 'water_bucket'
      ? 0x38bdf8
      : it.kind === 'roommate'
        ? 0xa855f7
        : it.kind === 'extinguisher' || it.kind === 'breaker_box' || it.kind === 'neighbor_403'
          ? 0xf59e0b
          : it.kind === 'alarm_box'
            ? 0xef4444
            : 0x22c55e;

  // 地面柔和引导脉冲环（方便玩家在浓烟中第一时间辨识消防设施位置！）
  const beaconRing = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.56, 20),
    new THREE.MeshBasicMaterial({
      color: ringColor,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    })
  );
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.04;
  group.add(beaconRing);

  let removableMesh: THREE.Object3D | undefined;
  let cabinetDoorPivot: THREE.Group | undefined;
  let leverPivot: THREE.Group | undefined;
  let statusLedMat: THREE.MeshStandardMaterial | undefined;

  if (it.kind === 'roommate') {
    // 402 下铺熟睡室友（被褥隆起 + 头部轮廓 + 床边微亮微信通知手机屏，彻底移除出戏的「熟睡室友」悬空牌！）
    const mateGroup = new THREE.Group();
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.7 })
    );
    head.position.set(-0.85, 0.88, -0.78);
    mateGroup.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.165, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
    );
    hair.position.set(-0.85, 0.91, -0.82);
    mateGroup.add(hair);

    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.24, 1.15, 10),
      new THREE.MeshStandardMaterial({
        color: 0x6366f1,
        emissive: 0x312e81,
        emissiveIntensity: 0.22,
        roughness: 0.88,
      })
    );
    torso.rotation.x = Math.PI / 2;
    torso.position.set(-0.85, 0.84, 0.05);
    mateGroup.add(torso);

    // 枕边亮起微光的室友手机（凌晨宿舍群消息通知，自然视觉引导无字牌违和感！）
    const phoneGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.015, 0.17),
      new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x38bdf8, emissiveIntensity: 1.6 })
    );
    phoneGlow.position.set(-0.46, 0.75, -0.72);
    phoneGlow.rotation.y = 0.25;
    mateGroup.add(phoneGlow);

    group.add(mateGroup);
    removableMesh = mateGroup;
  } else if (it.kind === 'sink_towel') {
    // 折叠在洗手台边缘的柔软棉毛巾（自然纯白淡蓝棉布质感，告别发光蓝砖！）
    const towel = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.065, 0.44),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0x0284c7,
        emissiveIntensity: 0.14,
        roughness: 0.92,
      })
    );
    towel.position.set(0.45, 0.895, 0.48);
    towel.rotation.y = 0.12;
    group.add(towel);
    removableMesh = towel;
  } else if (it.kind === 'extinguisher') {
    // 真实高校宿舍走廊「红色玻璃门消防器材箱」+ 内部精修 ABC 干粉灭火器（压力表 + 橡胶软管 + 黄色安全保险销！）
    const cabRedMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.36, metalness: 0.42 });
    const cabDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
    const chromePartMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 });

    // 底部金属底座（紧贴走廊瓷砖，绝不悬空裸放！）
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.34), cabDarkMat);
    plinth.position.set(0, 0.05, -0.06);
    group.add(plinth);

    // 消防箱背板、顶板、左右侧壁与内腔底托
    const cabBack = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.92, 0.04), cabRedMat);
    cabBack.position.set(0, 0.56, -0.2);
    group.add(cabBack);
    const cabBottom = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.3), cabRedMat);
    cabBottom.position.set(0, 0.12, -0.06);
    group.add(cabBottom);
    const cabTop = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.32), cabRedMat);
    cabTop.position.set(0, 1.02, -0.06);
    group.add(cabTop);
    for (const sx of [-0.28, 0.28]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.92, 0.3), cabRedMat);
      side.position.set(sx, 0.56, -0.06);
      group.add(side);
    }
    const innerBack = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.84), cabDarkMat);
    innerBack.position.set(0, 0.56, -0.175);
    group.add(innerBack);

    // 可真实铰链旋转打开的红色金属边框透明玻璃门（左侧合页、右侧银色门锁扣）
    cabinetDoorPivot = new THREE.Group();
    cabinetDoorPivot.position.set(-0.28, 0.56, 0.09);
    const glassPane = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.74, 0.015),
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.32,
        roughness: 0.1,
        metalness: 0.2,
      })
    );
    glassPane.position.set(0.28, 0, 0);
    cabinetDoorPivot.add(glassPane);
    const doorTopBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.03), cabRedMat);
    doorTopBar.position.set(0.28, 0.41, 0);
    cabinetDoorPivot.add(doorTopBar);
    const doorBotBar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.03), cabRedMat);
    doorBotBar.position.set(0.28, -0.41, 0);
    cabinetDoorPivot.add(doorBotBar);
    for (const bx of [0.02, 0.54]) {
      const doorSideBar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.86, 0.03), cabRedMat);
      doorSideBar.position.set(bx, 0, 0);
      cabinetDoorPivot.add(doorSideBar);
    }
    const doorLatch = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.14, 0.05), chromePartMat);
    doorLatch.position.set(0.51, 0.04, 0.025);
    cabinetDoorPivot.add(doorLatch);
    group.add(cabinetDoorPivot);

    // 消防箱上方标牌
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.38),
      new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('消防器材箱', '#991b1b', '#fef08a') })
    );
    sign.position.set(0, 1.38, -0.18);
    group.add(sign);

    // 箱内精细 3D ABC 干粉灭火器（钢瓶 + 白标带 + 压力表绿盘 + 压把 + 黄色保险销拉环 + 黑色橡胶软管喷口！）
    const extGroup = new THREE.Group();
    extGroup.position.set(0, 0.14, -0.05);
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.115, 0.52, 16),
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.3,
        roughness: 0.28,
        metalness: 0.42,
      })
    );
    cyl.position.y = 0.27;
    extGroup.add(cyl);
    const labelBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.118, 0.118, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
    );
    labelBand.position.y = 0.31;
    extGroup.add(labelBand);
    const valve = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.042, 0.09, 10),
      new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.8, roughness: 0.25 })
    );
    valve.position.y = 0.57;
    extGroup.add(valve);
    // 压力表（绿色合格区）
    const gauge = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.02, 12),
      new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.65 })
    );
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0, 0.58, 0.042);
    extGroup.add(gauge);
    // 顶部金属压把 + 醒目黄色安全保险销拉环！
    const leverTop = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.024, 0.03), chromePartMat);
    leverTop.position.set(-0.04, 0.63, 0);
    leverTop.rotation.z = 0.2;
    extGroup.add(leverTop);
    const pinRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.008, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.9 })
    );
    pinRing.position.set(0.055, 0.61, 0.02);
    extGroup.add(pinRing);
    // 黑色橡胶喷射软管 + 喇叭喷口
    const hoseTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.44, 8),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
    );
    hoseTube.position.set(0.125, 0.36, 0.03);
    hoseTube.rotation.z = -0.14;
    extGroup.add(hoseTube);
    const hornTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.038, 0.11, 10),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
    );
    hornTip.position.set(0.15, 0.12, 0.04);
    hornTip.rotation.x = Math.PI;
    extGroup.add(hornTip);

    group.add(extGroup);
    removableMesh = extGroup;
  } else if (it.kind === 'alarm_box') {
    // 真实消防手动破玻报警按钮（红壳 + 白色破玻按压中心 + 顶部状态指示灯！）
    const casing = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.3, 0.09),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.35, metalness: 0.2 })
    );
    casing.position.set(0, 1.35, -0.12);
    group.add(casing);

    const glassCenter = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.16, 0.025),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 })
    );
    glassCenter.position.set(0, 1.32, -0.072);
    group.add(glassCenter);

    const pressDot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.018, 14),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 })
    );
    pressDot.rotation.x = Math.PI / 2;
    pressDot.position.set(0, 1.32, -0.056);
    group.add(pressDot);

    statusLedMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: 0xef4444,
      emissiveIntensity: 0.35,
    });
    const alarmLed = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), statusLedMat);
    alarmLed.position.set(0, 1.44, -0.07);
    group.add(alarmLed);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.75, 0.34),
      new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('火警报警', '#b91c1c', '#ffffff') })
    );
    sign.position.set(0, 1.72, -0.12);
    group.add(sign);
  } else if (it.kind === 'breaker_box') {
    // 4F 走廊工业钢制配电总闸箱（深灰箱体 + 黄边高压警告框 + 红绿运行指示灯 + 可真实上下扳动的金属闸刀手柄！）
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 0.76, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.58, roughness: 0.38 })
    );
    box.position.set(0, 1.38, -0.08);
    group.add(box);
    const panelRecess = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.58, 0.03),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 })
    );
    panelRecess.position.set(0, 1.38, 0.005);
    group.add(panelRecess);
    const yellowTrim = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.04, 0.03),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35 })
    );
    yellowTrim.position.set(0, 1.67, 0.01);
    group.add(yellowTrim);

    // 通电状态指示灯（拉闸前亮红灯闪烁，拉闸断电后切为绿灯常亮！）
    statusLedMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 2.2,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), statusLedMat);
    led.position.set(0.14, 1.56, 0.028);
    group.add(led);

    // 可真实向下扳动的工业闸刀手柄（合闸 UP = -0.55 rad → 拉闸分断 DOWN = +0.68 rad！）
    leverPivot = new THREE.Group();
    leverPivot.position.set(0, 1.34, 0.025);
    const leverArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.22, 0.04),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8, roughness: 0.25 })
    );
    leverArm.position.set(0, 0.08, 0.04);
    leverPivot.add(leverArm);
    const leverGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.22, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x991b1b, emissiveIntensity: 0.5 })
    );
    leverGrip.rotation.z = Math.PI / 2;
    leverGrip.position.set(0, 0.17, 0.07);
    leverPivot.add(leverGrip);
    leverPivot.rotation.x = -0.55;
    group.add(leverPivot);

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.34),
      new THREE.MeshBasicMaterial({ map: createSignPlaqueTexture('⚡ 配电总闸', '#854d0e', '#fef08a') })
    );
    sign.position.set(0, 1.94, -0.06);
    group.add(sign);
  } else if (it.kind === 'water_bucket') {
    // 真实宿舍走廊清洁角：蓝色塑料接水盆 + 清澈反光水面 + 靠墙木柄棉拖把（移除出戏的悬空文字牌！）
    const bucketGroup = new THREE.Group();
    const tub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.25, 0.28, 18),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42 })
    );
    tub.position.y = 0.14;
    bucketGroup.add(tub);
    const tubRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.018, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.35 })
    );
    tubRim.rotation.x = Math.PI / 2;
    tubRim.position.y = 0.28;
    bucketGroup.add(tubRim);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(0.285, 18),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.45, roughness: 0.12, metalness: 0.25 })
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.265;
    bucketGroup.add(water);
    // 靠在盆旁墙面的木柄拖把（强化生活实景感，彻底自然不违和！）
    const mopPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 1.32, 8),
      new THREE.MeshStandardMaterial({ color: 0xb48454, roughness: 0.78 })
    );
    mopPole.position.set(0.34, 0.66, 0.16);
    mopPole.rotation.x = -0.14;
    mopPole.rotation.z = 0.08;
    bucketGroup.add(mopPole);
    const mopHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.18, 10),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.95 })
    );
    mopHead.position.set(0.39, 0.1, 0.07);
    bucketGroup.add(mopHead);

    group.add(bucketGroup);
    removableMesh = bucketGroup;
  } else if (it.kind === 'neighbor_403') {
    // 403 门内透出的暖黄手电/室内门缝微光（彻底移除贴在门板中间的橙色「403 拍门求救」悬浮文字牌！）
    statusLedMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.6,
      transparent: true,
      opacity: 0.85,
    });
    const crackGroup = new THREE.Group();
    const botLight = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.04, 0.06), statusLedMat);
    botLight.position.set(0, 0.03, -0.05);
    crackGroup.add(botLight);
    const sideLight = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.15, 0.06), statusLedMat);
    sideLight.position.set(0.73, 1.1, -0.05);
    crackGroup.add(sideLight);
    group.add(crackGroup);
    removableMesh = crackGroup;
  } else if (it.kind === 'balcony_window') {
    // 南阳台已由实体推拉玻璃窗框、锁扣与不锈钢晾衣杆自然表达，彻底移除「阳台上风口」悬浮文字牌！
  }

  return { group, beaconRing, removableMesh, cabinetDoorPivot, leverPivot, statusLedMat };
}

export interface FirstPersonHandsRig {
  root: THREE.Group;
  wetTowelGroup: THREE.Group;
  extinguisherGroup: THREE.Group;
  actionHandGroup: THREE.Group;
  actionHandMat: THREE.MeshStandardMaterial;
}

/**
 * 第一人称双手装备：
 * - 左手：折叠浸湿毛巾（进浓烟时自动贴近口鼻）
 * - 右手：3D 红色干粉灭火器（对准火源喷射干粉）
 * - 前伸手背：按 T 试门温时向前伸出，凉门亮青色、滚烫火门闪灼橙！
 */
export function createFirstPersonHandsRig(): FirstPersonHandsRig {
  const root = new THREE.Group();

  // 左手湿毛巾
  const wetTowelGroup = new THREE.Group();
  wetTowelGroup.position.set(-0.42, -0.44, -0.68);
  const towel = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      roughness: 0.85,
    })
  );
  towel.rotation.set(0.25, 0.35, -0.2);
  wetTowelGroup.add(towel);
  wetTowelGroup.visible = false;
  root.add(wetTowelGroup);

  // 右手 3D 干粉灭火器（增加白标带、压力表绿盘与金属压把，与走廊消防箱内钢瓶造型统一！）
  const extinguisherGroup = new THREE.Group();
  extinguisherGroup.position.set(0.45, -0.44, -0.78);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.095, 0.42, 16),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.28, metalness: 0.38 })
  );
  extinguisherGroup.add(body);
  const handBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.098, 0.098, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 })
  );
  handBand.position.y = 0.02;
  extinguisherGroup.add(handBand);
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.04, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 })
  );
  neck.position.y = 0.24;
  extinguisherGroup.add(neck);
  const handGauge = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.016, 10),
    new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 })
  );
  handGauge.rotation.x = Math.PI / 2;
  handGauge.position.set(0, 0.25, 0.036);
  extinguisherGroup.add(handGauge);
  const horn = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.24, 10),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.7 })
  );
  horn.rotation.x = -Math.PI / 2;
  horn.position.set(-0.08, 0.18, -0.2);
  extinguisherGroup.add(horn);
  extinguisherGroup.visible = false;
  root.add(extinguisherGroup);

  // 伸手试门温/封缝/挥手动作手（带手腕衣袖与手指轮廓，更自然真实！）
  const actionHandGroup = new THREE.Group();
  actionHandGroup.position.set(0.24, -0.32, -0.68);
  const actionHandMat = new THREE.MeshStandardMaterial({
    color: 0xf1c29b,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.15,
    roughness: 0.65,
  });
  const sleeve = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.068, 0.28, 10),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 })
  );
  sleeve.rotation.x = Math.PI / 2.2;
  sleeve.position.set(0.02, -0.08, 0.16);
  actionHandGroup.add(sleeve);

  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.036), actionHandMat);
  palm.rotation.x = -0.3;
  actionHandGroup.add(palm);

  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.075, 0.024), actionHandMat);
    finger.position.set(-0.04 + i * 0.026, 0.085, -0.02);
    finger.rotation.x = -0.25;
    actionHandGroup.add(finger);
  }
  actionHandGroup.visible = false;
  root.add(actionHandGroup);

  return { root, wetTowelGroup, extinguisherGroup, actionHandGroup, actionHandMat };
}

export interface CompanionRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  leftLegPivot: THREE.Group;
  rightLegPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  torsoPivot: THREE.Group;
}

/**
 * 叫醒后真正起身弯腰跟随玩家逃生的 3D 室友模型（带髋部/肩部真实关节，按位移速度驱动真实迈步与摆臂！）
 */
export function createCompanionMesh(): CompanionRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();

  const hoodieMat = new THREE.MeshStandardMaterial({ color: 0x4f46e5, roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf1c29b, roughness: 0.65 });
  const towelMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x0284c7,
    emissiveIntensity: 0.35,
  });

  // 髋部铰接左右双腿（按真实移动位移驱动迈步，彻底告别滑行木桩感！）
  const buildLeg = (xOff: number): THREE.Group => {
    const hip = new THREE.Group();
    hip.position.set(xOff, 0.74, 0);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.068, 0.66, 10), pantsMat);
    leg.position.y = -0.33;
    hip.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.2), shoeMat);
    shoe.position.set(0, -0.69, -0.04);
    hip.add(shoe);
    return hip;
  };
  const leftLegPivot = buildLeg(-0.11);
  const rightLegPivot = buildLeg(0.11);
  bodyGroup.add(leftLegPivot, rightLegPivot);

  // 上身躯干（低姿奔跑时自然前倾！）
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.74, 0);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.58, 10), hoodieMat);
  torso.position.y = 0.29;
  torsoPivot.add(torso);

  // 左臂抬起用湿毛巾捂住口鼻
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.44, 8), hoodieMat);
  leftArm.position.set(-0.2, 0.52, -0.14);
  leftArm.rotation.x = -1.1;
  leftArm.rotation.z = -0.35;
  torsoPivot.add(leftArm);

  // 右臂肩部铰接，奔跑时与双腿反相自然摆臂
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.22, 0.52, 0);
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.048, 0.46, 8), hoodieMat);
  rightArm.position.y = -0.22;
  rightArmPivot.add(rightArm);
  torsoPivot.add(rightArmPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 12, 10), skinMat);
  head.position.set(0, 0.72, -0.02);
  torsoPivot.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.152, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.9 })
  );
  hair.position.set(0, 0.75, 0.01);
  torsoPivot.add(hair);

  // 捂在口鼻上的湿毛巾
  const mouthTowel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.1), towelMat);
  mouthTowel.position.set(0, 0.66, -0.15);
  torsoPivot.add(mouthTowel);

  bodyGroup.add(torsoPivot);
  group.add(bodyGroup);
  // 人物脚底软接触阴影（奔跑时牢牢贴地，彻底告别悬空塑料感！）
  const compShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.78),
    new THREE.MeshBasicMaterial({
      map: createContactShadowTexture(),
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  compShadow.rotation.x = -Math.PI / 2;
  compShadow.position.y = 0.01;
  group.add(compShadow);

  group.visible = false;
  return { group, bodyGroup, leftLegPivot, rightLegPivot, rightArmPivot, torsoPivot };
}

export interface FallingHazardRig {
  group: THREE.Group;
  ring: THREE.Mesh;
  debris: THREE.Mesh;
}

/**
 * 走廊突发受热坠落灯罩预警环 + 灼热灯管碎片模型
 */
export function createFallingHazardMesh(): FallingHazardRig {
  const group = new THREE.Group();

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.78, 1.15, 24),
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);

  const debris = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.12, 0.24),
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0xff5500,
      emissiveIntensity: 1.6,
      roughness: 0.4,
    })
  );
  debris.position.y = 2.9;
  group.add(debris);

  group.visible = false;
  return { group, ring, debris };
}
