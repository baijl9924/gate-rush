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
      { id: 'obj_test402', label: '按 T 手背测 402 门温判断火情！', done: false, critical: true },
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

  const alarmPulled = state.decisions.some((d) => d.id === 'manual_alarm');
  return [
    { id: 'obj_roommate', label: '叫醒 402 熟睡室友 (F)', done: state.roommateWoken },
    { id: 'obj_towel', label: '洗手台浸湿毛巾防毒烟 (F)', done: state.player.hasWetTowel },
    { id: 'obj_test402', label: '按 T 测 402 门温并低姿(C)出廊', done: dormTested && Boolean(dormDoor?.isOpen || state.closedDoorBehind) },
    { id: 'obj_ext', label: '拉火警 / 持干粉扑灭阻路初火 (Space)', done: state.firesExtinguished > 0 || alarmPulled },
    { id: 'obj_exit', label: '避开电梯与高温门，冲入绿色安全楼梯', done: state.survived, critical: true },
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

  // 科学严谨的 0–100 火场安全规范评分体系
  let score = state.survived ? 62 : 20;
  if (state.roommateWoken) score += 7;
  if (state.player.hasWetTowel) score += 7;
  if (state.doorsTestedCount > 0) score += 8;
  if (state.closedDoorBehind) score += 6;
  if (state.hotDoorsAvoided > 0) score += 6;
  if (crouchRatioPct >= 55) score += 8;
  else if (crouchRatioPct >= 30) score += 4;
  if (alarmPulled) score += 4;
  if (state.firesExtinguished > 0) score += 6;
  if (doorSealed && state.called119) score += 12;

  score -= state.backdraftTriggered * 28;
  score -= state.elevatorTrapped * 24;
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

export function buildCoachingSummary(m: EscapeMetrics): string {
  if (m.survived && m.fatalMistakes === 0 && m.survivalScore >= 90) {
    const extra = m.roommateWoken ? '不仅保全自己还叫醒了熟睡室友，' : '';
    return `耗时 ${m.elapsedSec}s 零致命失误脱险（剩余血氧 ${m.finalOxygen}%）！${extra}测温、湿巾、低姿与避险全部符合国家消防救援规范。`;
  }
  if (m.backdraftTriggered > 0) {
    return `高危复盘：你未测门温便推开了滚烫火门并触发轰燃！真实火场中请务必先用手背轻触门把与门板，发烫时立刻撤退改道或封门待援。`;
  }
  if (m.elevatorTrapped > 0) {
    return `高危复盘：你在火场按下了电梯！火灾极易引发断电困梯与电梯井浓烟倒灌，请牢记“顺着贴地绿色安全出口灯走疏散楼梯”。`;
  }
  if (!m.survived) {
    return `演练失败原因：${m.failReason ?? '浓烟窒息'}。火场致命第一杀手是有毒热烟——下次进走廊立刻按 C 弯腰低姿，并先浸湿毛巾捂口鼻！`;
  }
  if (m.crouchRatioPct < 45 && m.activeWinGoal !== 'shelter_rescue') {
    return `虽在 ${m.elapsedSec}s 成功逃生，但浓烟中低姿占比仅 ${m.crouchRatioPct}%！弯腰贴地可让视线避开顶部黑烟并减少 75% 毒气吸入。`;
  }
  return `在 ${m.elapsedSec}s 顺利脱险（生存规范分 ${m.survivalScore}/100）。记住每一条演练过的铁律：叫醒室友、测温、湿巾、低姿、随手关门、绝不坐电梯！`;
}

export function buildFullReport(state: SimState): FullEscapeReport {
  const metrics = computeMetrics(state);
  const titleRule = evaluateSurvivalTitle(metrics);
  const cfg = getScenarioConfig(state.scenarioId);
  const coachingSummary = buildCoachingSummary(metrics);

  const outcome = metrics.survived
    ? `${metrics.elapsedSec}s 成功脱险（生存分 ${metrics.survivalScore}/100）`
    : `演练遇险（${metrics.failReason}）`;

  const shareText = `我刚完成了《3 分钟宿舍火场逃生 3D》【${cfg.name}】实景演练：${outcome}，获评「${titleRule.title}」！宿舍起火一定要记牢：叫醒室友、先用手背测门温、湿毛巾低姿贴地、随手关门阻烟、严禁坐电梯！你也来盲测自己的火场生存率 ${COMPETITION_HASHTAG}`;

  return {
    metrics,
    titleRule,
    decisions: state.decisions,
    coachingSummary,
    shareText,
  };
}
