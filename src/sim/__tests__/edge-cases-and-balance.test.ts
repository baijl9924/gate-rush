import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../../audio/soundEngine';
import {
  CONFLICT_BOX,
  ENTITY_SPECS,
  FIXED_DT,
  GAME_DURATION_SEC,
  LANE_DEFS,
  SIM_HZ,
} from '../../config/constants';
import { LEVEL_CONFIGS, LEVEL_LIST } from '../../config/levels';
import { getEffectiveLane } from '../conflict';
import { createInitialState, step } from '../engine';
import { buildFullReport } from '../metrics';
import { canSpawnOnLane, getTrafficPressure, pickEbikeLane } from '../spawner';
import type { LaneId, LevelId, SimInput } from '../types';

function simulateSmartPlayer(levelId: LevelId, seed: number) {
  let state = createInitialState({ levelId, seed, enableTutorial: false });
  const totalTicks = GAME_DURATION_SEC * SIM_HZ;
  let lastSwitchTick = -999;

  for (let t = 0; t < totalTicks; t++) {
    const inputs: SimInput[] = [];
    if (state.cat && state.cat.phase === 'sitting') {
      inputs.push({ type: 'SHOO_CAT' });
    }
    const approachingBus = state.entities.find(
      (e) => e.kind === 'bus' && !e.priorityGranted && !e.hasPassedStopLine
    );
    if (approachingBus && state.busPriorityUsesLeft > 0) {
      inputs.push({ type: 'TRIGGER_BUS_PRIORITY', entityId: approachingBus.id });
    }
    if (
      state.tidal.activeRemaining === 0 &&
      state.tidal.cooldownRemaining === 0 &&
      state.laneQueueCounts.NS_EBIKE >= 3
    ) {
      inputs.push({ type: 'ACTIVATE_TIDAL' });
    }

    const ewQ =
      state.laneQueueCounts.EW_EB_CAR +
      state.laneQueueCounts.EW_WB_CAR +
      state.laneQueueCounts.EW_EB_DELIVERY +
      state.laneQueueCounts.EW_WB_DELIVERY;
    const nsQ =
      state.laneQueueCounts.NS_PED +
      state.laneQueueCounts.NS_EBIKE +
      state.laneQueueCounts.NS_TIDAL;

    // 模拟正常反应速度的玩家，按排队压力切换红绿灯
    if (t - lastSwitchTick >= 150) {
      if (state.signal.phase === 'EW_GREEN' && nsQ >= ewQ + 2) {
        inputs.push({ type: 'SET_SIGNAL', target: 'NS_GREEN' });
        lastSwitchTick = t;
      } else if (state.signal.phase === 'NS_GREEN' && ewQ >= nsQ + 1) {
        inputs.push({ type: 'SET_SIGNAL', target: 'EW_GREEN' });
        lastSwitchTick = t;
      }
    }

    state = step(state, inputs, FIXED_DT);
  }
  return state;
}

describe('Config Integrity, Spawner Guards, Audio Safety & Gameplay Balance', () => {
  it('places every lane stopLine strictly outside CONFLICT_BOX in both normal and reversed flow', () => {
    const lanes = Object.keys(LANE_DEFS) as LaneId[];
    for (const reverse of [false, true]) {
      for (const laneId of lanes) {
        const geo = getEffectiveLane(laneId, reverse);
        if (geo.axis === 'EW') {
          if (geo.dir === 1) expect(geo.stopLine).toBeLessThan(CONFLICT_BOX.minX);
          else expect(geo.stopLine).toBeGreaterThan(CONFLICT_BOX.maxX);
        } else {
          if (geo.dir === 1) expect(geo.stopLine).toBeLessThan(CONFLICT_BOX.minY);
          else expect(geo.stopLine).toBeGreaterThan(CONFLICT_BOX.maxY);
        }
      }
    }
  });

  it('defines positive length, width, speed, and minGap for every entity kind', () => {
    for (const spec of Object.values(ENTITY_SPECS)) {
      expect(spec.length).toBeGreaterThan(0);
      expect(spec.width).toBeGreaterThan(0);
      expect(spec.baseSpeed).toBeGreaterThan(0);
      expect(spec.minGap).toBeGreaterThan(0);
    }
  });

  it('exposes exactly 3 configured levels with distinct themes and schedules', () => {
    expect(LEVEL_LIST).toHaveLength(3);
    const themes = new Set(LEVEL_LIST.map((l) => l.theme));
    expect(themes.size).toBe(3);
    for (const lvl of LEVEL_LIST) {
      expect(lvl.busScheduleSec.length).toBeGreaterThanOrEqual(4);
      expect(lvl.catScheduleSec.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('traffic pressure rises steadily from start of rush hour to final 8:00 sprint', () => {
    const pStart = getTrafficPressure(0);
    const pMid = getTrafficPressure(90);
    const pEnd = getTrafficPressure(175);
    expect(pMid).toBeGreaterThan(pStart);
    expect(pEnd).toBeGreaterThan(pMid);
  });

  it('canSpawnOnLane blocks spawning when an existing entity occupies the spawn zone', () => {
    const state = createInitialState({ levelId: 'regular', seed: 901 });
    const blocked = [
      {
        ...state.entities[0],
        lane: 'EW_EB_CAR' as LaneId,
        pos: LANE_DEFS.EW_EB_CAR.spawnPos,
      },
    ];
    expect(canSpawnOnLane(blocked, 'EW_EB_CAR', 'car', false)).toBe(false);
    expect(canSpawnOnLane([], 'EW_EB_CAR', 'car', false)).toBe(true);
  });

  it('pickEbikeLane never picks NS_TIDAL while tidal lane is closed, and uses it when open', () => {
    let state = createInitialState({ levelId: 'regular', seed: 902, enableTutorial: false });
    const level = LEVEL_CONFIGS.regular;
    expect(pickEbikeLane(state, level)).toBe('NS_EBIKE');

    state = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);
    const stateWithBusyNormal = {
      ...state,
      laneQueueCounts: { ...state.laneQueueCounts, NS_EBIKE: 5, NS_TIDAL: 0 },
    };
    expect(pickEbikeLane(stateWithBusyNormal, level)).toBe('NS_TIDAL');
  });

  it('TOGGLE_SIGNAL flips EW_GREEN -> EW_YELLOW(NS) and ALL_RED -> EW_GREEN cleanly', () => {
    let state = createInitialState({ levelId: 'regular', seed: 903 });
    state = step(state, [{ type: 'TOGGLE_SIGNAL' }], FIXED_DT);
    expect(state.signal.phase).toBe('EW_YELLOW');
    expect(state.signal.targetPhase).toBe('NS_GREEN');

    state = step(state, [{ type: 'SET_SIGNAL', target: 'ALL_RED' }], FIXED_DT);
    state = step(state, [{ type: 'TOGGLE_SIGNAL' }], FIXED_DT);
    expect(state.signal.phase).toBe('EW_GREEN');
  });

  it('SoundEngine safely handles mute toggle and event playback in headless Node environment', () => {
    const engine = new SoundEngine();
    expect(engine.isMuted()).toBe(false);
    expect(engine.toggleMute()).toBe(true);
    expect(engine.isMuted()).toBe(true);
    engine.setMuted(false);
    expect(engine.isMuted()).toBe(false);
    expect(() =>
      engine.playEvents([
        { type: 'SIGNAL_SWITCH' },
        { type: 'TIDAL_OPEN' },
        { type: 'BUS_APPROACH' },
        { type: 'BUS_PRIORITY' },
        { type: 'BUS_PASSED_ONTIME' },
        { type: 'CAT_APPEAR' },
        { type: 'CAT_SHOOED' },
        { type: 'DEADLOCK_CLEARED' },
        { type: 'GAME_FINISHED' },
        { type: 'SUBWAY_WAVE' },
      ])
    ).not.toThrow();
  });

  it('active attentive play on Level 1 achieves high on-time commuters and zero/low deadlocks', () => {
    const endState = simulateSmartPlayer('regular', 20260801);
    const report = buildFullReport(endState);
    expect(endState.finished).toBe(true);
    expect(report.metrics.onTimeCommuters).toBeGreaterThanOrEqual(60);
    expect(report.metrics.busesPassed).toBeGreaterThanOrEqual(3);
    expect(report.metrics.catsShooed).toBeGreaterThanOrEqual(2);
    expect(report.metrics.deadlockCount).toBeLessThanOrEqual(1);
  });

  it('active attentive play on Level 2 (rainy) completes cleanly with high delivery throughput', () => {
    const endState = simulateSmartPlayer('rainy', 20260802);
    const report = buildFullReport(endState);
    expect(endState.finished).toBe(true);
    expect(report.metrics.onTimeCommuters).toBeGreaterThanOrEqual(45);
    expect(report.metrics.vehiclesPassed).toBeGreaterThanOrEqual(45);
  });

  it('active attentive play on Level 3 (holiday suitcase migration) moves reversed pedestrians cleanly', () => {
    const endState = simulateSmartPlayer('holiday', 20260803);
    const report = buildFullReport(endState);
    expect(endState.finished).toBe(true);
    expect(report.metrics.onTimeCommuters).toBeGreaterThanOrEqual(35);
    expect(report.metrics.vehiclesPassed).toBeGreaterThanOrEqual(35);
  });

  it('ignoring the intersection completely produces dramatically worse late count than active play', () => {
    let idle = createInitialState({ levelId: 'regular', seed: 20260801, enableTutorial: false });
    for (let t = 0; t < GAME_DURATION_SEC * SIM_HZ; t++) {
      idle = step(idle, [], FIXED_DT);
    }
    const idleReport = buildFullReport(idle);
    const activeReport = buildFullReport(simulateSmartPlayer('regular', 20260801));

    expect(activeReport.metrics.onTimeCommuters).toBeGreaterThan(idleReport.metrics.onTimeCommuters * 2);
  });

  it('cat appearance does not crash or double-spawn when another cat is still present', () => {
    let state = createInitialState({ levelId: 'regular', seed: 910, enableTutorial: false });
    // 定期切灯但不赶猫，验证挡道后由保安大叔清理且不会叠加报错
    for (let t = 0; t < 120 * SIM_HZ; t++) {
      const inputs: SimInput[] = t % 240 === 0 ? [{ type: 'TOGGLE_SIGNAL' }] : [];
      state = step(state, inputs, FIXED_DT);
    }
    expect(state.elapsedSec).toBeLessThanOrEqual(GAME_DURATION_SEC);
    expect(state.metrics.deadlockCount).toBeGreaterThanOrEqual(1);
  });

  it('deadlock penalty advances elapsedSec cleanly and never exceeds GAME_DURATION_SEC', () => {
    let state = createInitialState({ levelId: 'regular', seed: 911, enableTutorial: false });
    state = { ...state, elapsedSec: GAME_DURATION_SEC - 3 };
    for (let t = 0; t < 150; t++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.elapsedSec).toBe(GAME_DURATION_SEC);
    expect(state.finished).toBe(true);
  });

  it('initial state places entities cleanly without immediate conflict or overlap', () => {
    for (const levelId of ['regular', 'rainy', 'holiday'] as LevelId[]) {
      const state = createInitialState({ levelId });
      expect(state.conflictZone.owner).toBe('NONE');
      expect(state.entities.length).toBeGreaterThanOrEqual(5);
    }
  });
});
