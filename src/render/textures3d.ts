import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function createTexture(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * 细腻沥青路面贴图（带颗粒质感与车道油渍微变化）
 */
export function createAsphaltTexture(isRainy: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = isRainy ? '#222A36' : '#313947';
  ctx.fillRect(0, 0, 512, 512);

  // 确定性微颗粒噪声（不依赖 Math.random，确保视觉一致）
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(rand() * 512);
    const y = Math.floor(rand() * 512);
    const bright = rand() > 0.5;
    ctx.fillStyle = bright
      ? isRainy
        ? 'rgba(148, 163, 184, 0.08)'
        : 'rgba(255, 255, 255, 0.06)'
      : 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  return createTexture(canvas, 6, 3);
}

/**
 * 暖砖红砖纹理（用于大学南门门楼与院墙）
 */
export function createBrickTexture(isRainy: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = isRainy ? '#6C322A' : '#9E3E31';
  ctx.fillRect(0, 0, 256, 256);

  const brickH = 24;
  const brickW = 56;
  for (let row = 0; row < 12; row++) {
    const y = row * brickH;
    const offset = (row % 2) * (brickW / 2);
    for (let col = -1; col < 6; col++) {
      const x = col * brickW + offset;
      const shade = ((row * 7 + col * 13) % 5) - 2;
      const r = Math.min(255, Math.max(0, (isRainy ? 124 : 176) + shade * 6));
      const g = Math.min(255, Math.max(0, (isRainy ? 56 : 74) + shade * 4));
      const b = Math.min(255, Math.max(0, (isRainy ? 48 : 58) + shade * 3));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x + 2, y + 2, brickW - 4, brickH - 4);
    }
  }
  return createTexture(canvas, 2, 2);
}

/**
 * 校园石砖广场纹理
 */
export function createPlazaTexture(theme: 'sunny' | 'rainy' | 'holiday'): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  const base = theme === 'rainy' ? '#9AA8B7' : theme === 'holiday' ? '#E4D2B5' : '#E7DAC2';
  const grout = theme === 'rainy' ? '#7B8A9A' : '#CEBFA4';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  const tile = 64;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const delta = ((r * 3 + c * 5) % 3) * 4 - 4;
      ctx.fillStyle =
        delta > 0
          ? 'rgba(255,255,255,0.08)'
          : delta < 0
            ? 'rgba(15,23,42,0.04)'
            : 'rgba(0,0,0,0)';
      ctx.fillRect(c * tile + 2, r * tile + 2, tile - 4, tile - 4);
      ctx.strokeStyle = grout;
      ctx.lineWidth = 2;
      ctx.strokeRect(c * tile + 1, r * tile + 1, tile - 2, tile - 2);
    }
  }
  return createTexture(canvas, 4, 4);
}

/**
 * 校园建筑玻璃幕墙与窗格贴图
 */
export function createBuildingFacadeTexture(isRainy: boolean): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = isRainy ? '#CBD5E1' : '#EFE5D5';
  ctx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x = 14 + col * 60;
      const y = 16 + row * 58;
      ctx.fillStyle = isRainy ? '#334155' : '#3B5978';
      ctx.fillRect(x, y, 38, 36);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(x + 3, y + 3, 14, 30);
      ctx.fillStyle = '#94A3B8';
      ctx.fillRect(x - 2, y + 36, 42, 4);
    }
  }
  return createTexture(canvas, 2, 1);
}

/**
 * 生成清晰 3D 标牌贴图（南门匾额、保安亭、公交站、地铁 B 口）
 */
export function createSignTexture(
  text: string,
  options: {
    bg: string;
    fg: string;
    border?: string;
    subtext?: string;
    width?: number;
    height?: number;
    fontSize?: number;
  }
): THREE.CanvasTexture {
  const w = options.width ?? 512;
  const h = options.height ?? 160;
  const [canvas, ctx] = makeCanvas(w, h);

  ctx.fillStyle = options.bg;
  ctx.fillRect(0, 0, w, h);

  if (options.border) {
    ctx.strokeStyle = options.border;
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, w - 20, h - 20);
  }

  ctx.fillStyle = options.fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${options.fontSize ?? 64}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.fillText(text, w / 2, options.subtext ? h * 0.42 : h * 0.52);

  if (options.subtext) {
    ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.globalAlpha = 0.88;
    ctx.fillText(options.subtext, w / 2, h * 0.78);
  }

  return createTexture(canvas);
}

/**
 * 3D 悬停标签精灵（用于校巴绿波、猫猫赶走、拥堵警告、飘字反馈）
 */
export function createBadgeSprite(
  text: string,
  bgColor: string,
  textColor = '#FFFFFF',
  borderColor = '#FFFFFF'
): THREE.Sprite {
  const [canvas, ctx] = makeCanvas(320, 84);
  ctx.clearRect(0, 0, 320, 84);

  const r = 34;
  ctx.fillStyle = bgColor;
  ctx.beginPath();
  ctx.moveTo(r + 8, 10);
  ctx.arcTo(312, 10, 312, 74, r);
  ctx.arcTo(312, 74, 8, 74, r);
  ctx.arcTo(8, 74, 8, 10, r);
  ctx.arcTo(8, 10, 312, 10, r);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = textColor;
  ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 44);

  const tex = createTexture(canvas);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(7.2, 1.9, 1);
  sprite.renderOrder = 20;
  return sprite;
}
