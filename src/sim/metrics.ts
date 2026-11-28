import { CLOCK_SPAN_MINUTES, CLOCK_START_MINUTES, GAME_DURATION_SEC } from '../config/constants';
import { evaluateTitle, type TitleRule } from '../config/titles';
import type { ReportMetrics, SimState } from './types';

/**
 * 将当前游戏已进行秒数格式化为 07:40 ~ 08:00 校园早八时钟。
 */
export function formatCampusClock(elapsedSec: number): string {
  const ratio = Math.max(0, Math.min(1, elapsedSec / GAME_DURATION_SEC));
  const totalGameSeconds = Math.floor(ratio * CLOCK_SPAN_MINUTES * 60);
  const startTotalSeconds = CLOCK_START_MINUTES * 60;
  const currentSeconds = startTotalSeconds + totalGameSeconds;
  const hours = Math.floor(currentSeconds / 3600);
  const minutes = Math.floor((currentSeconds % 3600) / 60);
  const secs = currentSeconds % 60;
  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/**
 * 汇总结算《南门交通体检单》所需的全部指标。
 */
export function buildReportMetrics(state: SimState): ReportMetrics {
  const m = state.metrics;

  // 若游戏结束时仍有未通过路口的等待学生/电动车，也计入迟到统计
  let lingeringLate = 0;
  let lingeringWaitSum = 0;
  let lingeringCount = 0;

  if (state.finished) {
    for (const e of state.entities) {
      if ((e.kind === 'student' || e.kind === 'ebike') && !e.hasPassedStopLine) {
        lingeringLate++;
        lingeringWaitSum += e.waitTime;
        lingeringCount++;
      }
    }
  }

  const totalCompleted = m.completedCount + lingeringCount;
  const avgWaitSec =
    totalCompleted > 0 ? Number(((m.totalWaitSec + lingeringWaitSum) / totalCompleted).toFixed(1)) : 0;

  const busOnTimeRate =
    m.busesPassed > 0 ? Math.round((m.busesOnTime / m.busesPassed) * 100) : 100;

  return {
    ...m,
    lateCommuters: m.lateCommuters + lingeringLate,
    avgWaitSec,
    busOnTimeRate,
    levelId: state.levelId,
    seed: state.seed,
  };
}

export function buildFullReport(state: SimState): {
  metrics: ReportMetrics;
  titleRule: TitleRule;
  diagnosis: string;
} {
  const metrics = buildReportMetrics(state);
  const titleRule = evaluateTitle(metrics);
  return {
    metrics,
    titleRule,
    diagnosis: titleRule.diagnosis(metrics),
  };
}
