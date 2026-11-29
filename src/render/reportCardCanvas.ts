import { COMPETITION_HASHTAG } from '../config/constants';
import { getScenarioConfig } from '../config/scenarios';
import { FullEscapeReport } from '../sim/types';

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
 * 离屏 Canvas 2D 绘制高清《高校宿舍火场逃生实战体检单》PNG 海报（支持桌面下载与手机长按保存）。
 */
export function renderEscapeReportDataUrl(report: FullEscapeReport): string {
  const W = 900;
  const H = 1220;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { metrics, titleRule, coachingSummary } = report;
  const cfg = getScenarioConfig(metrics.scenarioId);

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1019');
  bg.addColorStop(0.5, '#131a26');
  bg.addColorStop(1, '#090d14');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 顶部应急消防红 + 安全出口绿双色条
  ctx.fillStyle = metrics.survived ? '#22c55e' : '#ef4444';
  ctx.fillRect(0, 0, W, 14);
  ctx.fillStyle = '#f59e0b';
  ctx.fillRect(0, 14, W, 5);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 22px ui-monospace, "PingFang SC", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('SMOKE ESCAPE 3D // 高校宿舍火场浓烟逃生实战评估', 56, 76);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 50px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('火场逃生实战体检单', 56, 140);

  // 演练结果徽章
  roundRect(ctx, 56, 174, 340, 52, 26);
  ctx.fillStyle = metrics.survived ? '#064e3b' : '#4c1119';
  ctx.fill();
  ctx.strokeStyle = metrics.survived ? '#22c55e' : '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    metrics.survived ? `✓ 成功脱险 (${metrics.elapsedSec}s)` : '✕ 演练遇险 · 务必复盘',
    226,
    208
  );

  roundRect(ctx, 414, 174, 430, 52, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fill();
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`${cfg.name}`, 629, 208);

  // 中央生存评定称号框
  roundRect(ctx, 56, 254, W - 112, 245, 24);
  ctx.fillStyle = titleRule.accentBg;
  ctx.fill();
  ctx.strokeStyle = titleRule.badgeColor;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 22px "PingFang SC", sans-serif';
  ctx.fillText('— 本 次 演 练 获 评 称 号 —', W / 2, 306);

  ctx.fillStyle = titleRule.badgeColor;
  ctx.font = '900 66px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(titleRule.title, W / 2, 392);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '24px "PingFang SC", sans-serif';
  ctx.fillText(titleRule.tagline, W / 2, 456);

  // 生存规范总分条
  roundRect(ctx, 56, 526, W - 112, 108, 20);
  ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(34, 197, 94, 0.38)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 23px "PingFang SC", sans-serif';
  ctx.fillText('消防逃生规范总分', 90, 570);
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '22px "PingFang SC", sans-serif';
  ctx.fillText(
    `剩余血氧 ${metrics.finalOxygen}% · 生命值 ${metrics.finalHealth}% · 正确决策 ${metrics.goodDecisions} 项`,
    90,
    608
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = metrics.survivalScore >= 80 ? '#22c55e' : metrics.survivalScore >= 60 ? '#f59e0b' : '#ef4444';
  ctx.font = '900 64px ui-monospace, Menlo, monospace';
  ctx.fillText(`${metrics.survivalScore}`, W - 90, 604);

  // 6 宫格真实消防动作指标
  const cards = [
    { label: '烟雾低姿占比', value: `${metrics.crouchRatioPct}%`, color: metrics.crouchRatioPct >= 50 ? '#22c55e' : '#f59e0b' },
    { label: '手背试门温', value: `${metrics.doorsTestedCount} 次`, color: metrics.doorsTestedCount > 0 ? '#38bdf8' : '#f87171' },
    { label: '叫醒熟睡室友', value: metrics.roommateWoken ? '已叫醒' : '未叫醒', color: metrics.roommateWoken ? '#a855f7' : '#f59e0b' },
    { label: '湿毛巾 / 关门阻烟', value: metrics.usedWetTowel ? (metrics.closedDoorBehind ? '双达标' : '已湿巾') : '未防护', color: metrics.usedWetTowel ? '#22c55e' : '#f59e0b' },
    { label: '扑灭初期火源', value: `${metrics.firesExtinguished} 处`, color: '#f59e0b' },
    {
      label: '致命高危失误',
      value: `${metrics.fatalMistakes} 次`,
      color: metrics.fatalMistakes === 0 ? '#22c55e' : '#ef4444',
    },
  ];

  const cardW = (W - 112 - 32) / 3;
  const cardH = 130;
  cards.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = 56 + col * (cardW + 16);
    const cy = 662 + row * (cardH + 16);

    roundRect(ctx, cx, cy, cardW, cardH, 18);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 21px "PingFang SC", sans-serif';
    ctx.fillText(c.label, cx + 22, cy + 44);

    ctx.fillStyle = c.color;
    ctx.font = '900 40px ui-monospace, "PingFang SC", sans-serif';
    ctx.fillText(c.value, cx + 22, cy + 102);
  });

  // 消防复盘要点栏
  roundRect(ctx, 56, 962, W - 112, 144, 18);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.38)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 22px "PingFang SC", sans-serif';
  ctx.fillText('消防实战复盘诊断（关乎真实生命安全）', 84, 1002);

  ctx.fillStyle = '#f1f5f9';
  ctx.font = '23px "PingFang SC", sans-serif';
  wrapText(ctx, coachingSummary, 84, 1042, W - 168, 34);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 22px "PingFang SC", sans-serif';
  ctx.fillText(`转发给室友一起做一次 3 分钟火场实景演练 · ${COMPETITION_HASHTAG}`, W / 2, 1170);

  return canvas.toDataURL('image/png');
}
