import { COMPETITION_HASHTAG } from '../config/constants';
import { getScenarioConfig } from '../config/scenarios';
import { evaluateSurvivalTitle } from '../config/titles';
import { EscapeMetrics, FullEscapeReport, ObjectiveStep, SimState } from './types';

export function formatEscapeClock(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * 动态应急行动清单：
 * - 随机演练在试 402 门之前不剧透火情；
 * - 选择 / 被迫固守待援后切换为「封门缝 → 报警 → 阳台呼救」；
 * - 否则为撤离流程，第 4 步是「判断火势」而不是「必须灭火」。
 */
export function computeObjectives(state: SimState): ObjectiveStep[] {
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const dormTested = Boolean(dormDoor?.tested);
  const dormIsKnownHot = Boolean(dormDoor?.tested && dormDoor.isHot);
  const callStep: ObjectiveStep = {
    id: 'obj_119',
    label: state.called119 ? '已拨打 119' : '按 G 拨打 119，报清楼栋房号',
    done: state.called119,
    critical: !state.called119,
  };

  if (state.scenarioId === 'mystery_drill' && !dormTested && !state.leftDormRoom) {
    return [
      { id: 'obj_roommate', label: '叫醒 402 下铺熟睡室友', done: state.roommateWoken },
      callStep,
      { id: 'obj_towel', label: '洗手台浸湿毛巾捂口鼻', done: state.player.hasWetTowel },
      { id: 'obj_test402', label: '手背试 402 门把手判断门外火情', done: false, critical: true },
    ];
  }

  const shelterMode =
    state.scenarioId === 'shelter_in_place' ||
    state.activeWinGoal === 'shelter_rescue' ||
    dormIsKnownHot ||
    state.retreatedInside;

  if (shelterMode) {
    return [
      { id: 'obj_roommate', label: '叫醒下铺室友共同待援', done: state.roommateWoken },
      callStep,
      { id: 'obj_towel', label: '洗手台浸湿毛巾', done: state.player.hasWetTowel },
      {
        id: 'obj_seal',
        label: '关紧 402 门，湿毛巾封堵门缝',
        done: Boolean(dormDoor?.sealedWithWetTowel),
        critical: state.player.hasWetTowel && !dormDoor?.sealedWithWetTowel,
      },
      {
        id: 'obj_balcony',
        label: '到阳台开窗，挥手电示意位置',
        done: state.balconyWindowOpen && state.waveCount > 0,
        critical: Boolean(dormDoor?.sealedWithWetTowel),
      },
    ];
  }

  const inCorridor = state.player.z < 2.15;
  return [
    {
      id: 'obj_roommate',
      label: '叫醒 402 下铺熟睡室友',
      done: state.roommateWoken,
      skipped: inCorridor && !state.roommateWoken,
    },
    callStep,
    {
      id: 'obj_towel',
      label: '洗手台浸湿毛巾防烟',
      done: state.player.hasWetTowel,
      skipped: inCorridor && !state.player.hasWetTowel,
    },
    {
      id: 'obj_test402',
      label: '试 402 门把手，低姿出门并随手关门',
      done: Boolean(dormTested && (dormDoor?.isOpen || state.closedDoorBehind || state.leftDormRoom)),
      skipped: inCorridor && !dormTested,
    },
    {
      id: 'obj_judge',
      label: '判断火势：小火断电扑灭；火大改道或封门',
      done: state.firesExtinguished > 0 || state.enteredStairwell,
    },
    { id: 'obj_exit', label: '不坐电梯，走防烟楼梯撤到 1F', done: state.survived, critical: true },
  ];
}

/**
 * 结合玩家当前位置、血氧与火势，动态给出「此刻最该做的一件事」（绝不卡在已错过的室内步骤上）。
 */
export function pickCurrentGuidance(
  state: SimState,
  objectives: readonly ObjectiveStep[]
): { text: string; urgent: boolean } {
  const p = state.player;
  if (p.inSmoke && !p.crouching) {
    return { text: '浓烟压顶：立刻按 C 弯腰低姿！', urgent: true };
  }
  if (p.oxygen < 30 && !(state.balconyWindowOpen && p.z > 7.4)) {
    return {
      text: p.z < 2.15 ? '血氧告急：保持低姿快撤，或退回 402 阳台！' : '血氧告急：立刻推开南阳台窗换气！',
      urgent: true,
    };
  }

  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const shelterMode =
    state.scenarioId === 'shelter_in_place' ||
    state.activeWinGoal === 'shelter_rescue' ||
    Boolean(dormDoor?.tested && dormDoor.isHot) ||
    state.retreatedInside;

  if (shelterMode) {
    if (!dormDoor?.sealedWithWetTowel) {
      return {
        text: p.hasWetTowel ? '回 402 门前按 F 用湿毛巾封堵门缝' : '先去东墙洗手台按 F 浸湿毛巾，再封门缝',
        urgent: false,
      };
    }
    if (!state.called119) {
      return { text: '按 G 拨打 119，报清 4 号楼 4 层 402', urgent: true };
    }
    if (!state.balconyWindowOpen) {
      return { text: '去南阳台按 F 推开玻璃窗呼救', urgent: false };
    }
    return { text: '在阳台按 F 挥手电示意位置，等待消防云梯', urgent: false };
  }

  if (state.enteredStairwell) {
    return { text: '沿防烟楼梯下楼，冲破 1F 绿色推杆安全门', urgent: false };
  }

  // 已经在走廊里：给出走廊当前最紧迫动作，不再回头提示「叫醒 402 室友」
  if (p.z < 2.15) {
    if (!state.called119) {
      return { text: '先按 G 拨打 119 报清位置（可随时拨打）', urgent: true };
    }
    const outOfControl = state.fires.some((f) => f.outOfControl && f.intensity > 0.12);
    if (outOfControl) {
      return { text: '火势已失控：别恋战，走畅通楼梯或退回 402 封门待援', urgent: true };
    }
    const activeFire = state.fires.find((f) => f.intensity > 0.12 && f.extinguishable);
    if (activeFire) {
      if (activeFire.electrical && !state.breakerCut) {
        return { text: '带电初火：先拉北墙配电总闸断电（严禁泼水）', urgent: false };
      }
      if (!p.hasExtinguisher) {
        return { text: '打开北墙红箱取干粉灭火器（或走畅通楼梯）', urgent: false };
      }
      return { text: '对准火根按住 Space 扑灭，或改走畅通楼梯', urgent: false };
    }
    return { text: '通道已通：不坐电梯，沿贴地绿灯下防烟楼梯到 1F', urgent: false };
  }

  // 仍在 402 室内：按清单顺序引导，跳过已标记 skipped 的项
  const next = objectives.find((o) => !o.done && !o.skipped) ?? objectives[objectives.length - 1];
  return { text: next ? next.label : '冲向安全出口', urgent: Boolean(next?.critical) };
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
  const futileFirefight = state.decisions.some((d) => d.id === 'futile_firefight');
  const fireOutOfControl = state.fires.some((f) => f.outOfControl && f.intensity > 0.12);
  const goodDecisions = state.decisions.filter((d) => d.good).length;
  const fatalMistakes = state.decisions.filter((d) => d.fatal).length;

  // 规范分：奖励「判断正确」而不是「做了某个动作」；最关键的是报警、试门、低姿与不犯致命错误
  let score = state.survived ? 50 : 15;
  if (state.called119) {
    score += state.call119Quality === 'precise' ? 12 : 5;
    if (state.call119AtSec !== null && state.call119AtSec <= 45) score += 3;
  }
  if (alarmPulled) score += 5;
  if (state.roommateWoken) score += 7;
  if (state.player.hasWetTowel) score += 5;
  if (state.doorsTestedCount > 0) score += 7;
  if (state.hotDoorsAvoided > 0) score += 4;
  if (state.closedDoorBehind) score += 4;
  if (state.neighborWarned) score += 4;
  if (crouchRatioPct >= 55) score += 7;
  else if (crouchRatioPct >= 30) score += 3;
  if (state.firesExtinguished > 0) score += state.breakerCut ? 6 : 3;
  else if (state.breakerCut) score += 2;
  if (doorSealed && state.called119) score += 8;
  if (state.roommatePersuadedCount > 0) score += 3;

  score -= state.backdraftTriggered * 28;
  score -= state.elevatorTrapped * 24;
  score -= state.waterShocked * 26;
  if (futileFirefight) score -= 8;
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
    call119Quality: state.call119Quality,
    call119AtSec: state.call119AtSec,
    futileFirefight,
    fireOutOfControl,
    checkpointRetries: state.checkpointRetries,
    roommatePersuadedCount: state.roommatePersuadedCount,
    roommateTasksCompleted: state.roommateTasksCompleted,
    goodDecisions,
    fatalMistakes,
  };
}

/**
 * 找出这一局还可以做得更好的 1–3 个细节（按重要性排序：报警 > 室友 > 低姿 > 其他）
 */
export function buildMissedPoints(state: SimState, m: EscapeMetrics): string[] {
  const missed: string[] = [];
  if (!m.called119) missed.push('全程没有拨打 119（发现火情应第一时间报警）');
  else if (m.call119Quality === 'vague') missed.push('报警时没讲清楼栋、楼层、房号和火情');
  if (!m.roommateWoken) missed.push('402 下铺室友仍在熟睡未叫醒');
  if (m.futileFirefight) missed.push('火势失控后仍在扑救，应立即撤离或退回封门');
  if (m.activeWinGoal === 'reach_exit') {
    if (m.crouchRatioPct < 60) missed.push(`浓烟中低姿占比仅 ${m.crouchRatioPct}%，起身偏多`);
    if (!m.closedDoorBehind) missed.push('出 402 后未回身带上门，烟火更容易蔓延');
    if (state.interactables.some((i) => i.kind === 'neighbor_403') && !m.neighborWarned) {
      missed.push('经过 403 拍门求救处未停步隔门提醒');
    }
    if (!m.alarmPulled && state.interactables.some((i) => i.kind === 'alarm_box')) {
      missed.push('未顺手按下走廊手动火灾报警按钮');
    }
  }
  if (!m.usedWetTowel) missed.push('没有浸湿毛巾捂口鼻');
  return missed.slice(0, 3);
}

/**
 * 教官复盘评语（只讲本局真实轨迹与动作，不夸张）
 */
export function buildCoachingSummary(m: EscapeMetrics, missed: string[] = []): string {
  if (m.waterShocked > 0) {
    return `本局在未断电的情况下朝带电电瓶火泼水，引发触电。电器、电动车起火先断电；锂电池火势一旦变大，应立即撤离并报警。`;
  }
  if (m.backdraftTriggered > 0) {
    return `没试门就推开了门后有大火的房门。开任何紧闭的门之前，先用手背碰一下门把手和门的上部——烫手就绝不能开。`;
  }
  if (m.elevatorTrapped > 0) {
    return `火场中按下了电梯。火灾时电梯随时可能断电停运，电梯井还会像烟囱一样灌入浓烟，必须走疏散楼梯。`;
  }
  if (!m.survived) {
    if (m.futileFirefight) {
      return `演练在第 ${m.elapsedSec} 秒终止。火势失控后仍在扑救——一具灭火器只够扑灭初起小火，火大要果断撤离，或退回房间关门封缝、报警待援。`;
    }
    return `演练在第 ${m.elapsedSec} 秒终止（${m.failReason ?? '浓烟窒息'}）。轨迹红段集中在站立穿烟或靠近明火区域——进走廊第一时间弯腰低姿，路被封就退回房间关门待援。`;
  }
  if (m.activeWinGoal === 'shelter_rescue') {
    const tail = missed.length > 0 ? `可再补一处细节：${missed[0]}。` : '从判断到封缝报警，全程没有多余动作。';
    return `用时 ${m.elapsedSec} 秒等到救援（剩余血氧 ${m.finalOxygen}%）。在无法安全撤离时没有硬冲，关门封缝、报警并在阳台示意位置。${tail}`;
  }
  const highlights: string[] = [];
  if (m.called119 && m.call119Quality === 'precise') highlights.push('报清了位置');
  if (m.roommateWoken) highlights.push(m.roommatePersuadedCount > 0 ? '叫醒并稳住了惊慌室友' : '带上了下铺室友');
  if (m.roommateTasksCompleted > 0) highlights.push(`与 AI 舍友协作完成 ${m.roommateTasksCompleted} 项分工`);
  if (m.firesExtinguished > 0) highlights.push(m.breakerCut ? '趁火小先断电再扑灭' : '趁火小扑灭了阻路火');
  if (m.neighborWarned) highlights.push('提醒了 403 邻居');
  const hlText = highlights.length > 0 ? `途中${highlights.join('、')}，` : '';
  const tail =
    missed.length > 0
      ? `最该补上的一步：${missed[0]}。`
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

  const cleanUrl =
    typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const urlSuffix = cleanUrl ? ` 在线试玩：${cleanUrl}` : '';
  const shareText = `刚做完《3 分钟宿舍火场逃生 3D》【${cfg.name}】演练：${outcome}。记住几条能保命的细节：先报警讲清位置、开门前手背试门把手、低姿不坐电梯、小火快灭大火快逃。你也来试一次${urlSuffix} ${COMPETITION_HASHTAG}`;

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
