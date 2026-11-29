import { COMPETITION_HASHTAG } from '../config/constants';
import { getScenarioConfig } from '../config/scenarios';
import { evaluateSurvivalTitle } from '../config/titles';
import { EscapeMetrics, FullEscapeReport, ObjectiveStep, SimState } from './types';

export function formatEscapeClock(remainingSec: number): string {
  const s = Math.max(0, remainingSec);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * 动态实时应急行动清单（盲盒场景在试门温前不剧透答案，测出 402 门温后再动态分支！）
 */
export function computeObjectives(state: SimState): ObjectiveStep[] {
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const dormTested = Boolean(dormDoor?.tested);
  const dormIsKnownHot = Boolean(dormDoor?.tested && dormDoor.isHot);
  const showShelterSteps =
    state.scenarioId === 'shelter_in_place' ||
    (state.scenarioId === 'mystery_drill' && dormIsKnownHot);

  if (state.scenarioId === 'mystery_drill' && !dormTested) {
    return [
      { id: 'obj_roommate', label: '叫醒 402 下铺熟睡室友 (F)', done: state.roommateWoken },
      { id: 'obj_towel', label: '洗手台浸湿毛巾捂口鼻 (F)', done: state.player.hasWetTowel },
      { id: 'obj_test402', label: '按 T 手背测 402 门温判断火情', done: false, critical: true },
    ];
  }

  if (showShelterSteps) {
    return [
      { id: 'obj_test402', label: '按 T 测出 402 门体滚烫', done: dormTested, critical: !dormTested },
      { id: 'obj_roommate', label: '叫醒下铺室友共同待援 (F)', done: state.roommateWoken },
      { id: 'obj_towel', label: '东墙洗手台浸湿毛巾 (F)', done: state.player.hasWetTowel },
      {
        id: 'obj_seal',
        label: '湿毛巾严密封堵 402 门缝 (F)',
        done: Boolean(dormDoor?.sealedWithWetTowel),
        critical: state.player.hasWetTowel && !dormDoor?.sealedWithWetTowel,
      },
      {
        id: 'obj_119',
        label: state.called119 ? '阳台挥手/晃手电引导云梯 (F)' : '南阳台开窗呼吸并呼救 119 (F)',
        done: state.called119 && state.rescueTimerSec <= 0,
        critical: Boolean(dormDoor?.sealedWithWetTowel),
      },
    ];
  }

  const hasBreaker = state.interactables.some((it) => it.kind === 'breaker_box');
  return [
    { id: 'obj_roommate', label: '叫醒 402 熟睡室友一起走 (F)', done: state.roommateWoken },
    { id: 'obj_towel', label: '洗手台浸湿毛巾防毒烟 (F)', done: state.player.hasWetTowel },
    { id: 'obj_test402', label: '按 T 测 402 门温并低姿(C)出廊', done: dormTested && Boolean(dormDoor?.isOpen || state.closedDoorBehind) },
    ...(hasBreaker
      ? [{ id: 'obj_breaker', label: '拉总闸断电 / 持干粉扑灭初火 (Space)', done: state.firesExtinguished > 0 }]
      : [{ id: 'obj_ext', label: '拉火警 / 持干粉扑灭阻路初火 (Space)', done: state.firesExtinguished > 0 }]),
    { id: 'obj_exit', label: '驰援 403 或避开陷阱冲入安全楼梯', done: state.survived, critical: true },
  ];
}

export function computeMetrics(state: SimState): EscapeMetrics {
  const crouchRatioPct =
    state.smokeTicksTotal > 0
      ? Math.round((state.smokeTicksCrouched / state.smokeTicksTotal) * 100)
      : state.player.crouching
        ? 100
        : 0;

  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const doorSealed = Boolean(dormDoor?.sealedWithWetTowel);
  const alarmPulled = state.decisions.some((d) => d.id === 'manual_alarm');
  const goodDecisions = state.decisions.filter((d) => d.good).length;
  const fatalMistakes = state.decisions.filter((d) => d.fatal).length;

  let score = state.survived ? 58 : 18;
  if (state.roommateWoken) score += 7;
  if (state.neighborWarned) score += 6;
  if (state.breakerCut) score += 6;
  if (state.player.hasWetTowel) score += 7;
  if (state.doorsTestedCount > 0) score += 8;
  if (state.closedDoorBehind) score += 6;
  if (state.hotDoorsAvoided > 0) score += 6;
  if (crouchRatioPct >= 55) score += 8;
  else if (crouchRatioPct >= 30) score += 4;
  if (alarmPulled) score += 4;
  if (state.firesExtinguished > 0) score += 7;
  if (doorSealed && state.called119) score += 14;

  score -= state.backdraftTriggered * 28;
  score -= state.elevatorTrapped * 24;
  score -= state.waterShocked * 26;
  if (state.decisions.some((d) => d.id.startsWith('untested_open_'))) score -= 8;
  if (state.player.oxygen < 35) score -= 6;
  const survivalScore = Math.max(0, Math.min(100, Math.round(score)));

  return {
    scenarioId: state.scenarioId,
    seed: state.seed,
    activeWinGoal: state.activeWinGoal,
    mysteryVariant: state.mysteryVariant,
    survived: state.survived,
    failReason: state.failReason,
    elapsedSec: Number(state.elapsedSec.toFixed(1)),
    remainingSec: Number(Math.max(0, state.remainingSec).toFixed(1)),
    survivalScore,
    finalOxygen: Math.round(state.player.oxygen),
    finalHealth: Math.round(state.player.health),
    crouchRatioPct,
    usedWetTowel: state.player.hasWetTowel,
    roommateWoken: state.roommateWoken,
    neighborWarned: state.neighborWarned,
    breakerCut: state.breakerCut,
    waterShocked: state.waterShocked,
    closedDoorBehind: state.closedDoorBehind,
    doorsTestedCount: state.doorsTestedCount,
    hotDoorsAvoided: state.hotDoorsAvoided,
    backdraftTriggered: state.backdraftTriggered,
    elevatorTrapped: state.elevatorTrapped,
    alarmPulled,
    firesExtinguished: state.firesExtinguished,
    doorSealed,
    called119: state.called119,
    goodDecisions,
    fatalMistakes,
  };
}

/**
 * 找出这一局具体还可以做得更好的 1–3 个实操细节（真消防教官复盘口吻，告别千篇一律的 AI 夸夸！）
 */
export function buildMissedPoints(state: SimState, m: EscapeMetrics): string[] {
  const missed: string[] = [];
  if (!m.roommateWoken) missed.push('402 下铺室友仍在熟睡未叫醒');
  if (!m.usedWetTowel) missed.push('出廊前未在洗手台浸湿毛巾');
  if (m.activeWinGoal === 'reach_exit') {
    if (!m.closedDoorBehind) missed.push('出 402 后未回身带上门，走廊浓烟下压偏快');
    if (state.interactables.some((i) => i.kind === 'breaker_box') && !m.breakerCut) {
      missed.push('未先拉断走廊北墙配电总闸，带电电瓶持续复燃');
    }
    if (state.interactables.some((i) => i.kind === 'neighbor_403') && !m.neighborWarned) {
      missed.push('经过 403 拍门求救处未停步隔门提醒');
    }
    if (!m.alarmPulled) missed.push('未顺手拍下走廊手动火灾报警器');
    if (m.crouchRatioPct < 60) missed.push(`浓烟中低姿占比仅 ${m.crouchRatioPct}%，起身偏多`);
  }
  return missed.slice(0, 3);
}

/**
 * 真人消防教官现场勘验评语（去 AI 套话、去夸张感叹号、只讲本局真实轨迹与动作）
 */
export function buildCoachingSummary(m: EscapeMetrics, missed: string[] = []): string {
  if (m.waterShocked > 0) {
    return `本局在未拉总闸的情况下朝带电电瓶火泼水，触发电弧触电（剩余 HP ${m.finalHealth}%）。电器与锂电池起火务必先切配电总闸，再用干粉灭火器压制根部。`;
  }
  if (m.backdraftTriggered > 0) {
    return `未试门温直接推开高温门触发轰燃冲击。真实宿舍火场中，推任何紧闭房门前花 1 秒用手背轻触门把与门板，就能彻底避开这一劫。`;
  }
  if (m.elevatorTrapped > 0) {
    return `火场按下了电梯。火灾随时断电且电梯井像烟囱一样倒灌毒烟，宁可多跑十米走防烟楼梯也绝不进电梯厅。`;
  }
  if (!m.survived) {
    return `演练在第 ${m.elapsedSec} 秒终止（${m.failReason ?? '浓烟窒息'}）。轨迹红段集中在站立穿烟或靠近明火区域——下次进走廊第一时间按 C 弯腰，先湿毛巾再突围。`;
  }
  if (m.activeWinGoal === 'shelter_rescue') {
    const tail = missed.length > 0 ? `可再补一处细节：${missed[0]}。` : '从试温判断到封缝引梯，全程没有多余动作。';
    return `用时 ${m.elapsedSec} 秒完成固守待援（剩余血氧 ${m.finalOxygen}%）。面对 96°C 高温门没有硬冲，湿毛巾封门缝并在南阳台呼叫 119 定位准确。${tail}`;
  }
  const highlights: string[] = [];
  if (m.roommateWoken) highlights.push('带上了下铺室友');
  if (m.breakerCut) highlights.push('先拉了配电总闸');
  if (m.firesExtinguished > 0) highlights.push('彻底压灭了阻路电瓶火');
  if (m.neighborWarned) highlights.push('隔门稳住了 403 邻居');
  const hlText = highlights.length > 0 ? `途中${highlights.join('、')}，` : '';
  const tail =
    missed.length > 0
      ? `唯一遗憾是${missed[0]}——真实火场补上这一步会更稳。`
      : '整段轨迹动作紧凑干净，无致命失误。';
  return `${m.elapsedSec} 秒撤至安全楼梯（低姿占比 ${m.crouchRatioPct}%，余氧 ${m.finalOxygen}%）。${hlText}${tail}`;
}

export function buildFullReport(state: SimState): FullEscapeReport {
  const metrics = computeMetrics(state);
  const titleRule = evaluateSurvivalTitle(metrics);
  const cfg = getScenarioConfig(state.scenarioId);
  const missedPoints = buildMissedPoints(state, metrics);
  const coachingSummary = buildCoachingSummary(metrics, missedPoints);

  const outcome = metrics.survived
    ? `${metrics.elapsedSec}s 脱险（规范分 ${metrics.survivalScore}/100）`
    : `第 ${metrics.elapsedSec}s 遇险（${metrics.failReason}）`;

  const shareText = `刚做完《3 分钟宿舍火场逃生 3D》【${cfg.name}】实景演练：${outcome}。记住几条能保命的细节：先手背试门温、带电火先拉总闸别泼水、低姿贴地不坐电梯。你也来跑一遍轨迹复盘 ${COMPETITION_HASHTAG}`;

  return {
    metrics,
    titleRule,
    decisions: state.decisions,
    telemetry: state.telemetry,
    coachingSummary,
    missedPoints,
    shareText,
  };
}
