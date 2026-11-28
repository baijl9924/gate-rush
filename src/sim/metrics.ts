import {
  COMPETITION_HASHTAG,
  DISPLAY_TOKS_SCALE,
  RACE_TIME_LIMIT_SEC,
} from '../config/constants';
import { getLevelConfig } from '../config/levels';
import { evaluateTitle } from '../config/titles';
import { FullReport, MatchMetrics, SimState } from './types';

export function formatTimeoutClock(remainingSec: number): string {
  const s = Math.max(0, Math.min(RACE_TIME_LIMIT_SEC, remainingSec));
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const tenths = Math.floor((s * 10) % 10);
  return `T-${mins}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function computeMetrics(state: SimState): MatchMetrics {
  const elapsed = Math.max(0.1, state.elapsedSec);
  const avgMps = state.player.z / elapsed;

  return {
    levelId: state.levelId,
    seed: state.seed,
    finishedOnTime: state.finishedOnTime,
    distanceMeters: Math.min(state.targetDistance, Math.round(state.player.z)),
    targetDistance: state.targetDistance,
    elapsedSec: Number(state.elapsedSec.toFixed(1)),
    remainingSec: Number(Math.max(0, state.remainingSec).toFixed(1)),
    statusCodeText: state.finishedOnTime
      ? `HTTP 200 OK · ${state.elapsedSec.toFixed(1)}s`
      : 'HTTP 504 GATEWAY TIMEOUT',
    score: Math.round(state.score),
    topTokPerSec: Math.round(state.topSpeedMps * DISPLAY_TOKS_SCALE),
    avgTokPerSec: Math.round(avgMps * DISPLAY_TOKS_SCALE),
    nearMisses: state.nearMisses,
    maxCombo: state.player.maxCombo,
    glitchCatsVaulted: state.glitchCatsVaulted,
    obstaclesVaulted: state.obstaclesVaulted,
    crystalsCollected: state.crystalsCollected,
    rootKeysCollected: state.rootKeysCollected,
    rateDashes: state.rateDashes,
    crashes: state.crashes,
    blockPenalties: state.blockPenalties,
  };
}

export function buildDiagnosis(m: MatchMetrics): string {
  if (m.finishedOnTime && m.crashes === 0 && m.nearMisses >= 10) {
    return `全程零堆栈异常，${m.nearMisses} 次极限贴墙擦肩拉满 ×${m.maxCombo} 共振连击，峰值算力飙到 ${m.topTokPerSec} TOK/S 优雅返回 200 OK！`;
  }
  if (!m.finishedOnTime) {
    const gap = Math.max(1, m.targetDistance - m.distanceMeters);
    return `距离 200 OK 量子输出端口仅差 ${gap}m 时触发了 HTTP 504 超时！多贴墙攒液冷超频、别忘跃过死循环全息电猫。`;
  }
  if (m.crashes >= 3) {
    return `虽然中途蓝屏热重启了 ${m.crashes} 次，但你硬靠吞下 ${m.crystalsCollected} 颗液冷晶体在 ${m.elapsedSec}s 成功把响应流送出芯片！`;
  }
  if (m.glitchCatsVaulted >= 2) {
    return `空中优雅跳过 ${m.glitchCatsVaulted} 只 while(true) 全息电猫，全程 ${m.nearMisses} 次极限贴墙，核心算力温度稳如泰山！`;
  }
  return `耗时 ${m.elapsedSec}s 稳定返回 HTTP 200 OK！峰值吞吐 ${m.topTokPerSec} TOK/S、最高共振 ×${m.maxCombo}，贴近防火墙掠过可解锁更高分。`;
}

export function buildFullReport(state: SimState): FullReport {
  const metrics = computeMetrics(state);
  const titleRule = evaluateTitle(metrics);
  const level = getLevelConfig(state.levelId);
  const diagnosis = buildDiagnosis(metrics);

  const statusText = metrics.finishedOnTime
    ? `${metrics.elapsedSec}s 冲出 200 OK 量子端口`
    : `差 ${Math.max(1, metrics.targetDistance - metrics.distanceMeters)}m 触发 HTTP 504 超时`;

  const shareText = `我在《光速 Token：算力突围 3D》【${level.name}】斩获称号「${titleRule.title}」——${statusText}！峰值 ${metrics.topTokPerSec} TOK/S、贴墙擦肩 ${metrics.nearMisses} 次、最高共振 ×${metrics.maxCombo}、压测分 ${metrics.score}！ ${COMPETITION_HASHTAG}`;

  return {
    metrics,
    titleRule,
    diagnosis,
    shareText,
  };
}
