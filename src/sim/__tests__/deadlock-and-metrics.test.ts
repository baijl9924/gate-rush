import { describe, expect, it } from 'vitest';
import {
  DEADLOCK_THRESHOLD_SEC,
  DEADLOCK_TIME_PENALTY_SEC,
  FIXED_DT,
  GAME_DURATION_SEC,
  SECURITY_UNCLE_ANIM_SEC,
} from '../../config/constants';
import { createInitialState, step } from '../engine';
import { buildFullReport, buildReportMetrics, formatCampusClock } from '../metrics';
import type { SimEntity, SimState } from '../types';

function makeDummyEntity(partial: Partial<SimEntity>): SimEntity {
  return {
    id: partial.id ?? 'test_1',
    kind: partial.kind ?? 'car',
    lane: partial.lane ?? 'EW_EB_CAR',
    axis: partial.axis ?? 'EW',
    dir: partial.dir ?? 1,
    pos: partial.pos ?? 340,
    lateralOffset: 0,
    speed: partial.speed ?? 0,
    maxSpeed: 120,
    length: partial.length ?? 44,
    width: partial.width ?? 24,
    minGap: 14,
    waitTime: partial.waitTime ?? 0,
    inConflict: partial.inConflict ?? true,
    hasPassedStopLine: partial.hasPassedStopLine ?? true,
    priorityGranted: false,
    colorVariant: 0,
    hasSuitcase: false,
    hasUmbrella: false,
    lateMarked: false,
  };
}

describe('Deadlock Detection, Security Uncle & Metrics Computation', () => {
  it('triggers Security Uncle after 5s of conflict-box stall behind a sitting cat and deducts 10s', () => {
    const base = createInitialState({ levelId: 'regular', seed: 801, enableTutorial: false });
    // 构造一辆车停在冲突区内，前方恰好有一只坐下的校园猫挡道
    const blockedCar = makeDummyEntity({
      id: 'car_stalled',
      lane: 'EW_EB_CAR',
      axis: 'EW',
      dir: 1,
      pos: 345,
      speed: 0,
      inConflict: true,
      hasPassedStopLine: true,
    });
    let state: SimState = {
      ...base,
      elapsedSec: 50,
      entities: [blockedCar],
      cat: {
        id: 'cat_block',
        lane: 'EW_EB_CAR',
        axis: 'EW',
        blockCoord: 395,
        x: 395,
        y: 442,
        startX: 380,
        startY: 548,
        targetX: 395,
        targetY: 442,
        phase: 'sitting',
        phaseTimer: 0,
      },
    };

    // 4.5 秒时还未触发死锁，但 deadlockTimer 正在累计
    for (let i = 0; i < Math.round(4.5 * 30); i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.metrics.deadlockCount).toBe(0);
    expect(state.deadlockTimer).toBeGreaterThan(4.0);

    // 超过 5.0 秒后立刻触发保安大叔出动 + 扣 10 秒游戏时间 + 赶走猫猫
    let sawDeadlockEvent = false;
    const elapsedBefore = state.elapsedSec;
    for (let i = 0; i < 30; i++) {
      state = step(state, [], FIXED_DT);
      if (state.events.some((e) => e.type === 'DEADLOCK_CLEARED')) {
        sawDeadlockEvent = true;
        break;
      }
    }

    expect(sawDeadlockEvent).toBe(true);
    expect(state.metrics.deadlockCount).toBe(1);
    expect(state.elapsedSec - elapsedBefore).toBeGreaterThanOrEqual(DEADLOCK_TIME_PENALTY_SEC - 0.1);
    expect(state.securityUncleTimer).toBeCloseTo(SECURITY_UNCLE_ANIM_SEC, 1);
    expect(state.deadlockTimer).toBe(0);
    expect(state.cat === null || state.cat.phase === 'fleeing').toBe(true);
  });

  it('recovers deadlock timer cleanly if player shoos the blocking cat before 5 seconds', () => {
    const base = createInitialState({ levelId: 'regular', seed: 802, enableTutorial: false });
    const blockedCar = makeDummyEntity({
      id: 'car_saved',
      lane: 'EW_EB_CAR',
      pos: 345,
      speed: 0,
      inConflict: true,
      hasPassedStopLine: true,
    });
    let state: SimState = {
      ...base,
      elapsedSec: 40,
      entities: [blockedCar],
      cat: {
        id: 'cat_saved',
        lane: 'EW_EB_CAR',
        axis: 'EW',
        blockCoord: 395,
        x: 395,
        y: 442,
        startX: 380,
        startY: 548,
        targetX: 395,
        targetY: 442,
        phase: 'sitting',
        phaseTimer: 0,
      },
    };

    for (let i = 0; i < 90; i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.deadlockTimer).toBeGreaterThan(2.5);

    // 第 3 秒及时赶走猫
    state = step(state, [{ type: 'SHOO_CAT' }], FIXED_DT);
    for (let i = 0; i < 90; i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.metrics.deadlockCount).toBe(0);
    expect(state.deadlockTimer).toBe(0);
  });

  it('triggers deadlock under dual-axis gridlock when player leaves ALL_RED on continuously', () => {
    let state = createInitialState({ levelId: 'regular', seed: 803, enableTutorial: false });
    state = step(state, [{ type: 'SET_SIGNAL', target: 'ALL_RED' }], FIXED_DT);

    // 放任全红堵死，45 秒内必然触发至少一次保安大叔出动且游戏不会中途崩溃
    for (let i = 0; i < 45 * 30; i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.metrics.deadlockCount).toBeGreaterThanOrEqual(1);
    expect(state.finished).toBe(false);
  });

  it('never ends early on multiple deadlocks and finishes cleanly at 180s with GAME_FINISHED', () => {
    let state = createInitialState({ levelId: 'regular', seed: 804, enableTutorial: false });
    let finishedEvents = 0;
    for (let i = 0; i < GAME_DURATION_SEC * 30 + 10; i++) {
      state = step(state, [], FIXED_DT);
      if (state.events.some((e) => e.type === 'GAME_FINISHED')) {
        finishedEvents++;
      }
      if (state.finished) break;
    }
    expect(state.finished).toBe(true);
    expect(state.elapsedSec).toBe(GAME_DURATION_SEC);
    expect(finishedEvents).toBe(1);
  });

  it('formats campus clock from 07:40:00 to 08:00:00 accurately', () => {
    expect(formatCampusClock(0)).toBe('07:40:00');
    expect(formatCampusClock(45)).toBe('07:45:00');
    expect(formatCampusClock(90)).toBe('07:50:00');
    expect(formatCampusClock(180)).toBe('08:00:00');
    expect(formatCampusClock(-10)).toBe('07:40:00');
    expect(formatCampusClock(999)).toBe('08:00:00');
  });

  it('calculates avgWaitSec and busOnTimeRate accurately in buildReportMetrics', () => {
    const base = createInitialState({ levelId: 'regular', seed: 805 });
    const mockState: SimState = {
      ...base,
      finished: true,
      entities: [],
      metrics: {
        onTimeCommuters: 82,
        lateCommuters: 5,
        totalWaitSec: 600,
        completedCount: 100,
        maxQueueLength: 7,
        deadlockCount: 0,
        busesPassed: 4,
        busesOnTime: 3,
        busPriorityUsed: 2,
        catsShooed: 2,
        vehiclesPassed: 40,
      },
    };

    const report = buildReportMetrics(mockState);
    expect(report.avgWaitSec).toBe(6.0);
    expect(report.busOnTimeRate).toBe(75);
    expect(report.onTimeCommuters).toBe(82);
    expect(report.lateCommuters).toBe(5);
    expect(report.maxQueueLength).toBe(7);
    expect(report.deadlockCount).toBe(0);
  });

  it('counts uncrossed waiting students/ebikes at 08:00 into lateCommuters and avgWaitSec', () => {
    const base = createInitialState({ levelId: 'regular', seed: 806 });
    const stuckStudent = makeDummyEntity({
      id: 'stu_stuck',
      kind: 'student',
      lane: 'NS_PED',
      axis: 'NS',
      dir: -1,
      pos: 620,
      length: 16,
      width: 16,
      waitTime: 14,
      inConflict: false,
      hasPassedStopLine: false,
    });
    const stuckCar = makeDummyEntity({
      id: 'car_stuck',
      kind: 'car',
      lane: 'EW_EB_CAR',
      axis: 'EW',
      dir: 1,
      pos: 180,
      waitTime: 10,
      inConflict: false,
      hasPassedStopLine: false,
    });
    const mockState: SimState = {
      ...base,
      finished: true,
      entities: [stuckStudent, stuckCar],
      metrics: {
        ...base.metrics,
        onTimeCommuters: 20,
        lateCommuters: 2,
        totalWaitSec: 86,
        completedCount: 19,
      },
    };

    const report = buildReportMetrics(mockState);
    // 只有学生/电动车计入 lateCommuters，机动车不计入迟到人数
    expect(report.lateCommuters).toBe(3);
    // (86 + 14) / (19 + 1) = 5.0
    expect(report.avgWaitSec).toBe(5.0);
  });

  it('returns 100% busOnTimeRate when zero buses passed (safe zero-division guard)', () => {
    const base = createInitialState({ levelId: 'regular', seed: 807 });
    const report = buildReportMetrics({ ...base, entities: [], finished: true });
    expect(report.busOnTimeRate).toBe(100);
    expect(report.avgWaitSec).toBe(0);
  });

  it('tracks maxQueueLength monotonically throughout a match', () => {
    let state = createInitialState({ levelId: 'regular', seed: 808, enableTutorial: false });
    let prevMax = 0;
    for (let i = 0; i < 600; i++) {
      state = step(state, [], FIXED_DT);
      expect(state.metrics.maxQueueLength).toBeGreaterThanOrEqual(prevMax);
      prevMax = state.metrics.maxQueueLength;
    }
    expect(state.metrics.maxQueueLength).toBeGreaterThan(0);
  });

  it('buildFullReport produces complete titleRule and diagnosis text for finished match', () => {
    let state = createInitialState({ levelId: 'regular', seed: 809, enableTutorial: false });
    for (let i = 0; i < GAME_DURATION_SEC * 30; i++) {
      const inputs = i % 160 === 0 ? [{ type: 'TOGGLE_SIGNAL' as const }] : [];
      state = step(state, inputs, FIXED_DT);
    }
    const full = buildFullReport(state);
    expect(full.metrics.onTimeCommuters + full.metrics.lateCommuters).toBeGreaterThan(20);
    expect(full.titleRule.title.length).toBeGreaterThan(0);
    expect(full.diagnosis.length).toBeGreaterThan(5);
  });

  it('respects DEADLOCK_THRESHOLD_SEC constant value of 5 seconds', () => {
    expect(DEADLOCK_THRESHOLD_SEC).toBe(5.0);
    expect(DEADLOCK_TIME_PENALTY_SEC).toBe(10.0);
  });
});
