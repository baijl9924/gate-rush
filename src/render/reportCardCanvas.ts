import { resolveEndingItem } from '../config/cinematics';
import { COMPETITION_HASHTAG } from '../config/constants';
import { getScenarioConfig } from '../config/scenarios';
import { FullEscapeReport } from '../sim/types';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  let line = '';
  let curY = y;
  let lines = 0;
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      ctx.fillText(line, x, curY);
      lines += 1;
      if (lines >= maxLines) return curY + lineHeight;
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

function drawRubberStamp(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  survived: boolean,
  score: number,
  endingCode: string
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.18);

  const ink = survived ? '#B91C1C' : '#991B1B';
  ctx.strokeStyle = ink;
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.88;

  // 外双环印章框
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, 68, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 58, 0, Math.PI * 2);
  ctx.stroke();

  // 中间横栏
  ctx.beginPath();
  ctx.moveTo(-62, -18);
  ctx.lineTo(62, -18);
  ctx.moveTo(-62, 22);
  ctx.lineTo(62, 22);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('4F 消防演练勘验', 0, -28);

  ctx.font = '900 28px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(survived ? '平安脱险' : '高危复训', 0, 11);

  ctx.font = 'bold 14px ui-monospace, Menlo, monospace';
  ctx.fillText(`${endingCode} · ${score}PT`, 0, 44);

  ctx.restore();
}

/**
 * 纸质消防演练勘验复盘档案 PNG（去 AI 暗黑霓虹套话，改用真实轨迹蓝图 + 血氧曲线 + 朱红验收印章！）
 */
export function renderEscapeReportDataUrl(report: FullEscapeReport): string {
  const W = 900;
  const H = 1260;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const { metrics, decisions, telemetry, coachingSummary, missedPoints } = report;
  const cfg = getScenarioConfig(metrics.scenarioId);
  const ending = resolveEndingItem(metrics);

  // 1. 米白档案纸底纹 + 建筑蓝图细网格
  ctx.fillStyle = '#F5F0E6';
  ctx.fillRect(0, 0, W, H);

  ctx.strokeStyle = 'rgba(28, 25, 23, 0.045)';
  ctx.lineWidth = 1;
  for (let gx = 48; gx < W; gx += 36) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 48; gy < H; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // 顶部消防朱红 + 炭黑双道勘验装订线
  ctx.fillStyle = '#B91C1C';
  ctx.fillRect(0, 0, W, 10);
  ctx.fillStyle = '#1C1917';
  ctx.fillRect(0, 10, W, 3);

  // 2. 档案抬头 + 本局达成结局官章条 + 右上朱红橡胶印章
  ctx.textAlign = 'left';
  ctx.fillStyle = '#78716C';
  ctx.font = 'bold 18px ui-monospace, Menlo, monospace';
  const serial = `FILE NO. 402-${String(metrics.seed % 10000).padStart(4, '0')}  //  ${cfg.clockText}`;
  ctx.fillText(serial, 52, 54);

  // 右侧结局代号印签胶囊（让转发到室友群的 PNG 清晰展示解锁了哪条结局！）
  const badgeText = `${ending.code} · ${ending.tag}`;
  ctx.font = '900 17px "PingFang SC", "Microsoft YaHei", sans-serif';
  const badgeW = ctx.measureText(badgeText).width + 26;
  ctx.fillStyle = ending.category === 'win' ? '#15803D' : '#B91C1C';
  ctx.fillRect(398, 33, badgeW, 28);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(badgeText, 411, 53);

  ctx.fillStyle = '#18181B';
  ctx.font = '900 44px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('4F 宿舍火场演练勘验档案', 52, 114);

  ctx.fillStyle = '#57534E';
  ctx.font = 'bold 20px "PingFang SC", sans-serif';
  const subHeader = `4号宿舍楼 4F 实景  ·  耗时 ${metrics.elapsedSec} 秒  ·  ${metrics.survived ? '脱险达标' : metrics.failReason ?? '演练遇险'}`;
  ctx.fillText(subHeader, 52, 154, W - 258);

  drawRubberStamp(ctx, W - 124, 104, metrics.survived, metrics.survivalScore, ending.code);

  // 顶部分割线
  ctx.strokeStyle = '#1C1917';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(52, 184);
  ctx.lineTo(W - 52, 184);
  ctx.stroke();

  // 3. 核心视觉一：你的 4F 真实行走与低姿/涉烟轨迹勘验平面图！
  ctx.fillStyle = '#18181B';
  ctx.font = '900 22px "PingFang SC", sans-serif';
  ctx.fillText('01 / 你的真实 4F 逃生轨迹与动作坐标', 52, 222);

  const mapBoxX = 52;
  const mapBoxY = 238;
  const mapBoxW = W - 104;
  const mapBoxH = 302;

  ctx.fillStyle = '#EAE3D5';
  ctx.fillRect(mapBoxX, mapBoxY, mapBoxW, mapBoxH);
  ctx.strokeStyle = '#44403C';
  ctx.lineWidth = 1.8;
  ctx.strokeRect(mapBoxX, mapBoxY, mapBoxW, mapBoxH);

  // 坐标映射：X ∈ [-33.4, 33.4]（完整容纳 52m 主走廊与东/西双侧 4F→1F 下行防烟楼梯间！）, Z ∈ [-4.2, 10.6]
  const toMapX = (wx: number) => mapBoxX + 20 + ((Math.max(-32.8, Math.min(32.8, wx)) + 33.4) / 66.8) * (mapBoxW - 40);
  const toMapY = (wz: number) => mapBoxY + 22 + ((wz + 4.2) / 14.8) * (mapBoxH - 54);

  // 绘制 52m 建筑主走廊、402 宿舍与东/西双侧下行防烟楼梯间（带台阶刻度线！）
  ctx.fillStyle = '#FBF8F2';
  ctx.fillRect(toMapX(-26.0), toMapY(-2.4), toMapX(26.0) - toMapX(-26.0), toMapY(2.2) - toMapY(-2.4));
  ctx.fillRect(toMapX(-5.2), toMapY(2.2), toMapX(5.2) - toMapX(-5.2), toMapY(9.8) - toMapY(2.2));

  // 东/西双侧 4F→1F 防烟楼梯间
  ctx.fillStyle = '#E6EFE8';
  ctx.fillRect(toMapX(-32.4), toMapY(-2.4), toMapX(-26.0) - toMapX(-32.4), toMapY(2.2) - toMapY(-2.4));
  ctx.fillRect(toMapX(26.0), toMapY(-2.4), toMapX(32.4) - toMapX(26.0), toMapY(2.2) - toMapY(-2.4));

  ctx.strokeStyle = '#6B7280';
  ctx.lineWidth = 1.1;
  for (let s = 1; s <= 6; s++) {
    const sxE = toMapX(26.4 + s * 0.9);
    ctx.beginPath();
    ctx.moveTo(sxE, toMapY(-2.2));
    ctx.lineTo(sxE, toMapY(2.0));
    ctx.stroke();

    const sxW = toMapX(-26.4 - s * 0.9);
    ctx.beginPath();
    ctx.moveTo(sxW, toMapY(-2.2));
    ctx.lineTo(sxW, toMapY(2.0));
    ctx.stroke();
  }

  ctx.strokeStyle = '#292524';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(toMapX(-32.4), toMapY(-2.4), toMapX(32.4) - toMapX(-32.4), toMapY(2.2) - toMapY(-2.4));
  ctx.strokeRect(toMapX(-5.2), toMapY(2.2), toMapX(5.2) - toMapX(-5.2), toMapY(9.8) - toMapY(2.2));
  // 东/西 4F 安全门分界虚线
  ctx.strokeStyle = '#15803D';
  ctx.lineWidth = 2;
  for (const dx of [-26.0, 26.0]) {
    ctx.beginPath();
    ctx.moveTo(toMapX(dx), toMapY(-2.4));
    ctx.lineTo(toMapX(dx), toMapY(2.2));
    ctx.stroke();
  }

  // 电梯禁区
  ctx.fillStyle = 'rgba(185, 28, 28, 0.16)';
  ctx.fillRect(toMapX(-1.5), toMapY(-3.9), toMapX(1.5) - toMapX(-1.5), toMapY(-2.4) - toMapY(-3.9));
  ctx.strokeStyle = '#B91C1C';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(toMapX(-1.5), toMapY(-3.9), toMapX(1.5) - toMapX(-1.5), toMapY(-2.4) - toMapY(-3.9));

  ctx.fillStyle = '#B91C1C';
  ctx.font = 'bold 15px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('电梯(禁)', toMapX(0), toMapY(-2.9));

  // 404 起火高温寝室门标注
  ctx.fillStyle = 'rgba(234, 88, 12, 0.22)';
  ctx.fillRect(toMapX(-7.6), toMapY(-3.85), toMapX(-3.4) - toMapX(-7.6), toMapY(-2.4) - toMapY(-3.85));
  ctx.strokeStyle = '#EA580C';
  ctx.lineWidth = 1.3;
  ctx.strokeRect(toMapX(-7.6), toMapY(-3.85), toMapX(-3.4) - toMapX(-7.6), toMapY(-2.4) - toMapY(-3.85));
  ctx.fillStyle = '#C2410C';
  ctx.font = 'bold 14px "PingFang SC", sans-serif';
  ctx.fillText('404(起火)', toMapX(-5.5), toMapY(-2.9));

  // 标注房间与楼梯间
  ctx.fillStyle = '#57534E';
  ctx.font = 'bold 17px "PingFang SC", sans-serif';
  ctx.fillText('402 宿舍', toMapX(0), toMapY(8.4));
  ctx.fillText('403 室', toMapX(7.5), toMapY(3.4));
  ctx.fillStyle = '#166534';
  ctx.font = 'bold 15px "PingFang SC", sans-serif';
  ctx.fillText('西楼梯', toMapX(-18.4), toMapY(-0.5));
  ctx.fillText('4F→1F', toMapX(-18.4), toMapY(0.95));
  ctx.fillText('东楼梯', toMapX(18.4), toMapY(-0.5));
  ctx.fillText('4F→1F', toMapX(18.4), toMapY(0.95));

  // 绘制玩家真实轨迹折线（低姿绿线 / 室内蓝线 / 站立吸烟红线！）
  if (telemetry.length >= 2) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < telemetry.length; i++) {
      const a = telemetry[i - 1];
      const b = telemetry[i];
      ctx.beginPath();
      ctx.moveTo(toMapX(a.x), toMapY(a.z));
      ctx.lineTo(toMapX(b.x), toMapY(b.z));
      if (b.inSmoke && !b.crouching) {
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 5;
      } else if (b.crouching) {
        ctx.strokeStyle = '#15803D';
        ctx.lineWidth = 4.5;
      } else {
        ctx.strokeStyle = '#0369A1';
        ctx.lineWidth = 3.5;
      }
      ctx.stroke();
    }
    // 起点与终点圆标
    const first = telemetry[0];
    const last = telemetry[telemetry.length - 1];
    ctx.fillStyle = '#18181B';
    ctx.beginPath();
    ctx.arc(toMapX(first.x), toMapY(first.z), 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText('起', toMapX(first.x), toMapY(first.z) + 3.5);

    ctx.fillStyle = metrics.survived ? '#15803D' : '#DC2626';
    ctx.beginPath();
    ctx.arc(toMapX(last.x), toMapY(last.z), 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(metrics.survived ? '安' : '险', toMapX(last.x), toMapY(last.z) + 3.5);
  }

  // 在轨迹图上标出每个关键决策的编号坐标针 ① ② ③…
  decisions.slice(0, 9).forEach((d, idx) => {
    if (d.x === undefined || d.z === undefined) return;
    const px = toMapX(d.x);
    const py = toMapY(d.z);
    ctx.fillStyle = d.good ? '#15803D' : '#B91C1C';
    ctx.beginPath();
    ctx.arc(px, py, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#F5F0E6';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 12px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${idx + 1}`, px, py + 4.5);
  });

  // 平面图底栏图例
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px "PingFang SC", sans-serif';
  const legY = mapBoxY + mapBoxH - 11;
  ctx.fillStyle = '#15803D';
  ctx.fillText('━ 弯腰低姿(0.78m)', mapBoxX + 14, legY);
  ctx.fillStyle = '#0369A1';
  ctx.fillText('━ 净气直立', mapBoxX + 188, legY);
  ctx.fillStyle = '#DC2626';
  ctx.fillText('━ 站立吸烟(高危)', mapBoxX + 302, legY);
  ctx.fillStyle = '#44403C';
  ctx.fillText('①② 对应右侧动作编号', mapBoxX + 478, legY);

  // 4. 核心视觉二：血氧 O₂ 与 烟层压顶高度时间曲线图
  ctx.textAlign = 'left';
  ctx.fillStyle = '#18181B';
  ctx.font = '900 22px "PingFang SC", sans-serif';
  ctx.fillText('02 / 血氧浓度 O₂ 与烟层下压实测曲线', 52, 582);

  const chartX = 52;
  const chartY = 598;
  const chartW = W - 104;
  const chartH = 166;

  ctx.fillStyle = '#FBF8F2';
  ctx.fillRect(chartX, chartY, chartW, chartH);
  ctx.strokeStyle = '#44403C';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(chartX, chartY, chartW, chartH);

  // 水平参考线（100% / 50% / 0%）
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.12)';
  ctx.lineWidth = 1;
  for (const pct of [0.25, 0.5, 0.75]) {
    const ry = chartY + chartH * pct;
    ctx.beginPath();
    ctx.moveTo(chartX, ry);
    ctx.lineTo(chartX + chartW, ry);
    ctx.stroke();
  }

  const maxT = Math.max(1, telemetry[telemetry.length - 1]?.t ?? metrics.elapsedSec);
  const toCX = (t: number) => chartX + 44 + (t / maxT) * (chartW - 64);
  const toO2Y = (o2: number) => chartY + chartH - 22 - (Math.max(0, Math.min(100, o2)) / 100) * (chartH - 42);
  const toSmokeY = (sy: number) =>
    chartY + chartH - 22 - (Math.max(0, Math.min(1, (sy - 0.7) / 2.0))) * (chartH - 42);

  if (telemetry.length >= 2) {
    // 血氧 O2 蓝色填充面积 + 实线
    ctx.beginPath();
    ctx.moveTo(toCX(telemetry[0].t), chartY + chartH - 22);
    for (const pt of telemetry) {
      ctx.lineTo(toCX(pt.t), toO2Y(pt.o2));
    }
    ctx.lineTo(toCX(telemetry[telemetry.length - 1].t), chartY + chartH - 22);
    ctx.closePath();
    ctx.fillStyle = 'rgba(3, 105, 161, 0.12)';
    ctx.fill();

    ctx.beginPath();
    telemetry.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(toCX(pt.t), toO2Y(pt.o2));
      else ctx.lineTo(toCX(pt.t), toO2Y(pt.o2));
    });
    ctx.strokeStyle = '#0369A1';
    ctx.lineWidth = 3;
    ctx.stroke();

    // 烟层下沿高度虚线
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    telemetry.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(toCX(pt.t), toSmokeY(pt.smokeY));
      else ctx.lineTo(toCX(pt.t), toSmokeY(pt.smokeY));
    });
    ctx.strokeStyle = '#57534E';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = '#57534E';
  ctx.font = 'bold 15px ui-monospace, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('100%', chartX + 8, chartY + 24);
  ctx.fillText('50%', chartX + 12, chartY + chartH * 0.5 + 5);
  ctx.fillText('0s', chartX + 44, chartY + chartH - 6);
  ctx.textAlign = 'right';
  ctx.fillText(`${metrics.elapsedSec}s`, chartX + chartW - 18, chartY + chartH - 6);
  ctx.fillStyle = '#0369A1';
  ctx.fillText('— 血氧 O₂ (%)', chartX + chartW - 210, chartY + 24);
  ctx.fillStyle = '#57534E';
  ctx.fillText('--- 烟层高度 (m)', chartX + chartW - 18, chartY + 24);

  // 5. 紧凑制表数据栏（印刷级细线表，把 119 报警放在首位）
  const tblY = 790;
  const cols = [
    {
      k: '119 报警',
      v: metrics.called119 ? (metrics.call119Quality === 'precise' ? '已报清✓' : '位置不清') : '未报警',
      warn: !metrics.called119 || metrics.call119Quality !== 'precise',
    },
    { k: '低姿占比', v: `${metrics.crouchRatioPct}%`, warn: metrics.crouchRatioPct < 50 && metrics.activeWinGoal !== 'shelter_rescue' },
    { k: '余氧 / 余血', v: `${metrics.finalOxygen}% / ${metrics.finalHealth}%`, warn: metrics.finalOxygen < 40 || metrics.finalHealth < 60 },
    { k: '试门 / 关门', v: `${metrics.doorsTestedCount}次 · ${metrics.closedDoorBehind ? '关门✓' : '未关'}`, warn: metrics.doorsTestedCount === 0 },
    { k: '室友 / 403', v: `${metrics.roommateWoken ? '室友✓' : '室友—'} · ${metrics.neighborWarned ? '403✓' : '403—'}`, warn: false },
    {
      k: metrics.checkpointRetries > 0 ? '失误 / 回溯' : '高危失误',
      v: metrics.checkpointRetries > 0 ? `${metrics.fatalMistakes}次 · 回溯${metrics.checkpointRetries}` : `${metrics.fatalMistakes} 次`,
      warn: metrics.fatalMistakes > 0,
    },
  ];

  ctx.strokeStyle = '#1C1917';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(52, tblY);
  ctx.lineTo(W - 52, tblY);
  ctx.moveTo(52, tblY + 132);
  ctx.lineTo(W - 52, tblY + 132);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(28, 25, 23, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(52, tblY + 66);
  ctx.lineTo(W - 52, tblY + 66);
  ctx.stroke();

  const cellW = (W - 104) / 3;
  cols.forEach((c, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const cx = 52 + col * cellW;
    const cy = tblY + row * 66;
    if (col > 0) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + 10);
      ctx.lineTo(cx, cy + 56);
      ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = '#57534E';
    ctx.font = 'bold 16px "PingFang SC", sans-serif';
    ctx.fillText(c.k, cx + 14, cy + 23);
    ctx.fillStyle = c.warn ? '#B91C1C' : '#18181B';
    ctx.font = '900 24px ui-monospace, "PingFang SC", sans-serif';
    ctx.fillText(c.v, cx + 14, cy + 54);
  });

  // 6. 现场教官口头复盘区（左侧朱红竖杠，克制直白，不说 AI 套话！）
  const noteY = 954;
  ctx.fillStyle = '#B91C1C';
  ctx.fillRect(52, noteY, 5, 206);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#B91C1C';
  ctx.font = '900 20px "PingFang SC", sans-serif';
  ctx.fillText('03 / 现场教官口头复盘', 72, noteY + 22);

  ctx.fillStyle = '#1C1917';
  ctx.font = '600 24px "PingFang SC", sans-serif';
  const afterSummaryY = wrapText(ctx, coachingSummary, 72, noteY + 60, W - 130, 36, 3);

  if (missedPoints.length > 0) {
    ctx.fillStyle = '#57534E';
    ctx.font = 'bold 19px "PingFang SC", sans-serif';
    wrapText(ctx, `下次可补细节：${missedPoints.join('；')}`, 72, afterSummaryY + 12, W - 130, 28, 2);
  }

  // 页脚
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.2)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(52, H - 62);
  ctx.lineTo(W - 52, H - 62);
  ctx.stroke();

  ctx.fillStyle = '#57534E';
  ctx.font = 'bold 16px ui-monospace, "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SMOKE ESCAPE 3D · 4F 宿舍火场演练系统', 52, H - 30);
  ctx.textAlign = 'right';
  ctx.fillText(COMPETITION_HASHTAG, W - 52, H - 30);

  return canvas.toDataURL('image/png');
}
