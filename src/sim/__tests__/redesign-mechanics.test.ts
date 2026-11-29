import { describe, expect, it } from 'vitest';
import {
  EXTINGUISHER_MAX_AMMO,
  FIRE_CONTROL_LIMIT,
  FIXED_DT,
  LATE_PRESSURE_START_SEC,
  RESCUE_WAIT_DURATION_SEC,
  RESCUE_WAIT_VAGUE_SEC,
} from '../../config/constants';
import { buildQuizTsvRow, POST_QUIZ, PRE_QUIZ, QUIZ_TSV_HEADER } from '../../config/quiz';
import { evaluateSurvivalTitle } from '../../config/titles';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { buildMissedPoints, computeMetrics, computeObjectives, pickCurrentGuidance } from '../metrics';

describe('Redesign Teaching Mechanics: Anytime 119, Fire Escalation, Retreat-to-Seal, 4-Variant Mystery & Quiz', () => {
  it('allows calling 119 at any moment inside Dorm 402; precise location yields faster rescue and higher score than vague call', () => {
    const s0 = createInitialState('corridor_escape');
    const precise = step(s0, { ...EMPTY_INPUT, call119: 'precise' }, FIXED_DT);
    const vague = step(s0, { ...EMPTY_INPUT, call119: 'vague' }, FIXED_DT);

    expect(precise.called119).toBe(true);
    expect(precise.call119Quality).toBe('precise');
    expect(precise.rescueTimerSec).toBeCloseTo(RESCUE_WAIT_DURATION_SEC, 1);

    expect(vague.called119).toBe(true);
    expect(vague.call119Quality).toBe('vague');
    expect(vague.rescueTimerSec).toBeCloseTo(RESCUE_WAIT_VAGUE_SEC, 1);

    expect(computeMetrics(precise).survivalScore).toBeGreaterThan(computeMetrics(vague).survivalScore);
    expect(buildMissedPoints(vague, computeMetrics(vague)).some((m) => m.includes('楼栋'))).toBe(true);
    expect(buildMissedPoints(s0, computeMetrics(s0))[0]).toContain('119');
  });

  it('small electrical fire escalates over time into out-of-control fire where extinguisher becomes ineffective and penalizes futile firefighting', () => {
    let s = createInitialState('corridor_escape');
    expect(s.fires[0].outOfControl).toBe(false);
    expect(s.fires[0].intensity).toBeLessThan(FIRE_CONTROL_LIMIT);

    // 模拟 65 秒未断电且未扑救（玩家在室内低姿待命不至于中途窒息），火势自然增长突破可控阈值
    s.player = { ...s.player, crouching: true };
    let triggered = false;
    for (let i = 0; i < 60 * 65; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'fire_out_of_control')) triggered = true;
    }
    expect(triggered).toBe(true);
    expect(s.fires[0].outOfControl).toBe(true);

    // 拿着灭火器对着失控大火持续喷 2 秒：无法扑灭且记录恋战失误
    s.player = {
      ...s.player,
      x: 6.0,
      z: -0.1,
      yaw: -Math.PI / 2,
      hasExtinguisher: true,
      extinguisherAmmo: EXTINGUISHER_MAX_AMMO,
      oxygen: 100,
      health: 100,
    };
    for (let i = 0; i < 120; i++) {
      s = step(s, { ...EMPTY_INPUT, sprayHeld: true }, FIXED_DT);
    }
    expect(s.fires[0].intensity).toBeGreaterThanOrEqual(FIRE_CONTROL_LIMIT);
    expect(s.aimedFire?.outOfControl).toBe(true);
    expect(s.decisions.some((d) => d.id === 'futile_firefight')).toBe(true);
    expect(computeMetrics(s).futileFirefight).toBe(true);
  });

  it('retreating back into Dorm 402 from corridor lets player close and seal door for equal shelter-in-place survival', () => {
    let s = createInitialState('corridor_escape');
    s = step(s, { ...EMPTY_INPUT, call119: 'precise' }, FIXED_DT);
    s.player = { ...s.player, hasWetTowel: true };

    // 打开 402 门走出走廊
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.doors[0].isOpen).toBe(true);

    // 走到走廊 z = 1.0 触发 leftDormRoom
    s.player = { ...s.player, x: 0, z: 1.0, yaw: 0 };
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.leftDormRoom).toBe(true);

    // 决定退回 402 室内关门 → retreatedInside = true → 再按 F 用湿毛巾封堵门缝
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.doors[0].isOpen).toBe(false);
    expect(s.retreatedInside).toBe(true);

    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.doors[0].sealedWithWetTowel).toBe(true);
    expect(s.activeWinGoal).toBe('shelter_rescue');
  });

  it('water bucket after cutting breaker cools nearby fire instead of causing electric shock', () => {
    let s = createInitialState('corridor_escape');
    s.breakerCut = true;
    const before = s.fires[0].intensity;
    s.player = { ...s.player, x: 6.1, z: 0.2, yaw: Math.PI };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.waterShocked).toBe(0);
    expect(s.player.health).toBe(100);
    expect(s.fires[0].intensity).toBeLessThan(before);
    expect(s.decisions.some((d) => d.id === 'water_cool_after_cut')).toBe(true);
  });

  it('every mystery_drill variant has a verified survival path (4 variants)', () => {
    const foundSeeds = new Map<string, number>();
    for (let seed = 1; seed <= 80 && foundSeeds.size < 4; seed++) {
      const s = createInitialState('mystery_drill', seed * 1013);
      if (s.mysteryVariant && !foundSeeds.has(s.mysteryVariant)) {
        foundSeeds.set(s.mysteryVariant, seed * 1013);
      }
    }
    expect(foundSeeds.size).toBe(4);

    // 1. big_fire_west_clear: 西侧楼梯畅通且未发烫，直接走西侧楼梯获救并拿「大火快逃清醒派」称号
    let sBig = createInitialState('mystery_drill', foundSeeds.get('big_fire_west_clear')!);
    const west = sBig.doors.find((d) => d.role === 'west_exit')!;
    expect(west.isHot).toBe(false);
    expect(Boolean(west.blockedByClutter)).toBe(false);
    sBig.fires[0].outOfControl = true;
    sBig.player = { ...sBig.player, x: -13.9, z: -0.1, yaw: Math.PI / 2, crouching: true };
    sBig = step(sBig, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    sBig = step(sBig, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 240 && !sBig.finished; i++) {
      sBig = step(sBig, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
    }
    expect(sBig.survived).toBe(true);
    expect(evaluateSurvivalTitle(computeMetrics(sBig)).id).toBe('big_fire_runner');

    // 2. dorm_shelter: 402 门发烫，封门 + 报警 + 阳台窗获救
    let sSh = createInitialState('mystery_drill', foundSeeds.get('dorm_shelter')!);
    expect(sSh.doors[0].isHot).toBe(true);
    sSh = step(sSh, { ...EMPTY_INPUT, call119: 'precise' }, FIXED_DT);
    sSh.player = { ...sSh.player, x: 0, z: 3.4, yaw: 0, hasWetTowel: true };
    sSh = step(sSh, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    sSh = step(sSh, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    sSh.player = { ...sSh.player, x: 0, z: 8.2, yaw: Math.PI };
    sSh = step(sSh, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 60 * 16 && !sSh.finished; i++) {
      sSh = step(sSh, EMPTY_INPUT, FIXED_DT);
    }
    expect(sSh.survived).toBe(true);
  });

  it('applies progressive late smoke pressure after 150s instead of abrupt 180s cutoff', () => {
    let s = createInitialState('corridor_escape');
    expect(s.remainingSec).toBeGreaterThan(180);
    s.elapsedSec = LATE_PRESSURE_START_SEC + 1;
    s.player = { ...s.player, x: 0, z: 5.0, oxygen: 80 };
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.latePressureWarned).toBe(true);
    expect(s.events.some((e) => e.type === 'late_pressure')).toBe(true);
    expect(s.player.oxygen).toBeLessThan(80);
  });

  it('pre and post quizzes cover identical 5 knowledge points and export valid TSV rows', () => {
    expect(PRE_QUIZ).toHaveLength(5);
    expect(POST_QUIZ).toHaveLength(5);
    expect(PRE_QUIZ.map((q) => q.knowledge)).toEqual(POST_QUIZ.map((q) => q.knowledge));
    for (const q of [...PRE_QUIZ, ...POST_QUIZ]) {
      expect(q.answer).toBeGreaterThanOrEqual(0);
      expect(q.answer).toBeLessThan(q.options.length);
    }
    const row = buildQuizTsvRow(
      {
        pre: { score: 3, correct: [true, true, false, true, false], at: '2026-11-29T00:00:00Z' },
        post: { score: 5, correct: [true, true, true, true, true], at: '2026-11-29T00:05:00Z' },
      },
      { ending: 'HE 01', score: 92, survived: true, retries: 1, called119: true }
    );
    expect(row.split('\t')).toHaveLength(QUIZ_TSV_HEADER.split('\t').length);
    expect(row).toContain('3/5\t5/5');
  });

  it('live guidance adapts to corridor position and low O2 instead of getting stuck on skipped indoor roommate step', () => {
    const s = createInitialState('corridor_escape');
    // 玩家未叫室友就已走到走廊、低姿且未拨打 119
    s.leftDormRoom = true;
    s.player = { ...s.player, x: 4.0, z: 0.2, crouching: true, hasWetTowel: true, oxygen: 75 };
    const objs = computeObjectives(s);
    expect(objs.find((o) => o.id === 'obj_roommate')?.skipped).toBe(true);
    const g1 = pickCurrentGuidance(s, objs);
    expect(g1.text).toContain('119');
    expect(g1.text).not.toContain('室友');

    // 血氧跌至 9% 时优先给出紧急撤离提示
    s.player.oxygen = 9;
    const g2 = pickCurrentGuidance(s, objs);
    expect(g2.urgent).toBe(true);
    expect(g2.text).toContain('血氧告急');
  });
});
