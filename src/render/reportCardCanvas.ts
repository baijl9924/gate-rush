import { LEVEL_CONFIGS } from '../config/levels';
import type { TitleRule } from '../config/titles';
import type { ReportMetrics } from '../sim/types';

export interface ReportPosterPayload {
  metrics: ReportMetrics;
  titleRule: TitleRule;
  diagnosis: string;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  let line = '';
  let currentY = y;
  for (const ch of text) {
    const testLine = line + ch;
    if (ctx.measureText(testLine).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, currentY);
      line = ch;
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, currentY);
    currentY += lineHeight;
  }
  return currentY;
}

/**
 * 使用离线 Canvas 2D 生成高清《南门交通体检单》图片（支持电脑下载 + 手机长按保存）。
 */
export function renderReportCardDataUrl(payload: ReportPosterPayload): string {
  const { metrics, titleRule, diagnosis } = payload;
  const level = LEVEL_CONFIGS[metrics.levelId];

  const width = 760;
  const height = 1040;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. 暖米纸质底色 + 细腻体检单方格纹
  ctx.fillStyle = '#FDF7EA';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(180, 145, 98, 0.12)';
  ctx.lineWidth = 1;
  for (let x = 24; x < width; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let y = 24; y < height; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // 2. 外框卡片
  ctx.fillStyle = '#FFFDF9';
  drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 26);
  ctx.fill();
  ctx.strokeStyle = '#E7D5B8';
  ctx.lineWidth = 3;
  ctx.stroke();

  // 3. 顶部南门红砖风格横幅
  ctx.save();
  drawRoundedRect(ctx, 28, 28, width - 56, 136, 26);
  ctx.clip();
  ctx.fillStyle = '#B84A39';
  ctx.fillRect(28, 28, width - 56, 136);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.arc(680, 40, 110, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#FEF3C7';
  ctx.font = 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('早八南门指挥官 · GATERUSH', 62, 68);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 38px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('《南门交通体检单》', 56, 118);

  // 关卡标签
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  drawRoundedRect(ctx, 515, 58, 185, 36, 18);
  ctx.fill();
  ctx.fillStyle = '#FFFDF7';
  ctx.font = 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${level.badge} · ${level.name}`, 607, 76);

  ctx.fillStyle = '#FDE68A';
  ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('执勤时段 07:40 — 08:00', 607, 122);

  // 4. 称号主展示卡片
  ctx.fillStyle = titleRule.bgTint;
  drawRoundedRect(ctx, 56, 192, width - 112, 224, 20);
  ctx.fill();
  ctx.strokeStyle = titleRule.accentColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = titleRule.accentColor;
  ctx.font = 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('综合评定称号', 84, 228);

  ctx.fillStyle = '#1E293B';
  ctx.font = 'bold 48px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(titleRule.title, 82, 286);

  ctx.fillStyle = '#475569';
  ctx.font = '18px "PingFang SC", "Microsoft YaHei", sans-serif';
  drawWrappedText(ctx, titleRule.summary, 84, 344, 430, 28);

  // 右侧倾斜盖章（红色/主题印章风）
  ctx.save();
  ctx.translate(612, 294);
  ctx.rotate(-0.18);
  ctx.strokeStyle = titleRule.accentColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 50, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = titleRule.accentColor;
  ctx.font = 'bold 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleRule.stamp, 0, -4);
  ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('南门交管处核发', 0, 20);
  ctx.restore();

  // 5. 六项核心体检指标（2 列 × 3 行）
  const cards: Array<{ label: string; value: string; unit: string; color: string }> = [
    {
      label: level.commuterOnTimeLabel,
      value: String(metrics.onTimeCommuters),
      unit: '人',
      color: '#059669',
    },
    {
      label: level.commuterLateLabel,
      value: String(metrics.lateCommuters),
      unit: '人',
      color: metrics.lateCommuters > 12 ? '#DC2626' : '#D97706',
    },
    {
      label: '平均等待时间',
      value: metrics.avgWaitSec.toFixed(1),
      unit: '秒',
      color: '#2563EB',
    },
    {
      label: '最长排队长度',
      value: String(metrics.maxQueueLength),
      unit: '辆/人',
      color: metrics.maxQueueLength >= 10 ? '#DC2626' : '#0F766E',
    },
    {
      label: '死锁 / 保安出动',
      value: String(metrics.deadlockCount),
      unit: '次',
      color: metrics.deadlockCount > 0 ? '#DC2626' : '#059669',
    },
    {
      label: '校巴准点率',
      value: `${metrics.busOnTimeRate}%`,
      unit: `${metrics.busesOnTime}/${metrics.busesPassed}班`,
      color: metrics.busOnTimeRate >= 80 ? '#D97706' : '#DC2626',
    },
  ];

  const cardW = 312;
  const cardH = 112;
  const gapX = 24;
  const gapY = 18;
  const startX = 56;
  const startY = 442;

  cards.forEach((item, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = startX + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);

    ctx.fillStyle = '#F8FAFC';
    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(item.label, x + 20, y + 32);

    ctx.fillStyle = item.color;
    ctx.font = 'bold 38px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(item.value, x + 20, y + 78);

    const valW = ctx.measureText(item.value).width;
    ctx.fillStyle = '#94A3B8';
    ctx.font = 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(item.unit, x + 28 + valW, y + 83);
  });

  // 6. 幽默交通诊断意见
  ctx.fillStyle = '#FEF3C7';
  drawRoundedRect(ctx, 56, 834, width - 112, 96, 16);
  ctx.fill();
  ctx.strokeStyle = '#FCD34D';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#92400E';
  ctx.font = 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('📋 执勤诊断意见：', 78, 862);

  ctx.fillStyle = '#451A03';
  ctx.font = '16px "PingFang SC", "Microsoft YaHei", sans-serif';
  drawWrappedText(ctx, diagnosis, 78, 892, width - 156, 24);

  // 7. 彩蛋数据条与大赛角标
  ctx.fillStyle = '#64748B';
  ctx.font = '14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    `校巴绿波 ${metrics.busPriorityUsed} 次  ·  请走校园猫 ${metrics.catsShooed} 只  ·  累计放行社会车辆 ${metrics.vehiclesPassed} 辆`,
    width / 2,
    958
  );

  ctx.fillStyle = '#94A3B8';
  ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(`#2026 Qoder 高校创造力大赛  ·  种子 #${metrics.seed}`, width / 2, 988);

  return canvas.toDataURL('image/png');
}

export function buildShareText(payload: ReportPosterPayload): string {
  const { metrics, titleRule } = payload;
  const level = LEVEL_CONFIGS[metrics.levelId];
  return `我在《早八南门指挥官》「${level.name}」坚持到08:00，喜提【${titleRule.title}】称号！护送 ${metrics.onTimeCommuters} 人准时通过，迟到 ${metrics.lateCommuters} 人，校巴准点率 ${metrics.busOnTimeRate}%，保安出动 ${metrics.deadlockCount} 次。来试试你能撑过南门早八吗？ #2026 Qoder 高校创造力大赛`;
}
