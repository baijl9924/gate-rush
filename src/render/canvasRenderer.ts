import {
  CAT_HIT_RADIUS,
  CONFLICT_BOX,
  DEADLOCK_THRESHOLD_SEC,
  LANE_DEFS,
  ROAD_GEOMETRY,
  SECURITY_UNCLE_ANIM_SEC,
  WORLD_SIZE,
} from '../config/constants';
import { LEVEL_CONFIGS } from '../config/levels';
import type { LaneId, SimEntity, SimState } from '../sim/types';

export type CanvasHitTarget =
  | { type: 'cat' }
  | { type: 'bus'; entityId: string }
  | { type: 'traffic_pole' }
  | null;

const CAR_PALETTE = ['#F8FAFC', '#60A5FA', '#F87171', '#A78BFA', '#94A3B8'];
const BACKPACK_PALETTE = ['#F97316', '#3B82F6', '#EC4899', '#10B981', '#8B5CF6'];
const UMBRELLA_PALETTE = ['#38BDF8', '#FB7185', '#FBBF24', '#34D399', '#A78BFA'];
const DELIVERY_BOX_PALETTE = ['#FACC15', '#0EA5E9', '#FACC15', '#0EA5E9', '#F97316'];

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function getEntityWorldCenter(entity: SimEntity): { x: number; y: number } {
  const fixed = LANE_DEFS[entity.lane].fixedCoord;
  if (entity.axis === 'EW') {
    return { x: entity.pos, y: fixed };
  }
  return { x: fixed + entity.lateralOffset, y: entity.pos };
}

/**
 * 纯读取点击命中检测：优先判校园猫 -> 校巴 -> 路口信号灯杆。
 */
export function hitTestWorld(
  state: Readonly<SimState>,
  worldX: number,
  worldY: number
): CanvasHitTarget {
  if (state.cat && state.cat.phase !== 'fleeing') {
    const dx = worldX - state.cat.x;
    const dy = worldY - state.cat.y;
    if (Math.hypot(dx, dy) <= CAT_HIT_RADIUS) {
      return { type: 'cat' };
    }
  }

  for (const e of state.entities) {
    if (e.kind !== 'bus' || e.priorityGranted || e.hasPassedStopLine) continue;
    const { x, y } = getEntityWorldCenter(e);
    if (Math.abs(worldX - x) <= e.length * 0.72 && Math.abs(worldY - y) <= e.width * 1.45) {
      return { type: 'bus', entityId: e.id };
    }
  }

  const pole = ROAD_GEOMETRY.trafficPoleHitCenter;
  if (Math.hypot(worldX - pole.x, worldY - pole.y) <= pole.radius) {
    return { type: 'traffic_pole' };
  }

  return null;
}

/**
 * 纯读取 Canvas 2D 渲染器：严禁修改 SimState。
 */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>,
  visualTimeSec: number
): void {
  const level = LEVEL_CONFIGS[state.levelId];
  const isRainy = level.theme === 'rainy';
  const isHoliday = level.theme === 'holiday';

  ctx.save();

  // 1. 背景人行道与草坪
  const groundColor = isRainy ? '#D5DFE8' : isHoliday ? '#F7E7CF' : '#F4EAD7';
  const grassColor = isRainy ? '#638C76' : isHoliday ? '#8EB56B' : '#7EB573';
  const grassDark = isRainy ? '#4F7460' : isHoliday ? '#739852' : '#659B5A';

  ctx.fillStyle = groundColor;
  ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

  // 校园内侧与四隅草坪
  ctx.fillStyle = grassColor;
  ctx.fillRect(0, 0, 268, 252);
  ctx.fillRect(532, 0, 268, 252);
  ctx.fillRect(0, 548, 268, 252);
  ctx.fillRect(532, 548, 268, 252);

  // 校内迎宾石砖广场
  ctx.fillStyle = isRainy ? '#C4CFD9' : '#EFE2C8';
  ctx.fillRect(268, 0, 264, 280);
  ctx.fillRect(268, 520, 264, 280);

  // 校内步道地砖微纹理
  ctx.strokeStyle = isRainy ? 'rgba(100,116,139,0.16)' : 'rgba(180,145,98,0.18)';
  ctx.lineWidth = 1;
  for (let y = 20; y < 270; y += 30) {
    ctx.beginPath();
    ctx.moveTo(272, y);
    ctx.lineTo(528, y);
    ctx.stroke();
  }
  for (let y = 550; y < 790; y += 30) {
    ctx.beginPath();
    ctx.moveTo(272, y);
    ctx.lineTo(528, y);
    ctx.stroke();
  }

  // 2. 东西向校外主路沥青 + 南北通道基底
  const asphalt = isRainy ? '#2D3748' : '#3A4354';
  const asphaltLight = isRainy ? '#374458' : '#455064';

  // 南北人车通道浅灰路面
  ctx.fillStyle = isRainy ? '#64748B' : '#8590A2';
  ctx.fillRect(292, 168, 224, 632);

  // 东西向主路
  ctx.fillStyle = asphalt;
  ctx.fillRect(0, ROAD_GEOMETRY.ewRoadTop, WORLD_SIZE, 240);

  // 道路缘石边线
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, ROAD_GEOMETRY.ewRoadTop - 5, 292, 5);
  ctx.fillRect(516, ROAD_GEOMETRY.ewRoadTop - 5, 284, 5);
  ctx.fillRect(0, ROAD_GEOMETRY.ewRoadBottom, 292, 5);
  ctx.fillRect(516, ROAD_GEOMETRY.ewRoadBottom, 284, 5);

  // 东西外侧外卖非机动车道微妙区分
  ctx.fillStyle = asphaltLight;
  ctx.fillRect(0, 284, WORLD_SIZE, 48);
  ctx.fillRect(0, 468, WORLD_SIZE, 48);

  // 3. 拥堵红闪预警热区（一眼看清哪里堵了！）
  drawCongestionHighlights(ctx, state, level.reversePedestrianFlow, visualTimeSec);

  // 4. 路口标线（双黄线、虚线、斑马线、黄色禁停网格、潮汐车道）
  drawRoadMarkings(ctx, state, level.reversePedestrianFlow, visualTimeSec);

  // 5. 停止线 LED 指示条（红/黄/绿一目了然）
  drawStopLineLights(ctx, state, level.reversePedestrianFlow);

  // 6. 校园地标：北侧南门牌坊、保安亭、南侧公交站与地铁 B 口、行道树
  drawLandmarks(ctx, state, grassDark, isRainy, isHoliday, visualTimeSec);

  // 7. 路口信号灯灯柱（带发光灯珠与黄灯倒计时）
  drawTrafficLightPoles(ctx, state);

  // 8. 渲染所有车辆、电动车与学生
  drawEntities(ctx, state, visualTimeSec);

  // 9. 校园橘猫
  if (state.cat) {
    drawCampusCat(ctx, state.cat, visualTimeSec);
  }

  // 10. 保安大叔出动动画
  if (state.securityUncleTimer > 0) {
    drawSecurityUncle(ctx, state.securityUncleTimer, visualTimeSec);
  }

  // 11. 死锁危机倒计时环
  if (state.deadlockTimer > 0.6) {
    drawDeadlockWarning(ctx, state.deadlockTimer);
  }

  // 12. 晨曦阳光 / 下雨天雨滴滤镜
  if (isRainy) {
    drawRainOverlay(ctx, visualTimeSec);
  } else {
    drawMorningSunOverlay(ctx, isHoliday);
  }

  // 13. 飘字反馈
  drawToasts(ctx, state);

  ctx.restore();
}

function drawCongestionHighlights(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>,
  reversePed: boolean,
  t: number
): void {
  const pulse = 0.22 + 0.22 * (0.5 + 0.5 * Math.sin(t * 7.5));
  const lanes: LaneId[] = [
    'EW_WB_DELIVERY',
    'EW_WB_CAR',
    'EW_EB_CAR',
    'EW_EB_DELIVERY',
    'NS_PED',
    'NS_EBIKE',
    'NS_TIDAL',
  ];

  for (const laneId of lanes) {
    const count = state.laneQueueCounts[laneId];
    const def = LANE_DEFS[laneId];
    if (count < def.congestionWarnCount) continue;

    ctx.save();
    ctx.fillStyle = `rgba(239, 68, 68, ${pulse.toFixed(3)})`;
    let badgeX = 0;
    let badgeY = 0;

    if (def.axis === 'EW') {
      if (def.defaultDir === 1) {
        ctx.fillRect(0, def.fixedCoord - def.width / 2, 266, def.width);
        badgeX = 115;
        badgeY = def.fixedCoord;
      } else {
        ctx.fillRect(534, def.fixedCoord - def.width / 2, 266, def.width);
        badgeX = 685;
        badgeY = def.fixedCoord;
      }
    } else {
      if (reversePed) {
        ctx.fillRect(def.fixedCoord - def.width / 2, 165, def.width, 97);
        badgeX = def.fixedCoord;
        badgeY = 212;
      } else {
        ctx.fillRect(def.fixedCoord - def.width / 2, 538, def.width, 262);
        badgeX = def.fixedCoord;
        badgeY = 635;
      }
    }

    // 清晰红色的排队数字标签
    ctx.fillStyle = '#DC2626';
    roundRectPath(ctx, badgeX - 30, badgeY - 12, 60, 24, 12);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`堵 ${count}`, badgeX, badgeY + 0.5);
    ctx.restore();
  }
}

function drawRoadMarkings(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>,
  reversePed: boolean,
  t: number
): void {
  // 东西向中央双黄线（路口外侧）
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 2.5;
  for (const dy of [-3, 3]) {
    ctx.beginPath();
    ctx.moveTo(0, ROAD_GEOMETRY.ewCenterY + dy);
    ctx.lineTo(264, ROAD_GEOMETRY.ewCenterY + dy);
    ctx.moveTo(536, ROAD_GEOMETRY.ewCenterY + dy);
    ctx.lineTo(WORLD_SIZE, ROAD_GEOMETRY.ewCenterY + dy);
    ctx.stroke();
  }

  // 东西向同向分道虚线
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([16, 14]);
  for (const y of [334, 466]) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(260, y);
    ctx.moveTo(540, y);
    ctx.lineTo(WORLD_SIZE, y);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // 路口黄色网格禁停线（标识冲突区范围）
  ctx.save();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(
    CONFLICT_BOX.minX + 6,
    CONFLICT_BOX.minY + 6,
    CONFLICT_BOX.maxX - CONFLICT_BOX.minX - 12,
    CONFLICT_BOX.maxY - CONFLICT_BOX.minY - 12
  );
  // 对角斜纹
  ctx.beginPath();
  ctx.moveTo(CONFLICT_BOX.minX + 6, CONFLICT_BOX.minY + 6);
  ctx.lineTo(CONFLICT_BOX.maxX - 6, CONFLICT_BOX.maxY - 6);
  ctx.moveTo(CONFLICT_BOX.maxX - 6, CONFLICT_BOX.minY + 6);
  ctx.lineTo(CONFLICT_BOX.minX + 6, CONFLICT_BOX.maxY - 6);
  ctx.stroke();
  ctx.restore();

  // 南北斑马线（x = 305..385, 横跨东西主路 y = 286..514）
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  for (let y = 290; y <= 502; y += 22) {
    ctx.fillRect(306, y, 76, 11);
  }

  // 电动车普通通道标线（x = 404..456）
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.fillRect(404, 175, 52, 625);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(404, 175);
  ctx.lineTo(404, 800);
  ctx.moveTo(458, 175);
  ctx.lineTo(458, 800);
  ctx.stroke();

  // 潮汐电动车通道（x = 462..514）
  const tidalActive = state.tidal.activeRemaining > 0;
  ctx.save();
  if (tidalActive) {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.28)';
    ctx.fillRect(462, 175, 52, 625);
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(462, 175, 52, 625);

    // 流动绿色方向箭头
    const dir = reversePed ? 1 : -1;
    const offset = ((t * 75) % 44) * dir;
    ctx.strokeStyle = 'rgba(167, 243, 208, 0.92)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    for (let y = 210; y < 780; y += 44) {
      const cy = y + offset;
      if (cy < 190 || cy > 785) continue;
      ctx.beginPath();
      ctx.moveTo(476, cy - 6 * dir);
      ctx.lineTo(488, cy + 5 * dir);
      ctx.lineTo(500, cy - 6 * dir);
      ctx.stroke();
    }

    // 潮汐剩余秒数浮标
    ctx.fillStyle = '#059669';
    roundRectPath(ctx, 456, 548, 64, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`潮汐 ${Math.ceil(state.tidal.activeRemaining)}s`, 488, 559);
  } else {
    // 封闭斜纹 + 交通锥桶
    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.fillRect(462, 175, 52, 625);
    ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
    ctx.lineWidth = 2;
    for (let y = 545; y < 780; y += 22) {
      ctx.beginPath();
      ctx.moveTo(466, y);
      ctx.lineTo(510, y + 14);
      ctx.stroke();
    }
    // 3 个橘白交通锥桶
    for (const cy of [548, 260]) {
      for (const cx of [474, 488, 502]) {
        ctx.fillStyle = '#F97316';
        ctx.beginPath();
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();

  // 车道地面行进指引小箭头
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  drawGroundArrow(ctx, 185, 442, 0);
  drawGroundArrow(ctx, 185, 490, 0);
  drawGroundArrow(ctx, 615, 358, Math.PI);
  drawGroundArrow(ctx, 615, 310, Math.PI);
  drawGroundArrow(ctx, 345, reversePed ? 215 : 595, reversePed ? Math.PI / 2 : -Math.PI / 2);
  drawGroundArrow(ctx, 430, reversePed ? 215 : 595, reversePed ? Math.PI / 2 : -Math.PI / 2);
  ctx.restore();
}

function drawGroundArrow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-4, -7);
  ctx.lineTo(-4, -3);
  ctx.lineTo(-14, -3);
  ctx.lineTo(-14, 3);
  ctx.lineTo(-4, 3);
  ctx.lineTo(-4, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawStopLineLights(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>,
  reversePed: boolean
): void {
  const phase = state.signal.phase;
  const ewColor =
    phase === 'EW_GREEN' ? '#22C55E' : phase === 'EW_YELLOW' ? '#FACC15' : '#EF4444';
  const nsColor =
    phase === 'NS_GREEN' ? '#22C55E' : phase === 'NS_YELLOW' ? '#FACC15' : '#EF4444';

  ctx.save();
  // 东行停车线 (x=266, y=406..516)
  ctx.fillStyle = ewColor;
  ctx.shadowColor = ewColor;
  ctx.shadowBlur = 10;
  ctx.fillRect(262, 404, 6, 112);

  // 西行停车线 (x=534, y=284..396)
  ctx.fillRect(532, 284, 6, 112);

  // 南北人车停车线
  ctx.fillStyle = nsColor;
  ctx.shadowColor = nsColor;
  const nsStopY = reversePed ? 258 : 536;
  ctx.fillRect(300, nsStopY, 212, 6);
  ctx.restore();
}

function drawLandmarks(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>,
  treeDark: string,
  isRainy: boolean,
  isHoliday: boolean,
  t: number
): void {
  // === 1. 北侧大学「南门」暖红砖牌坊 ===
  const brick = isRainy ? '#8F3F36' : '#B84A39';
  const brickTrim = isRainy ? '#D9CFC1' : '#F8EFE0';

  // 校门阴影
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  roundRectPath(ctx, 250, 128, 306, 48, 10);
  ctx.fill();

  // 两侧红砖门柱
  ctx.fillStyle = brick;
  roundRectPath(ctx, 246, 108, 44, 64, 6);
  ctx.fill();
  roundRectPath(ctx, 514, 108, 44, 64, 6);
  ctx.fill();

  // 横梁与琉璃瓦檐
  ctx.fillStyle = brick;
  roundRectPath(ctx, 236, 92, 332, 34, 8);
  ctx.fill();
  ctx.fillStyle = brickTrim;
  roundRectPath(ctx, 244, 98, 316, 22, 5);
  ctx.fill();

  // 「南门」匾额（通用称呼，绝不含真实校名）
  ctx.fillStyle = '#991B1B';
  roundRectPath(ctx, 348, 86, 108, 34, 7);
  ctx.fill();
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FEF3C7';
  ctx.font = 'bold 19px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('南  门', 402, 104);

  // 门内指示牌
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    LEVEL_CONFIGS[state.levelId].reversePedestrianFlow ? '校内出口 ▼' : '▲ 进校方向',
    402,
    60
  );

  // === 2. 保安亭 ===
  const booth = ROAD_GEOMETRY.securityBooth;
  ctx.fillStyle = 'rgba(15,23,42,0.14)';
  roundRectPath(ctx, booth.x + 3, booth.y + 4, booth.w, booth.h, 8);
  ctx.fill();
  ctx.fillStyle = '#F8FAFC';
  roundRectPath(ctx, booth.x, booth.y, booth.w, booth.h, 8);
  ctx.fill();
  ctx.fillStyle = '#1E3A8A';
  roundRectPath(ctx, booth.x, booth.y, booth.w, 20, 8);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('保安亭', booth.x + booth.w / 2, booth.y + 11);
  // 蓝窗
  ctx.fillStyle = '#93C5FD';
  roundRectPath(ctx, booth.x + 10, booth.y + 26, booth.w - 20, 20, 4);
  ctx.fill();

  // === 3. 南侧左：公交站 ===
  ctx.fillStyle = 'rgba(15,23,42,0.12)';
  roundRectPath(ctx, 44, 608, 178, 80, 14);
  ctx.fill();
  ctx.fillStyle = '#E0F2FE';
  roundRectPath(ctx, 40, 602, 178, 80, 14);
  ctx.fill();
  ctx.fillStyle = '#0284C7';
  roundRectPath(ctx, 40, 602, 178, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('🚌 南门公交站', 129, 617);
  // 候车长椅
  ctx.fillStyle = '#64748B';
  roundRectPath(ctx, 64, 646, 130, 12, 4);
  ctx.fill();
  ctx.fillStyle = '#0369A1';
  ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    LEVEL_CONFIGS[state.levelId].reversePedestrianFlow ? '学生拖箱赶车处' : '早八候车客流入口',
    129,
    671
  );

  // === 4. 南侧右：地铁南门站 B 口 ===
  const waveNear = state.nextWaveSec - state.elapsedSec < 3.5;
  ctx.save();
  ctx.fillStyle = 'rgba(15,23,42,0.12)';
  roundRectPath(ctx, 578, 608, 184, 80, 14);
  ctx.fill();
  ctx.fillStyle = waveNear ? '#FEF3C7' : '#ECFDF5';
  roundRectPath(ctx, 574, 602, 184, 80, 14);
  ctx.fill();
  if (waveNear) {
    ctx.strokeStyle = `rgba(245, 158, 11, ${(0.5 + 0.5 * Math.sin(t * 10)).toFixed(2)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = '#059669';
  roundRectPath(ctx, 574, 602, 184, 28, 14);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText('🚇 地铁南门站 B口', 666, 617);
  ctx.fillStyle = '#065F46';
  ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    waveNear ? '列车进站！大波客流即将涌出' : '早高峰周期性出站潮',
    666,
    655
  );
  ctx.restore();

  // === 5. 校园行道树（简洁矢量树冠） ===
  const trees: Array<[number, number, number]> = [
    [64, 72, 34],
    [152, 62, 28],
    [98, 168, 30],
    [186, 176, 26],
    [688, 72, 34],
    [742, 164, 28],
    [648, 202, 24],
    [82, 742, 28],
    [192, 746, 24],
    [624, 742, 26],
    [734, 744, 30],
  ];

  const leafMain = isRainy ? '#3F7259' : isHoliday ? '#D9913B' : '#40916C';
  const leafTop = isRainy ? '#528A6D' : isHoliday ? '#F2B84B' : '#52B788';

  for (const [tx, ty, r] of trees) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.beginPath();
    ctx.arc(tx + 5, ty + 6, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = treeDark;
    ctx.beginPath();
    ctx.arc(tx, ty, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = leafMain;
    ctx.beginPath();
    ctx.arc(tx - 3, ty - 3, r * 0.82, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = leafTop;
    ctx.beginPath();
    ctx.arc(tx - 7, ty - 7, r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTrafficLightPoles(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>
): void {
  const { phase, yellowRemaining } = state.signal;
  const ewState = phase === 'EW_GREEN' ? 'green' : phase === 'EW_YELLOW' ? 'yellow' : 'red';
  const nsState = phase === 'NS_GREEN' ? 'green' : phase === 'NS_YELLOW' ? 'yellow' : 'red';

  // 左上可点击主信号控制箱 (x=244, y=244)
  const cx = ROAD_GEOMETRY.trafficPoleHitCenter.x;
  const cy = ROAD_GEOMETRY.trafficPoleHitCenter.y;

  ctx.save();
  ctx.fillStyle = '#1E293B';
  roundRectPath(ctx, cx - 34, cy - 30, 68, 60, 12);
  ctx.fill();
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 2;
  ctx.stroke();

  // EW 指示灯
  drawSignalLamp(ctx, cx - 15, cy - 8, ewState);
  // NS 指示灯
  drawSignalLamp(ctx, cx + 15, cy - 8, nsState);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('东西', cx - 15, cy + 16);
  ctx.fillText('南北', cx + 15, cy + 16);

  // 黄灯倒计时浮标
  if (phase === 'EW_YELLOW' || phase === 'NS_YELLOW') {
    ctx.fillStyle = '#F59E0B';
    roundRectPath(ctx, cx - 28, cy - 52, 56, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#1E293B';
    ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(`黄灯 ${yellowRemaining.toFixed(1)}s`, cx, cy - 42);
  } else if (phase === 'ALL_RED') {
    ctx.fillStyle = '#DC2626';
    roundRectPath(ctx, cx - 28, cy - 52, 56, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('全红清空', cx, cy - 42);
  }
  ctx.restore();
}

function drawSignalLamp(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: 'red' | 'yellow' | 'green'
): void {
  const fill = color === 'green' ? '#22C55E' : color === 'yellow' ? '#FACC15' : '#EF4444';
  ctx.save();
  ctx.shadowColor = fill;
  ctx.shadowBlur = 12;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.arc(x - 3, y - 3, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEntities(
  ctx: CanvasRenderingContext2D,
  state: Readonly<SimState>,
  t: number
): void {
  for (const e of state.entities) {
    const { x, y } = getEntityWorldCenter(e);
    ctx.save();
    ctx.translate(x, y);

    const angle =
      e.axis === 'EW' ? (e.dir === 1 ? 0 : Math.PI) : e.dir === 1 ? Math.PI / 2 : -Math.PI / 2;

    if (e.kind === 'student') {
      drawStudent(ctx, e, angle, t);
    } else if (e.kind === 'ebike') {
      drawEbike(ctx, e, angle);
    } else if (e.kind === 'delivery') {
      drawDeliveryBike(ctx, e, angle);
    } else if (e.kind === 'car') {
      drawCar(ctx, e, angle, false);
    } else if (e.kind === 'taxi') {
      drawCar(ctx, e, angle, true);
    } else if (e.kind === 'bus') {
      drawBus(ctx, e, angle, t);
    }

    ctx.restore();
  }
}

function drawStudent(
  ctx: CanvasRenderingContext2D,
  e: SimEntity,
  angle: number,
  t: number
): void {
  const bob = e.speed > 5 ? Math.sin(t * 14 + e.colorVariant) * 1.4 : 0;

  ctx.save();
  ctx.rotate(angle);

  // 阴影
  ctx.fillStyle = 'rgba(15,23,42,0.18)';
  ctx.beginPath();
  ctx.ellipse(0, 2, 8, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // 第3关：拖着拉杆箱！
  if (e.hasSuitcase) {
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, 0);
    ctx.lineTo(-11, 0);
    ctx.stroke();

    ctx.fillStyle = BACKPACK_PALETTE[(e.colorVariant + 2) % BACKPACK_PALETTE.length];
    roundRectPath(ctx, -18, -5.5, 9, 11, 2);
    ctx.fill();
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    // 书包（在学生背后）
    ctx.fillStyle = BACKPACK_PALETTE[e.colorVariant % BACKPACK_PALETTE.length];
    roundRectPath(ctx, -8.5, -5, 5.5, 10, 2.5);
    ctx.fill();
  }

  // 身体与头部
  ctx.fillStyle = '#FDE68A';
  ctx.beginPath();
  ctx.arc(bob * 0.4, 0, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(-1 + bob * 0.4, 0, 5.4, Math.PI * 0.55, Math.PI * 1.45);
  ctx.fill();

  // 第2关：雨伞圆顶
  if (e.hasUmbrella) {
    ctx.fillStyle = UMBRELLA_PALETTE[e.colorVariant % UMBRELLA_PALETTE.length];
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  // 迟到焦急提示小气泡（不旋转）
  if (e.lateMarked) {
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(9, -10, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 9, -9.5);
  } else if (e.waitTime > 12) {
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(8, -9, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEbike(ctx: CanvasRenderingContext2D, e: SimEntity, angle: number): void {
  ctx.save();
  ctx.rotate(angle);
  // 阴影
  ctx.fillStyle = 'rgba(15,23,42,0.22)';
  roundRectPath(ctx, -12, -6, 26, 14, 5);
  ctx.fill();

  // 车身（潮汐道内泛青绿光泽）
  ctx.fillStyle = e.lane === 'NS_TIDAL' ? '#10B981' : '#38BDF8';
  roundRectPath(ctx, -13, -6.5, 26, 13, 5);
  ctx.fill();

  // 车把
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(7, -7);
  ctx.lineTo(7, 7);
  ctx.stroke();

  // 骑手头盔
  ctx.fillStyle = '#F8FAFC';
  ctx.beginPath();
  ctx.arc(-1, 0, 5.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#334155';
  ctx.beginPath();
  ctx.arc(1.5, 0, 2.4, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.fill();

  // 前照灯
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(11, -2.5, 2.5, 5);
  ctx.restore();
}

function drawDeliveryBike(ctx: CanvasRenderingContext2D, e: SimEntity, angle: number): void {
  ctx.save();
  ctx.rotate(angle);
  // 阴影
  ctx.fillStyle = 'rgba(15,23,42,0.24)';
  roundRectPath(ctx, -13, -6.5, 28, 15, 5);
  ctx.fill();

  // 车架
  ctx.fillStyle = '#1E293B';
  roundRectPath(ctx, -12, -6, 26, 12, 4);
  ctx.fill();

  // 标志性外卖保温箱（亮黄/蓝）
  const boxColor = DELIVERY_BOX_PALETTE[e.colorVariant % DELIVERY_BOX_PALETTE.length];
  ctx.fillStyle = boxColor;
  roundRectPath(ctx, -14, -7, 12, 14, 3);
  ctx.fill();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 1;
  ctx.stroke();

  // 骑手头盔（同色系）
  ctx.fillStyle = boxColor;
  ctx.beginPath();
  ctx.arc(3, 0, 5, 0, Math.PI * 2);
  ctx.fill();

  // 车灯
  ctx.fillStyle = '#FEF08A';
  ctx.fillRect(12, -2.5, 2.5, 5);
  ctx.restore();
}

function drawCar(
  ctx: CanvasRenderingContext2D,
  e: SimEntity,
  angle: number,
  isTaxi: boolean
): void {
  ctx.save();
  ctx.rotate(angle);
  const hw = e.length / 2;
  const hh = e.width / 2;

  // 阴影
  ctx.fillStyle = 'rgba(15,23,42,0.25)';
  roundRectPath(ctx, -hw + 2, -hh + 3, e.length, e.width, 7);
  ctx.fill();

  // 车身
  ctx.fillStyle = isTaxi ? '#10B981' : CAR_PALETTE[e.colorVariant % CAR_PALETTE.length];
  roundRectPath(ctx, -hw, -hh, e.length, e.width, 7);
  ctx.fill();

  if (isTaxi) {
    // 出租车顶黄条与顶灯
    ctx.fillStyle = '#FACC15';
    ctx.fillRect(-hw + 4, -hh + 2, e.length - 8, 4);
    ctx.fillRect(-hw + 4, hh - 6, e.length - 8, 4);
  }

  // 车窗与车顶
  ctx.fillStyle = '#1E293B';
  roundRectPath(ctx, -11, -hh + 3.5, 23, e.width - 7, 4);
  ctx.fill();
  ctx.fillStyle = isTaxi ? '#FEF08A' : 'rgba(255,255,255,0.26)';
  roundRectPath(ctx, -6, -hh + 5.5, 11, e.width - 11, 2.5);
  ctx.fill();

  // 前灯
  ctx.fillStyle = '#FEF9C3';
  ctx.fillRect(hw - 3, -hh + 3, 3, 5);
  ctx.fillRect(hw - 3, hh - 8, 3, 5);

  // 刹车时亮红色尾灯
  if (e.speed < 8) {
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-hw, -hh + 3, 3, 5);
    ctx.fillRect(-hw, hh - 8, 3, 5);
  }

  ctx.restore();
}

function drawBus(
  ctx: CanvasRenderingContext2D,
  e: SimEntity,
  angle: number,
  t: number
): void {
  const hw = e.length / 2;
  const hh = e.width / 2;
  const eligible = !e.priorityGranted && !e.hasPassedStopLine;

  ctx.save();
  ctx.rotate(angle);

  // 绿波已开启：翠绿光环
  if (e.priorityGranted) {
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3.5;
    ctx.shadowColor = '#10B981';
    ctx.shadowBlur = 14;
    roundRectPath(ctx, -hw - 5, -hh - 5, e.length + 10, e.width + 10, 10);
    ctx.stroke();
    ctx.shadowBlur = 0;
  } else if (eligible) {
    // 接近中可点击开启绿波：脉冲金圈
    const alpha = 0.45 + 0.5 * Math.sin(t * 8);
    ctx.strokeStyle = `rgba(245, 158, 11, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 3;
    roundRectPath(ctx, -hw - 6, -hh - 6, e.length + 12, e.width + 12, 10);
    ctx.stroke();
  }

  // 阴影
  ctx.fillStyle = 'rgba(15,23,42,0.28)';
  roundRectPath(ctx, -hw + 3, -hh + 4, e.length, e.width, 8);
  ctx.fill();

  // 标志性亮黄色校巴车身
  ctx.fillStyle = '#FACC15';
  roundRectPath(ctx, -hw, -hh, e.length, e.width, 8);
  ctx.fill();
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 车顶白色空调与深色前后挡风玻璃
  ctx.fillStyle = '#1E293B';
  roundRectPath(ctx, hw - 11, -hh + 3, 8, e.width - 6, 3);
  ctx.fill();
  roundRectPath(ctx, -hw + 3, -hh + 4, 6, e.width - 8, 2);
  ctx.fill();

  ctx.fillStyle = '#FEF3C7';
  roundRectPath(ctx, -18, -hh + 6, 16, e.width - 12, 3);
  ctx.fill();
  roundRectPath(ctx, 4, -hh + 6, 16, e.width - 12, 3);
  ctx.fill();

  ctx.restore();

  // 正立标识牌（不旋转）
  if (e.priorityGranted) {
    ctx.fillStyle = '#059669';
    roundRectPath(ctx, -28, -hh - 24, 56, 18, 9);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('绿波直通', 0, -hh - 15);
  } else if (eligible) {
    ctx.fillStyle = '#D97706';
    roundRectPath(ctx, -34, -hh - 26, 68, 20, 10);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🚌 点我绿波', 0, -hh - 16);
  } else {
    ctx.fillStyle = '#78350F';
    ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('校巴', 0, 0.5);
  }
}

function drawCampusCat(
  ctx: CanvasRenderingContext2D,
  cat: NonNullable<SimState['cat']>,
  t: number
): void {
  ctx.save();
  ctx.translate(cat.x, cat.y);

  // 可点击脉冲警示环
  if (cat.phase !== 'fleeing') {
    const r = 24 + 5 * Math.sin(t * 7);
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255, 237, 213, 0.45)';
    ctx.beginPath();
    ctx.arc(0, 0, r - 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // 摇摆尾巴
  const tailWag = Math.sin(t * 8) * 5;
  ctx.strokeStyle = '#EA580C';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-10, 4);
  ctx.quadraticCurveTo(-20, 2 + tailWag, -22, -6 + tailWag);
  ctx.stroke();

  // 胖橘猫身体
  ctx.fillStyle = '#FB923C';
  ctx.beginPath();
  ctx.ellipse(-2, 2, 13, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  // 背部橘色虎斑纹
  ctx.strokeStyle = '#C2410C';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-7, -4);
  ctx.lineTo(-5, 6);
  ctx.moveTo(-1, -5);
  ctx.lineTo(1, 7);
  ctx.stroke();

  // 猫头 + 尖耳朵
  ctx.fillStyle = '#FB923C';
  ctx.beginPath();
  ctx.arc(10, -2, 8.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(5, -8);
  ctx.lineTo(7, -16);
  ctx.lineTo(12, -10);
  ctx.moveTo(11, -9);
  ctx.lineTo(16, -15);
  ctx.lineTo(18, -6);
  ctx.fill();

  // 萌眼与粉鼻
  ctx.fillStyle = '#1E293B';
  ctx.beginPath();
  ctx.arc(12, -4, 1.5, 0, Math.PI * 2);
  ctx.arc(15, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FDA4AF';
  ctx.beginPath();
  ctx.arc(17, -2, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // 对话气泡
  if (cat.phase !== 'fleeing') {
    ctx.fillStyle = '#FFFFFF';
    roundRectPath(ctx, -44, -44, 88, 22, 11);
    ctx.fill();
    ctx.strokeStyle = '#EA580C';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    ctx.fillStyle = '#9A3412';
    ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🐱 点我赶走!', 0, -33);
  }

  ctx.restore();
}

function drawSecurityUncle(
  ctx: CanvasRenderingContext2D,
  remaining: number,
  t: number
): void {
  const progress = 1 - remaining / SECURITY_UNCLE_ANIM_SEC;
  // 从保安亭冲向路口中心再回到保安亭
  const move = progress < 0.25 ? progress / 0.25 : progress > 0.75 ? (1 - progress) / 0.25 : 1;
  const x = 605 + (400 - 605) * move;
  const y = 165 + (400 - 165) * move;

  ctx.save();
  ctx.translate(x, y);

  // 哨声扩散波纹
  const ringR = 24 + ((t * 90) % 46);
  ctx.strokeStyle = `rgba(220, 38, 38, ${(1 - (ringR - 24) / 46).toFixed(2)})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // 制服躯干
  ctx.fillStyle = '#1D4ED8';
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  // 反光背心斜条
  ctx.strokeStyle = '#A3E635';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-9, -8);
  ctx.lineTo(9, 8);
  ctx.moveTo(9, -8);
  ctx.lineTo(-9, 8);
  ctx.stroke();

  // 大檐帽
  ctx.fillStyle = '#1E3A8A';
  ctx.beginPath();
  ctx.arc(0, -3, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(0, -6, 2.2, 0, Math.PI * 2);
  ctx.fill();

  // 挥舞红白指挥棒
  const batonAngle = Math.sin(t * 18) * 0.7;
  ctx.save();
  ctx.rotate(batonAngle);
  ctx.strokeStyle = '#EF4444';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(28, -10);
  ctx.stroke();
  ctx.restore();

  // 标牌
  ctx.fillStyle = '#DC2626';
  roundRectPath(ctx, -46, -42, 92, 22, 11);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('保安大叔疏通中!', 0, -31);

  ctx.restore();
}

function drawDeadlockWarning(ctx: CanvasRenderingContext2D, timer: number): void {
  const ratio = Math.min(1, timer / DEADLOCK_THRESHOLD_SEC);
  const left = Math.max(0, DEADLOCK_THRESHOLD_SEC - timer);

  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.84)';
  roundRectPath(ctx, 290, 368, 220, 64, 14);
  ctx.fill();
  ctx.strokeStyle = '#EF4444';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = '#FCA5A5';
  ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`⚠ 路口堵死预警 · ${left.toFixed(1)}s`, 400, 389);

  // 进度条
  ctx.fillStyle = '#334155';
  roundRectPath(ctx, 312, 408, 176, 10, 5);
  ctx.fill();
  ctx.fillStyle = '#EF4444';
  roundRectPath(ctx, 312, 408, Math.max(8, 176 * ratio), 10, 5);
  ctx.fill();
  ctx.restore();
}

function drawRainOverlay(ctx: CanvasRenderingContext2D, t: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(30, 58, 138, 0.1)';
  ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

  ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 65; i++) {
    const baseX = (i * 97) % (WORLD_SIZE + 120);
    const baseY = ((i * 53 + t * 520) % (WORLD_SIZE + 80)) - 40;
    ctx.moveTo(baseX, baseY);
    ctx.lineTo(baseX - 10, baseY + 24);
  }
  ctx.stroke();

  // 路面雨滴小水圈
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    const rx = 120 + ((i * 137) % 580);
    const ry = 310 + ((i * 71) % 180);
    const rad = ((t * 18 + i * 7) % 14) + 2;
    ctx.beginPath();
    ctx.arc(rx, ry, rad, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMorningSunOverlay(ctx: CanvasRenderingContext2D, isHoliday: boolean): void {
  const grad = ctx.createRadialGradient(80, 60, 20, 80, 60, 420);
  if (isHoliday) {
    grad.addColorStop(0, 'rgba(251, 146, 60, 0.22)');
    grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  } else {
    grad.addColorStop(0, 'rgba(254, 240, 138, 0.26)');
    grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
}

function drawToasts(ctx: CanvasRenderingContext2D, state: Readonly<SimState>): void {
  for (const toast of state.toasts) {
    const alpha = Math.min(1, toast.ttl / Math.min(0.45, toast.maxTtl));
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
    const textW = ctx.measureText(toast.text).width;
    const padX = 12;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
    roundRectPath(ctx, toast.x - textW / 2 - padX, toast.y - 13, textW + padX * 2, 26, 13);
    ctx.fill();
    ctx.strokeStyle = toast.color;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = toast.color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(toast.text, toast.x, toast.y + 0.5);
    ctx.restore();
  }
}
