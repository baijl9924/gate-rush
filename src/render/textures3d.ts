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
 * 加载 Poly Haven CC0 实拍 1K PBR 漫反射 + 法线贴图，让地砖、墙漆、木门、金属、楼梯混凝土与外墙红砖呈现真实质感！
 */
export function loadRealPbrTextures(): PbrMaterialMaps {
  const loader = new THREE.TextureLoader();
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
    floorDiff: loadTex('floor_diff.jpg', 14, 7, true),
    floorNor: loadTex('floor_nor.jpg', 14, 7, false),
    wallDiff: loadTex('wall_diff.jpg', 6, 1.5, true),
    wallNor: loadTex('wall_nor.jpg', 6, 1.5, false),
    woodDiff: loadTex('wood_diff.jpg', 1, 1.5, true),
    woodNor: loadTex('wood_nor.jpg', 1, 1.5, false),
    metalDiff: loadTex('metal_diff.jpg', 1.2, 1.8, true),
    metalNor: loadTex('metal_nor.jpg', 1.2, 1.8, false),
    concreteDiff: loadTex('concrete_diff.jpg', 4, 2, true),
    concreteNor: loadTex('concrete_nor.jpg', 4, 2, false),
    brickDiff: loadTex('brick_diff.jpg', 7, 4, true),
    brickNor: loadTex('brick_nor.jpg', 7, 4, false),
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
