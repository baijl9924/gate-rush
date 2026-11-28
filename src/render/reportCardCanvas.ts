import { COMPETITION_HASHTAG } from '../config/constants';
import { PRECISION_SPECS } from '../config/inferenceLab';
import { getLevelConfig } from '../config/levels';
import { FullReport } from '../sim/types';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  let line = '';
  let curY = y;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      line = ch;
      curY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

/**
 * 离屏 Canvas 2D 生成高清《AI 算力突围压测体检单 · BENCHMARK REPORT》PNG 海报。
 */
export function renderReportCardDataUrl(report: FullReport): string {
  const W = 900;
  const H = 1220;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { metrics, titleRule, diagnosis } = report;
  const level = getLevelConfig(metrics.levelId);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#040914');
  bg.addColorStop(0.5, '#091324');
  bg.addColorStop(1, '#040812');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 微弱电路背景网格线
  ctx.strokeStyle = 'rgba(118, 185, 0, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 45) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 45) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // 顶部 NVIDIA 翠绿 + 赛博青能量条
  ctx.fillStyle = '#76b900';
  ctx.fillRect(0, 0, W, 14);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(0, 14, W, 5);

  // 头部标题
  ctx.fillStyle = '#76b900';
  ctx.font = 'bold 23px ui-monospace, "PingFang SC", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TOKEN RUSH 3D // AI GPU BENCHMARK REPORT', 56, 76);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 54px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('光速 Token · 算力压测单', 56, 142);

  // 状态码与赛道徽章
  const statusBg = metrics.finishedOnTime ? '#0b2b18' : '#3d0e16';
  const statusBorder = metrics.finishedOnTime ? '#76b900' : '#f87171';
  const statusLabel = metrics.finishedOnTime
    ? `✓ ${metrics.statusCodeText}`
    : '✕ HTTP 504 TIMEOUT';

  roundRect(ctx, 56, 174, 370, 52, 26);
  ctx.fillStyle = statusBg;
  ctx.fill();
  ctx.strokeStyle = statusBorder;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 22px ui-monospace, "PingFang SC", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(statusLabel, 241, 208);

  roundRect(ctx, 442, 174, 402, 52, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  const pLabel = PRECISION_SPECS[metrics.inference.precision].label;
  ctx.fillText(
    `${level.name} · ${pLabel} B=${metrics.inference.batchSize} (${metrics.estimatedVramGb}G)`,
    643,
    208
  );

  // 中央超大极客称号荣誉框
  roundRect(ctx, 56, 254, W - 112, 250, 24);
  ctx.fillStyle = titleRule.accentBg;
  ctx.fill();
  ctx.strokeStyle = titleRule.badgeColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 22px ui-monospace, "PingFang SC", monospace';
  ctx.fillText('— BENCHMARK RANK // 压 测 获 评 称 号 —', W / 2, 308);

  ctx.fillStyle = titleRule.badgeColor;
  ctx.font = '900 66px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(titleRule.title, W / 2, 396);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '25px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(titleRule.tagline, W / 2, 464);

  // 综合算力得分大条
  roundRect(ctx, 56, 530, W - 112, 108, 20);
  ctx.fillStyle = 'rgba(34, 211, 238, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34, 211, 238, 0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 23px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('综合算力压测分 (SCORE)', 90, 574);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '22px ui-monospace, "PingFang SC", monospace';
  ctx.fillText(
    `光纤传输 ${metrics.distanceMeters}m / ${metrics.targetDistance}m · 耗时 ${metrics.elapsedSec}s`,
    90,
    612
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#22d3ee';
  ctx.font = '900 62px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(metrics.score.toLocaleString(), W - 90, 606);

  // 6 宫格核心压测指标
  const cards = [
    { label: '峰值输出吞吐', value: `${metrics.topTokPerSec} TOK/S`, color: '#76b900' },
    { label: 'KV Cache 命中', value: `${metrics.crystalsCollected} 次`, color: '#22d3ee' },
    { label: '投机解码超频', value: `${metrics.speculativeBoosts} 次`, color: '#38bdf8' },
    { label: '跳出复读电猫', value: `${metrics.glitchCatsVaulted} 只`, color: '#f59e0b' },
    { label: '最高共振连击', value: `×${metrics.maxCombo}`, color: '#e879f9' },
    {
      label: 'OOM / 异常重启',
      value: `${metrics.crashes} 次`,
      color: metrics.crashes === 0 ? '#76b900' : '#f87171',
    },
  ];

  const cardW = (W - 112 - 32) / 3;
  const cardH = 132;
  cards.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = 56 + col * (cardW + 16);
    const cy = 666 + row * (cardH + 16);

    roundRect(ctx, cx, cy, cardW, cardH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(c.label, cx + 20, cy + 44);

    ctx.fillStyle = c.color;
    ctx.font = '900 36px ui-monospace, SFMono-Regular, Menlo, sans-serif';
    ctx.fillText(c.value, cx + 20, cy + 102);
  });

  // 架构师压测诊断栏
  roundRect(ctx, 56, 968, W - 112, 136, 18);
  ctx.fillStyle = 'rgba(118, 185, 0, 0.09)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(118, 185, 0, 0.42)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#a3e635';
  ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('AI 算力压测诊断', 84, 1008);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '24px "PingFang SC", "Microsoft YaHei", sans-serif';
  wrapText(ctx, diagnosis, 84, 1048, W - 168, 34);

  // 底部赛事水印
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`长按或下载晒出你的峰值算力 · ${COMPETITION_HASHTAG}`, W / 2, 1168);

  return canvas.toDataURL('image/png');
}
