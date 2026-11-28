import * as THREE from 'three';

/**
 * 程序化生成赛博 GPU 芯片世界高清 Canvas 贴图（零外部素材）：
 * - 终点「HTTP 200 OK · OUTPUT PORT」量子输出端口牌匾
 * - 显卡 VRAM 巨塔发光电路矩阵立面
 * - 光梭驾驶舱全息实时算力仪表盘（TOK/S + 温度 + 律动频谱条 + 超频槽）
 */

export function createOutputPortalPlaqueTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 192);
  grad.addColorStop(0, '#042f2e');
  grad.addColorStop(0.5, '#0b1e36');
  grad.addColorStop(1, '#122e12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = '#76b900';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 176);

  ctx.fillStyle = '#a3e635';
  ctx.font = '900 78px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('200 OK', 256, 78);

  ctx.fillStyle = '#67e8f9';
  ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", monospace';
  ctx.fillText('QUANTUM OUTPUT PORT · 终端输出端口', 256, 146);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPortalBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#06131f';
  ctx.fillRect(0, 0, 512, 96);

  for (let x = 0; x < 512; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? '#76b900' : '#22d3ee';
    ctx.fillRect(x, 0, 18, 12);
    ctx.fillRect(x, 84, 18, 12);
  }

  ctx.fillStyle = '#e0f2fe';
  ctx.font = '900 38px ui-monospace, "PingFang SC", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('>>> STREAM COMPLETE <<<', 256, 49);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createVramTowerTexture(accentHex = '#22d3ee'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#070c17';
  ctx.fillRect(0, 0, 256, 512);

  // 垂直电路走线
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 2;
  for (let x = 24; x < 256; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 512);
    ctx.stroke();
  }

  // 发光显存芯片阵列槽
  for (let r = 0; r < 14; r++) {
    for (let c = 0; c < 4; c++) {
      const hash = (r * 17 + c * 31) % 11;
      const x = 18 + c * 58;
      const y = 14 + r * 35;
      if (hash < 3) {
        ctx.fillStyle = accentHex;
        ctx.fillRect(x, y, 42, 16);
      } else if (hash < 6) {
        ctx.fillStyle = 'rgba(118, 185, 0, 0.65)';
        ctx.fillRect(x, y, 42, 10);
      } else {
        ctx.fillStyle = '#142038';
        ctx.fillRect(x, y, 42, 14);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

export interface ShuttleVisorCanvas {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  update: (
    toks: number,
    nitro: number,
    boosting: boolean,
    fever: boolean,
    shield: boolean,
    beatPulse: number
  ) => void;
}

/**
 * 第一视角赛博光梭中央全息仪表盘：
 * 实时展示 TOK/S 吞吐率、超频能量条与随音乐底鼓跳动的频谱柱！
 */
export function createShuttleVisorCanvas(): ShuttleVisorCanvas {
  const canvas = document.createElement('canvas');
  canvas.width = 288;
  canvas.height = 156;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  let lastKey = '';

  const update = (
    toks: number,
    nitro: number,
    boosting: boolean,
    fever: boolean,
    shield: boolean,
    beatPulse: number
  ) => {
    const rToks = Math.round(toks);
    const rNitro = Math.round(nitro / 2) * 2;
    const rBeat = Math.round(beatPulse * 5);
    const key = `${rToks}-${rNitro}-${boosting ? 1 : 0}-${fever ? 1 : 0}-${shield ? 1 : 0}-${rBeat}`;
    if (key === lastKey) return;
    lastKey = key;

    ctx.fillStyle = boosting ? '#042230' : fever ? '#211306' : '#050b16';
    ctx.fillRect(0, 0, 288, 156);

    const frameCol = boosting
      ? '#22d3ee'
      : shield
        ? '#34d399'
        : fever
          ? '#f59e0b'
          : '#76b900';

    ctx.strokeStyle = frameCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 280, 148);

    // 顶部状态标 + 实时音频律动频谱条
    ctx.font = 'bold 16px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = frameCol;
    ctx.fillText(
      boosting ? '⚡ OVERCLOCK' : shield ? '🛡 ROOT SHIELD' : fever ? '🔥 OVERDRIVE' : 'TOKEN SHUTTLE',
      14,
      26
    );

    // 右上 7 根律动均衡器柱
    for (let i = 0; i < 7; i++) {
      const wave = Math.sin(i * 1.15 + rToks * 0.2) * 0.5 + 0.5;
      const bh = 6 + (wave * 10 + beatPulse * 14);
      ctx.fillStyle = i % 2 === 0 ? '#76b900' : '#22d3ee';
      ctx.fillRect(196 + i * 11, 28 - bh * 0.7, 7, bh * 0.7);
    }

    // 超大实时 TOK/S 吞吐数字
    ctx.font = '900 62px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = boosting ? '#67e8f9' : fever ? '#fde047' : '#f8fafc';
    ctx.fillText(String(rToks).padStart(3, '0'), 112, 88);

    ctx.font = 'bold 18px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText('TOK/S', 184, 86);

    // 底部液冷超频能量槽
    ctx.fillStyle = '#111c30';
    ctx.fillRect(16, 114, 256, 20);
    const fillW = Math.max(0, Math.min(256, (nitro / 100) * 256));
    const grad = ctx.createLinearGradient(16, 0, 272, 0);
    grad.addColorStop(0, '#76b900');
    grad.addColorStop(0.55, '#22d3ee');
    grad.addColorStop(1, '#e879f9');
    ctx.fillStyle = grad;
    ctx.fillRect(16, 114, fillW, 20);

    texture.needsUpdate = true;
  };

  update(100, 38, false, false, false, 0.3);
  return { canvas, ctx, texture, update };
}
