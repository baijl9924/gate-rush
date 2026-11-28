import {
  COMPETITION_HASHTAG,
  DISPLAY_TOKS_SCALE,
  RACE_TIME_LIMIT_SEC,
} from '../config/constants';
import {
  BATCH_SPECS,
  estimateVramUsageGb,
  PRECISION_SPECS,
} from '../config/inferenceLab';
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
    inference: { ...state.inference },
    estimatedVramGb: estimateVramUsageGb(state.inference),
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
    speculativeBoosts: state.speculativeBoosts,
    rateDashes: state.rateDashes,
    crashes: state.crashes,
    blockPenalties: state.blockPenalties,
  };
}

/**
 * 结合玩家真实选择的量化精度（FP16/INT8/INT4）与 Batch Size，给出有深度的 LLM 推理架构复盘点评！
 */
export function buildDiagnosis(m: MatchMetrics): string {
  const pLabel = PRECISION_SPECS[m.inference.precision].label;
  const bLabel = BATCH_SPECS[m.inference.batchSize].label;
  const cfgTag = `${pLabel} + ${bLabel}（估算显存 ${m.estimatedVramGb}GB）`;

  if (m.finishedOnTime && m.crashes === 0 && m.nearMisses >= 10) {
    return `在 ${cfgTag} 下零 OOM 异常跑完，${m.crystalsCollected} 次命中 KV Cache、峰值 ${m.topTokPerSec} TOK/S 优雅返回 200 OK——完美平衡了吞吐与精度！`;
  }
  if (!m.finishedOnTime) {
    const gap = Math.max(1, m.targetDistance - m.distanceMeters);
    return `配置 ${cfgTag} 在距端口 ${gap}m 处触发 504 超时！真实部署中可尝试降为 INT4 量化减小显存压力，并多吃 KV Cache 晶体触发投机解码。`;
  }
  if (m.inference.batchSize === 8 && m.crashes >= 2) {
    return `你挑战了 ${cfgTag} 极限并发：总分被拉高，但触发 ${m.crashes} 次 OOM 显存碰撞——这正是真实 GPU 上“高 Batch 提升吞吐却挤压显存”的经典权衡！`;
  }
  if (m.inference.precision === 'int4') {
    return `凭 INT4 极致压缩体积（仅占 ${m.estimatedVramGb}GB 显存），你轻松钻过 ${m.nearMisses} 次 OOM 窄缝并飙到 ${m.topTokPerSec} TOK/S，亲身验证了 4-bit 量化的性价比！`;
  }
  return `在 ${cfgTag} 下耗时 ${m.elapsedSec}s 稳健返回 200 OK，峰值 ${m.topTokPerSec} TOK/S、KV Cache 命中 ${m.crystalsCollected} 次；试试切换 INT4 或 B=8 做一次 A/B 对比实验！`;
}

export function buildFullReport(state: SimState): FullReport {
  const metrics = computeMetrics(state);
  const titleRule = evaluateTitle(metrics);
  const level = getLevelConfig(state.levelId);
  const diagnosis = buildDiagnosis(metrics);

  const pLabel = PRECISION_SPECS[metrics.inference.precision].label;
  const statusText = metrics.finishedOnTime
    ? `${metrics.elapsedSec}s 跑通 HTTP 200 OK`
    : `差 ${Math.max(1, metrics.targetDistance - metrics.distanceMeters)}m 触发 504 超时`;

  const shareText = `我在《光速 Token：LLM 推理 3D 游乐场》用【${pLabel} · B=${metrics.inference.batchSize}】跑【${level.name}】，斩获「${titleRule.title}」——${statusText}！峰值 ${metrics.topTokPerSec} TOK/S、KV Cache 命中 ${metrics.crystalsCollected} 次、压测分 ${metrics.score}！ ${COMPETITION_HASHTAG}`;

  return {
    metrics,
    titleRule,
    diagnosis,
    shareText,
  };
}
