import { describe, expect, it } from 'vitest';
import { COMPETITION_HASHTAG, FIXED_DT } from '../../config/constants';
import { evaluateTitle, TITLE_RULES } from '../../config/titles';
import { computeAutopilotInput, createInitialState, step } from '../engine';
import { buildFullReport, formatTimeoutClock } from '../metrics';
import { MatchMetrics } from '../types';

function baseMetrics(overrides: Partial<MatchMetrics> = {}): MatchMetrics {
  return {
    levelId: 'greenbus',
    seed: 20260801,
    inference: { precision: 'fp16', batchSize: 4 },
    estimatedVramGb: 18.0,
    finishedOnTime: true,
    distanceMeters: 2200,
    targetDistance: 2200,
    elapsedSec: 72,
    remainingSec: 48,
    statusCodeText: 'HTTP 200 OK · 72.0s',
    score: 12400,
    topTokPerSec: 164,
    avgTokPerSec: 112,
    nearMisses: 6,
    maxCombo: 4,
    glitchCatsVaulted: 0,
    obstaclesVaulted: 2,
    crystalsCollected: 2,
    rootKeysCollected: 1,
    speculativeBoosts: 2,
    rateDashes: 1,
    crashes: 1,
    blockPenalties: 0,
    ...overrides,
  };
}

describe('Timeout Clock, Geek Benchmark Titles & Full Report Generation', () => {
  it('formatTimeoutClock formats TTL countdown cleanly', () => {
    expect(formatTimeoutClock(120)).toBe('T-2:00.0');
    expect(formatTimeoutClock(65.4)).toBe('T-1:05.4');
    expect(formatTimeoutClock(0)).toBe('T-0:00.0');
    expect(formatTimeoutClock(-5)).toBe('T-0:00.0');
  });

  it('defines at least 8 distinct humorous benchmark titles', () => {
    expect(TITLE_RULES.length).toBeGreaterThanOrEqual(8);
    const ids = new Set(TITLE_RULES.map((t) => t.id));
    expect(ids.size).toBe(TITLE_RULES.length);
  });

  it('awards 满血超频之神 for zero-crash fast near-miss run', () => {
    const r = evaluateTitle(baseMetrics({ crashes: 0, nearMisses: 12, remainingSec: 30 }));
    expect(r.id).toBe('gpu_god');
  });

  it('awards 贴墙零延迟架构师 for extreme near-misses / max combo', () => {
    const r = evaluateTitle(baseMetrics({ crashes: 1, nearMisses: 16, maxCombo: 9 }));
    expect(r.id).toBe('zero_latency_architect');
  });

  it('awards 死循环腾空终结者 when vaulting 2+ glitch cats on time', () => {
    const r = evaluateTitle(baseMetrics({ glitchCatsVaulted: 3, nearMisses: 5, crystalsCollected: 2 }));
    expect(r.id).toBe('loop_breaker');
  });

  it('awards 液冷超频永动机 when collecting 5+ crystals on time', () => {
    const r = evaluateTitle(baseMetrics({ crystalsCollected: 6, glitchCatsVaulted: 0 }));
    expect(r.id).toBe('cryo_overclocker');
  });

  it('awards 429 压哨绝杀王 when finishing with <= 15s left', () => {
    const r = evaluateTitle(baseMetrics({ remainingSec: 8, crystalsCollected: 2 }));
    expect(r.id).toBe('last_ms_200ok');
  });

  it('awards 蓝屏热重启常客 for 4+ crashes', () => {
    const r = evaluateTitle(baseMetrics({ crashes: 4, remainingSec: 25 }));
    expect(r.id).toBe('bsod_regular');
  });

  it('awards 504 Gateway Timeout 怨种 when TTL expires before output port', () => {
    const r = evaluateTitle(baseMetrics({ finishedOnTime: false, remainingSec: 0, crashes: 2 }));
    expect(r.id).toBe('timeout_504');
  });

  it('falls back to 全栈极速 Token 侠 for solid standard completion', () => {
    const r = evaluateTitle(baseMetrics());
    expect(r.id).toBe('fullstack_token');
  });

  it('buildFullReport produces complete benchmark report with diagnosis and competition hashtag', () => {
    let s = createInitialState('greenbus');
    while (!s.finished && s.tick < 8000) {
      s = step(s, computeAutopilotInput(s), FIXED_DT);
    }
    const report = buildFullReport(s);
    expect(report.titleRule.title.length).toBeGreaterThan(2);
    expect(report.diagnosis.length).toBeGreaterThan(10);
    expect(report.shareText).toContain(COMPETITION_HASHTAG);
    expect(report.metrics.distanceMeters).toBe(s.targetDistance);
    expect(report.metrics.statusCodeText).toContain('HTTP 200 OK');
  });
});
