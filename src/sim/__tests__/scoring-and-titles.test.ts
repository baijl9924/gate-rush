import { describe, expect, it } from 'vitest';
import { COMPETITION_HASHTAG, FIXED_DT } from '../../config/constants';
import { SCENARIOS } from '../../config/scenarios';
import { evaluateSurvivalTitle, SURVIVAL_TITLES } from '../../config/titles';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { buildFullReport, computeObjectives, formatEscapeClock } from '../metrics';
import { EscapeMetrics } from '../types';

function baseMetrics(overrides: Partial<EscapeMetrics> = {}): EscapeMetrics {
  return {
    scenarioId: 'corridor_escape',
    seed: 20261191,
    activeWinGoal: 'reach_exit',
    mysteryVariant: null,
    survived: true,
    failReason: null,
    elapsedSec: 54.2,
    remainingSec: 125.8,
    survivalScore: 84,
    finalOxygen: 86,
    finalHealth: 100,
    crouchRatioPct: 78,
    usedWetTowel: true,
    roommateWoken: true,
    neighborWarned: false,
    breakerCut: false,
    waterShocked: 0,
    closedDoorBehind: true,
    doorsTestedCount: 2,
    hotDoorsAvoided: 0,
    backdraftTriggered: 0,
    elevatorTrapped: 0,
    alarmPulled: true,
    firesExtinguished: 0,
    doorSealed: false,
    called119: true,
    call119Quality: 'precise',
    call119AtSec: 12.0,
    futileFirefight: false,
    fireOutOfControl: false,
    checkpointRetries: 0,
    roommatePersuadedCount: 0,
    roommateTasksCompleted: 0,
    goodDecisions: 4,
    fatalMistakes: 0,
    ...overrides,
  };
}

describe('Survival Scoring, Titles, Scenarios Integrity, Objectives & Mystery Drill', () => {
  it('formatEscapeClock formats mm:ss countdown cleanly', () => {
    expect(formatEscapeClock(180)).toBe('03:00');
    expect(formatEscapeClock(65)).toBe('01:05');
    expect(formatEscapeClock(0)).toBe('00:00');
    expect(formatEscapeClock(-4)).toBe('00:00');
  });

  it('defines 4 distinct fire escape scenarios including mystery_drill with valid spawns and doors', () => {
    expect(SCENARIOS).toHaveLength(4);
    const ids = new Set(SCENARIOS.map((s) => s.id));
    expect(ids.size).toBe(4);
    for (const sc of SCENARIOS) {
      expect(sc.doors.length).toBeGreaterThanOrEqual(4);
      expect(sc.fires.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('Scenario 4 (mystery_drill) deterministically spans all 4 emergency variants and hides spoilers before testing 402 door', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const s = createInitialState('mystery_drill', seed * 7919);
      if (s.mysteryVariant) seen.add(s.mysteryVariant);
      // 同一 seed 严格复现同一局势
      const sDup = createInitialState('mystery_drill', seed * 7919);
      expect(sDup.mysteryVariant).toBe(s.mysteryVariant);
      expect(sDup.activeWinGoal).toBe(s.activeWinGoal);

      // 未测 402 门温前，任务清单绝不剧透该逃还是固守！
      const objs = computeObjectives(s);
      expect(objs.some((o) => o.id === 'obj_test402')).toBe(true);
      expect(objs.some((o) => o.id === 'obj_seal')).toBe(false);
    }
    expect(seen.has('east_fire')).toBe(true);
    expect(seen.has('hot_east_detour')).toBe(true);
    expect(seen.has('big_fire_west_clear')).toBe(true);
    expect(seen.has('dorm_shelter')).toBe(true);
  });

  it('defines at least 7 distinct survival titles', () => {
    expect(SURVIVAL_TITLES.length).toBeGreaterThanOrEqual(7);
    const ids = new Set(SURVIVAL_TITLES.map((t) => t.id));
    expect(ids.size).toBe(SURVIVAL_TITLES.length);
  });

  it('awards 火场冷静教科书 for zero-fatal-mistake 90+ score survival', () => {
    const t = evaluateSurvivalTitle(baseMetrics({ survivalScore: 95, fatalMistakes: 0 }));
    expect(t.id).toBe('textbook_commander');
  });

  it('awards 固守待援智多星 for proper Scenario 3 or Mystery shelter-in-place rescue', () => {
    const t = evaluateSurvivalTitle(
      baseMetrics({
        scenarioId: 'shelter_in_place',
        activeWinGoal: 'shelter_rescue',
        survivalScore: 86,
        doorSealed: true,
        called119: true,
      })
    );
    expect(t.id).toBe('shelter_strategist');
  });

  it('awards 干粉灭火先锋 when extinguishing corridor fire with zero fatal mistakes', () => {
    const t = evaluateSurvivalTitle(
      baseMetrics({ survivalScore: 85, firesExtinguished: 1, fatalMistakes: 0 })
    );
    expect(t.id).toBe('extinguisher_hero');
  });

  it('awards 惊险逃生幸存者 when surviving despite mistakes', () => {
    const t = evaluateSurvivalTitle(baseMetrics({ survivalScore: 62, fatalMistakes: 1 }));
    expect(t.id).toBe('narrow_survivor');
  });

  it('awards 盲目开门轰燃警示 on backdraft failure', () => {
    const t = evaluateSurvivalTitle(baseMetrics({ survived: false, backdraftTriggered: 1 }));
    expect(t.id).toBe('backdraft_warning');
  });

  it('awards 电梯陷阱警示者 on elevator trap failure', () => {
    const t = evaluateSurvivalTitle(baseMetrics({ survived: false, elevatorTrapped: 1 }));
    expect(t.id).toBe('elevator_warning');
  });

  it('awards 浓烟直立窒息警示 on standard smoke inhalation failure', () => {
    const t = evaluateSurvivalTitle(baseMetrics({ survived: false }));
    expect(t.id).toBe('smoke_inhalation');
  });

  it('buildFullReport produces complete report with coaching summary and competition hashtag', () => {
    let s = createInitialState('corridor_escape');
    s.roommateWoken = true;
    s.closedDoorBehind = true;
    s = step(s, { ...EMPTY_INPUT, call119: 'precise' }, FIXED_DT);
    s.player = { ...s.player, x: 24.7, z: -0.1, yaw: -Math.PI / 2, crouching: true, hasWetTowel: true };
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 240; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
      if (s.finished) break;
    }
    const report = buildFullReport(s);
    expect(report.metrics.survived).toBe(true);
    expect(report.metrics.survivalScore).toBeGreaterThanOrEqual(80);
    expect(report.telemetry.length).toBeGreaterThanOrEqual(2);
    expect(report.coachingSummary.length).toBeGreaterThan(15);
    expect(report.shareText).toContain(COMPETITION_HASHTAG);
  });

  it('timeout expiration cleanly ends simulation as fail_timeout', () => {
    let s = createInitialState('corridor_escape');
    s.remainingSec = 0.04;
    for (let i = 0; i < 10; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.finished).toBe(true);
    expect(s.survived).toBe(false);
    expect(s.failReason).toContain('火势全面蔓延');
  });
});
