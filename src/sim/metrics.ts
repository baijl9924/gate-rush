import { COMPETITION_HASHTAG } from '../config/constants';
import { getScenarioConfig } from '../config/scenarios';
import { evaluateSurvivalTitle } from '../config/titles';
import { EscapeMetrics, FullEscapeReport, SimState } from './types';

export function formatEscapeClock(remainingSec: number): string {
  const s = Math.max(0, remainingSec);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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
  let score = state.survived ? 68 : 22;
  if (state.player.hasWetTowel) score += 8;
  if (state.doorsTestedCount > 0) score += 8;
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
    survived: state.survived,
    failReason: state.failReason,
    elapsedSec: Number(state.elapsedSec.toFixed(1)),
    remainingSec: Number(Math.max(0, state.remainingSec).toFixed(1)),
    survivalScore,
    finalOxygen: Math.round(state.player.oxygen),
    finalHealth: Math.round(state.player.health),
    crouchRatioPct,
    usedWetTowel: state.player.hasWetTowel,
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
    return `耗时 ${m.elapsedSec}s 零致命失误脱险（剩余血氧 ${m.finalOxygen}%）！从测门温、湿毛巾到低姿撤离全部符合国家消防救援规范。`;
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
  if (m.crouchRatioPct < 45 && m.scenarioId !== 'shelter_in_place') {
    return `虽在 ${m.elapsedSec}s 成功逃生，但浓烟中低姿占比仅 ${m.crouchRatioPct}%！弯腰贴地可让视线避开顶部黑烟并减少 75% 毒气吸入。`;
  }
  return `在 ${m.elapsedSec}s 顺利脱险（生存规范分 ${m.survivalScore}/100）。记住每一条演练过的铁律：测温、湿巾、低姿、不坐电梯、封门待援。`;
}

export function buildFullReport(state: SimState): FullEscapeReport {
  const metrics = computeMetrics(state);
  const titleRule = evaluateSurvivalTitle(metrics);
  const cfg = getScenarioConfig(state.scenarioId);
  const coachingSummary = buildCoachingSummary(metrics);

  const outcome = metrics.survived
    ? `${metrics.elapsedSec}s 成功脱险（生存分 ${metrics.survivalScore}/100）`
    : `演练遇险（${metrics.failReason}）`;

  const shareText = `我刚完成了《3 分钟宿舍火场逃生 3D》【${cfg.name}】实景演练：${outcome}，获评「${titleRule.title}」！宿舍起火一定要记牢：先用手背测门温、湿毛巾低姿贴地、严禁坐电梯！你也来测测自己的火场生存率 ${COMPETITION_HASHTAG}`;

  return {
    metrics,
    titleRule,
    decisions: state.decisions,
    coachingSummary,
    shareText,
  };
}
