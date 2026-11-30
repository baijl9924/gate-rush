import * as THREE from 'three';

export interface PbrMaterialMaps {
  floorDiff: THREE.Texture;
  floorNor: THREE.Texture;
  wallDiff: THREE.Texture;
  wallNor: THREE.Texture;
  woodDiff: THREE.Texture;
  woodNor: THREE.Texture;
  metalDiff: THREE.Texture;
  metalNor: THREE.Texture;
  concreteDiff: THREE.Texture;
  concreteNor: THREE.Texture;
  brickDiff: THREE.Texture;
  brickNor: THREE.Texture;
}

/**
 * 加载 Poly Haven CC0 实拍 1K PBR 漫反射 + 法线贴图（WebP 压缩，总包体 ~1.2MB），并通过 LoadingManager 回调加载进度。
 */
export function loadRealPbrTextures(onProgress?: (pct: number) => void): PbrMaterialMaps {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => {
    if (total > 0) onProgress?.(Math.min(100, Math.round((loaded / total) * 100)));
  };
  manager.onLoad = () => onProgress?.(100);
  manager.onError = () => onProgress?.(100);

  const loader = new THREE.TextureLoader(manager);
  const base = ((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/').replace(/\/$/, '');

  const loadTex = (file: string, rx: number, ry: number, isColor: boolean): THREE.Texture => {
    const tex = loader.load(`${base}/textures/${file}`);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = 4;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    floorDiff: loadTex('floor_diff.webp', 24, 7, true),
    floorNor: loadTex('floor_nor.webp', 24, 7, false),
    wallDiff: loadTex('wall_diff.webp', 6, 1.5, true),
    wallNor: loadTex('wall_nor.webp', 6, 1.5, false),
    woodDiff: loadTex('wood_diff.webp', 1, 1.5, true),
    woodNor: loadTex('wood_nor.webp', 1, 1.5, false),
    metalDiff: loadTex('metal_diff.webp', 1.2, 1.8, true),
    metalNor: loadTex('metal_nor.webp', 1.2, 1.8, false),
    concreteDiff: loadTex('concrete_diff.webp', 4, 2, true),
    concreteNor: loadTex('concrete_nor.webp', 4, 2, false),
    brickDiff: loadTex('brick_diff.webp', 7, 4, true),
    brickNor: loadTex('brick_nor.webp', 7, 4, false),
  };
}

/**
 * 程序化生成 3D 大学宿舍楼高清建筑贴图（零外部图片依赖）：
 * - 走廊瓷砖地面、经典宿舍墙裙墙面
 * - 荧光绿「安全出口 EXIT」高位与贴地指示牌
 * - 402 房门牌、木门纹理、电梯金属双开门、消防箱与手动报警器标识
 */

export function createFloorTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3c434d';
  ctx.fillRect(0, 0, 256, 256);

  const step = 64;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      const alt = ((x / step) + (y / step)) % 2 === 0;
      ctx.fillStyle = alt ? '#47505c' : '#404854';
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 10);
  tex.needsUpdate = true;
  return tex;
}

export function createCorridorWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  // 上半段暖白灰抹灰墙面
  ctx.fillStyle = '#b9c0c8';
  ctx.fillRect(0, 0, 256, 154);

  // 中腰装饰线
  ctx.fillStyle = '#53606e';
  ctx.fillRect(0, 154, 256, 8);

  // 下半段经典高校宿舍深灰蓝墙裙（耐脏易辨认）
  ctx.fillStyle = '#3b4a59';
  ctx.fillRect(0, 162, 256, 84);

  // 踢脚线
  ctx.fillStyle = '#242c36';
  ctx.fillRect(0, 246, 256, 10);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(4, 1);
  tex.needsUpdate = true;
  return tex;
}

export function createExitSignTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#052e16';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = '#4ade80';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 496, 144);

  ctx.fillStyle = '#4ade80';
  ctx.font = '900 60px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createDoorSurfaceTexture(label: string, variant: 'wood' | 'fire_exit' | 'elevator'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  if (variant === 'elevator') {
    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#525d6b');
    grad.addColorStop(0.48, '#738091');
    grad.addColorStop(0.5, '#1e293b');
    grad.addColorStop(0.52, '#738091');
    grad.addColorStop(1, '#525d6b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(36, 48, 184, 62);
    ctx.fillStyle = '#f59e0b';
    ctx.font = 'bold 34px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('电 梯 4F', 128, 91);

    // 警示贴纸
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(34, 175, 188, 56);
    ctx.fillStyle = '#fef2f2';
    ctx.font = 'bold 22px "PingFang SC", sans-serif';
    ctx.fillText('火警严禁乘梯', 128, 211);
  } else if (variant === 'fire_exit') {
    ctx.fillStyle = '#2d4a3e';
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 8;
    ctx.strokeRect(12, 12, 232, 488);

    // 推杆横条与透明观察窗
    ctx.fillStyle = '#14241e';
    ctx.fillRect(68, 70, 120, 140);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(36, 286, 184, 26);

    ctx.fillStyle = '#bbf7d0';
    ctx.font = 'bold 28px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label.slice(0, 6), 128, 376);
  } else {
    // 宿舍木门
    ctx.fillStyle = '#6b442a';
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = '#472c1a';
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 26, 220, 210);
    ctx.strokeRect(18, 264, 220, 220);

    // 蓝色高校宿舍门牌号
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(72, 66, 112, 54);
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 3;
    ctx.strokeRect(75, 69, 106, 48);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label.slice(0, 4), 128, 104);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSignPlaqueTexture(title: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = fgHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.fillStyle = fgHex;
  const fontSize = title.length > 6 ? 28 : 38;
  ctx.font = `900 ${fontSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 66, 224);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


/** 4 号宿舍楼外立面写实三格推拉窗贴图（亮灯寝室带窗帘/暖光层次，熄灯寝室带夜空微反光，彻底告别纯白发光块！） */
export function createDormWindowTexture(lit: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  // 外层深灰铝合金窗框
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, 256, 192);

  if (lit) {
    // 温暖室内灯光渐变（上暖黄、下微暗桌面投影）
    const grad = ctx.createLinearGradient(0, 12, 0, 180);
    grad.addColorStop(0, '#fef08a');
    grad.addColorStop(0.55, '#f59e0b');
    grad.addColorStop(1, '#78350f');
    ctx.fillStyle = grad;
    ctx.fillRect(12, 12, 232, 168);

    // 左侧半拉蓝灰布窗帘 + 室内上下铺/书桌暗影剪影
    ctx.fillStyle = 'rgba(30, 41, 59, 0.52)';
    ctx.fillRect(12, 12, 52, 168);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fillRect(184, 12, 60, 168);
    ctx.fillStyle = 'rgba(28, 25, 23, 0.35)';
    ctx.fillRect(64, 128, 120, 52);
  } else {
    // 凌晨熄灯寝室玻璃夜空反光
    const grad = ctx.createLinearGradient(0, 12, 256, 180);
    grad.addColorStop(0, '#1e293b');
    grad.addColorStop(0.5, '#0f172a');
    grad.addColorStop(1, '#020617');
    ctx.fillStyle = grad;
    ctx.fillRect(12, 12, 232, 168);

    // 玻璃斜向微反光带
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.beginPath();
    ctx.moveTo(28, 12);
    ctx.lineTo(74, 12);
    ctx.lineTo(36, 180);
    ctx.lineTo(12, 180);
    ctx.closePath();
    ctx.fill();
  }

  // 三格竖向窗棂 + 上亮子横梁
  ctx.fillStyle = '#334155';
  ctx.fillRect(12, 52, 232, 7);
  ctx.fillRect(88, 12, 7, 168);
  ctx.fillRect(164, 12, 7, 168);

  // 窗框内边高光
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 236, 172);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 消防车车身侧面「中国消防 119 应急救援」涂装标识 */
export function createFireTruckLiveryTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, 512, 128);

  // 底部荧光黄白反光涂装条
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 96, 512, 14);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 112, 512, 8);

  // 左侧醒目 119 数字 + 徽章框
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(18, 18, 132, 66);
  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 50px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('119', 84, 53);

  // 右侧「中国消防 · 应急救援」
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 38px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('中国消防', 172, 46);
  ctx.fillStyle = '#fef08a';
  ctx.font = '700 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('CHINA FIRE RESCUE · 云梯救援队', 172, 80);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 中国消防应急救援车辆专用车牌贴图 */
export function createFirePlateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#dc2626';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 72);

  ctx.fillStyle = '#dc2626';
  ctx.font = '900 36px "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('消A', 16, 42);

  ctx.fillStyle = '#0f172a';
  ctx.font = '900 34px monospace';
  ctx.fillText('0119', 84, 42);

  ctx.fillStyle = '#dc2626';
  ctx.font = '900 28px "PingFang SC", sans-serif';
  ctx.fillText('应急', 176, 42);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 程序化生成走廊/寝室地面粗糙度贴图与微凹凸贴图（遵循 web-3d-cinematic-polish 规范）：
 * - 瓷砖缝隙高粗糙哑光（0.92），瓷砖表面半光釉面 + 局部打蜡/微湿反射差异（0.24–0.44），
 *   让火光、红色警闪灯、安全出口绿光与手机手电在地面拉出真实电影级高光倒影！
 */
export function createFloorRoughnessAndBumpMaps(): {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d')!;

  rCtx.fillStyle = 'rgb(236, 236, 236)';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = 'rgb(38, 38, 38)';
  bCtx.fillRect(0, 0, size, size);

  const tiles = 4;
  const step = size / tiles;
  const grout = 6;
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const seed = Math.sin(tx * 17.3 + ty * 31.7) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const baseRough = Math.round(64 + frac * 42);
      rCtx.fillStyle = `rgb(${baseRough}, ${baseRough}, ${baseRough})`;
      rCtx.fillRect(tx * step + grout / 2, ty * step + grout / 2, step - grout, step - grout);

      const baseBump = Math.round(205 + (frac - 0.5) * 26);
      bCtx.fillStyle = `rgb(${baseBump}, ${baseBump}, ${baseBump})`;
      bCtx.fillRect(tx * step + grout / 2, ty * step + grout / 2, step - grout, step - grout);
    }
  }

  for (let i = 0; i < 24; i++) {
    const px = (i * 97 + 41) % size;
    const py = (i * 151 + 29) % size;
    const rad = 36 + (i % 5) * 26;
    const isGlossy = i % 3 !== 0;
    const grad = rCtx.createRadialGradient(px, py, 4, px, py, rad);
    grad.addColorStop(0, isGlossy ? 'rgba(32, 32, 32, 0.58)' : 'rgba(198, 198, 198, 0.3)');
    grad.addColorStop(1, 'rgba(128, 128, 128, 0)');
    rCtx.fillStyle = grad;
    rCtx.beginPath();
    rCtx.arc(px, py, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(24, 7);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(24, 7);
  bumpMap.anisotropy = 4;
  bumpMap.needsUpdate = true;

  return { roughnessMap, bumpMap };
}

/** 室外夜间微湿广场粗糙度贴图（消防车红蓝警灯与路灯在微湿路面拉出真实镜面光斑！） */
export function createWetQuadRoughnessMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(218, 218, 218)';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 18; i++) {
    const px = (i * 67 + 23) % size;
    const py = (i * 113 + 37) % size;
    const rx = 28 + (i % 4) * 18;
    const ry = 20 + (i % 3) * 14;
    const grad = ctx.createRadialGradient(px, py, 2, px, py, rx);
    grad.addColorStop(0, 'rgba(30, 30, 30, 0.85)');
    grad.addColorStop(0.6, 'rgba(72, 72, 72, 0.45)');
    grad.addColorStop(1, 'rgba(218, 218, 218, 0)');
    ctx.fillStyle = grad;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 4);
  tex.needsUpdate = true;
  return tex;
}

let cachedContactShadowTex: THREE.CanvasTexture | null = null;

/** 轻量化底部软接触阴影贴图（threejs-lighting 规范：单张 128×128 径向渐变片元，零额外阴影 pass，让家具/电瓶车/人物牢牢“踩”在地面！） */
export function createContactShadowTexture(): THREE.CanvasTexture {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(2, 4, 8, 0.72)');
  grad.addColorStop(0.45, 'rgba(2, 4, 8, 0.42)');
  grad.addColorStop(0.78, 'rgba(2, 4, 8, 0.12)');
  grad.addColorStop(1.0, 'rgba(2, 4, 8, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedContactShadowTex = tex;
  return tex;
}

let cachedSootStainTex: THREE.CanvasTexture | null = null;

/** 火源正上方天花板高温熏黑炭化印贴图（一次性烘焙，运行期 0 性能开销，强化真实火灾现场叙事感） */
export function createCeilingSootTexture(): THREE.CanvasTexture {
  if (cachedSootStainTex) return cachedSootStainTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const main = ctx.createRadialGradient(128, 128, 10, 128, 128, 124);
  main.addColorStop(0.0, 'rgba(6, 7, 10, 0.88)');
  main.addColorStop(0.36, 'rgba(14, 15, 19, 0.68)');
  main.addColorStop(0.7, 'rgba(22, 23, 28, 0.28)');
  main.addColorStop(1.0, 'rgba(22, 23, 28, 0.0)');
  ctx.fillStyle = main;
  ctx.fillRect(0, 0, size, size);

  let s = 19381;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 42; i++) {
    const ang = rnd() * Math.PI * 2;
    const dist = 16 + rnd() * 84;
    const x = 128 + Math.cos(ang) * dist;
    const y = 128 + Math.sin(ang) * dist;
    const r = 14 + rnd() * 28;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const a = (1 - dist / 120) * 0.34;
    g.addColorStop(0, `rgba(8, 9, 12, ${a.toFixed(3)})`);
    g.addColorStop(1, 'rgba(8, 9, 12, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedSootStainTex = tex;
  return tex;
}

let cachedWallRoughnessTex: THREE.CanvasTexture | null = null;

/** 走廊粉刷墙与半光墙裙程序化微粗糙度贴图（打破死板均匀塑料墙面，让警灯/出口绿光/火光在墙面拉出细腻光泽变化，0 额外 DrawCall） */
export function createWallGrimeRoughnessMap(): THREE.CanvasTexture {
  if (cachedWallRoughnessTex) return cachedWallRoughnessTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = 'rgb(208, 208, 208)';
  ctx.fillRect(0, 0, size, size);

  let s = 7731;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  // 细微抹灰斑驳 + 下部轻微磨光高光带
  for (let i = 0; i < 64; i++) {
    const x = rnd() * size;
    const y = rnd() * size;
    const r = 16 + rnd() * 44;
    const v = 138 + Math.floor(rnd() * 98);
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, `rgba(${v}, ${v}, ${v}, 0.35)`);
    g.addColorStop(1, `rgba(${v}, ${v}, ${v}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 2);
  tex.needsUpdate = true;
  cachedWallRoughnessTex = tex;
  return tex;
}
