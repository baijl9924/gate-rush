import { describe, expect, it } from 'vitest';
import { CONFLICT_BOX, FIXED_DT, GAME_DURATION_SEC, SIM_HZ, YELLOW_DURATION_SEC } from '../../config/constants';
import {
  computeConflictZone,
  doesSignalAllowEntry,
  getEffectiveLane,
  isEntityInConflictBox,
  isPositionInConflictBox,
} from '../conflict';
import { createInitialState, step } from '../engine';
import type { LaneId, LevelId, SimEntity, SimInput, SimState } from '../types';

function assertNoConflictViolation(state: SimState): void {
  let hasEW = false;
  let hasNS = false;
  for (const e of state.entities) {
    if (isEntityInConflictBox(e)) {
      if (e.axis === 'EW') hasEW = true;
      else hasNS = true;
    }
  }
  expect(hasEW && hasNS).toBe(false);
}

function assertNoLaneOverlap(state: SimState): void {
  const byLane = new Map<LaneId, SimEntity[]>();
  for (const e of state.entities) {
    const list = byLane.get(e.lane) ?? [];
    list.push(e);
    byLane.set(e.lane, list);
  }
  for (const [, list] of byLane) {
    list.sort((a, b) => a.pos - b.pos);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1];
      const curr = list[i];
      const minCenterDist = (prev.length + curr.length) / 2 - 0.05;
      expect(curr.pos - prev.pos).toBeGreaterThanOrEqual(minCenterDist);
    }
  }
}

describe('Conflict Zone Mutual Exclusion & Zero-Overlap Physics', () => {
  it('accurately identifies positions inside vs outside CONFLICT_BOX', () => {
    expect(isPositionInConflictBox('EW', 400, 44)).toBe(true);
    expect(isPositionInConflictBox('EW', CONFLICT_BOX.minX - 30, 44)).toBe(false);
    expect(isPositionInConflictBox('NS', 400, 16)).toBe(true);
    expect(isPositionInConflictBox('NS', CONFLICT_BOX.maxY + 20, 16)).toBe(false);
  });

  it('reverses NS lane direction and stopLine when reversePedestrianFlow is enabled', () => {
    const normal = getEffectiveLane('NS_PED', false);
    const reversed = getEffectiveLane('NS_PED', true);
    expect(normal.dir).toBe(-1);
    expect(normal.stopLine).toBeGreaterThan(CONFLICT_BOX.maxY);
    expect(reversed.dir).toBe(1);
    expect(reversed.stopLine).toBeLessThan(CONFLICT_BOX.minY);
  });

  it('does not reverse EW lanes when reversePedestrianFlow is enabled', () => {
    const normal = getEffectiveLane('EW_EB_CAR', false);
    const reversed = getEffectiveLane('EW_EB_CAR', true);
    expect(reversed).toEqual(normal);
  });

  it('switches from EW_GREEN to NS_GREEN through exact 2-second yellow phase', () => {
    let state = createInitialState({ levelId: 'regular', seed: 42 });
    expect(state.signal.phase).toBe('EW_GREEN');

    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    expect(state.signal.phase).toBe('EW_YELLOW');
    expect(state.signal.targetPhase).toBe('NS_GREEN');
    expect(state.signal.yellowRemaining).toBeCloseTo(YELLOW_DURATION_SEC - FIXED_DT, 4);

    // 运行 1.5 秒仍处于黄灯
    for (let i = 0; i < 45; i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.signal.phase).toBe('EW_YELLOW');

    // 再运行 0.6 秒切入 NS_GREEN
    for (let i = 0; i < 20; i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.signal.phase).toBe('NS_GREEN');
  });

  it('switches from NS_GREEN to EW_GREEN through 2-second yellow phase', () => {
    let state = createInitialState({ levelId: 'regular', seed: 43 });
    state = step(state, [{ type: 'SET_SIGNAL', target: 'ALL_RED' }], FIXED_DT);
    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    expect(state.signal.phase).toBe('NS_GREEN');

    state = step(state, [{ type: 'SET_SIGNAL', target: 'EW_GREEN' }], FIXED_DT);
    expect(state.signal.phase).toBe('NS_YELLOW');
    expect(state.signal.targetPhase).toBe('EW_GREEN');

    for (let i = 0; i < 65; i++) {
      state = step(state, [], FIXED_DT);
    }
    expect(state.signal.phase).toBe('EW_GREEN');
  });

  it('cancels EW_YELLOW back to EW_GREEN if player re-selects EW_GREEN', () => {
    let state = createInitialState({ levelId: 'regular', seed: 44 });
    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    expect(state.signal.phase).toBe('EW_YELLOW');
    state = step(state, [{ type: 'SET_SIGNAL', target: 'EW_GREEN' }], FIXED_DT);
    expect(state.signal.phase).toBe('EW_GREEN');
    expect(state.signal.yellowRemaining).toBe(0);
  });

  it('ALL_RED immediately stops both EW and NS entries', () => {
    let state = createInitialState({ levelId: 'regular', seed: 45 });
    state = step(state, [{ type: 'SET_SIGNAL', target: 'ALL_RED' }], FIXED_DT);
    expect(state.signal.phase).toBe('ALL_RED');
    const dummyEw = state.entities.find((e) => e.axis === 'EW')!;
    const dummyNs = state.entities.find((e) => e.axis === 'NS')!;
    expect(doesSignalAllowEntry(state.signal, dummyEw)).toBe(false);
    expect(doesSignalAllowEntry(state.signal, dummyNs)).toBe(false);
  });

  it('computeConflictZone reports NONE when box is empty and owner when occupied', () => {
    const initial = createInitialState({ levelId: 'regular', seed: 50 });
    expect(computeConflictZone(initial.entities).owner).toBe('NONE');

    const ewEntity = { ...initial.entities.find((e) => e.axis === 'EW')!, pos: 400 };
    expect(computeConflictZone([ewEntity]).owner).toBe('EW');

    const nsEntity = { ...initial.entities.find((e) => e.axis === 'NS')!, pos: 400 };
    expect(computeConflictZone([nsEntity]).owner).toBe('NS');
  });

  it('NEVER lets EW and NS occupy conflict zone simultaneously under rapid chaotic flipping (Level 1, 180s)', () => {
    let state = createInitialState({ levelId: 'regular', seed: 101, enableTutorial: false });
    const totalTicks = GAME_DURATION_SEC * SIM_HZ;
    for (let t = 0; t < totalTicks; t++) {
      const inputs: SimInput[] = [];
      if (t % 75 === 0) inputs.push({ type: 'TOGGLE_SIGNAL' });
      if (t % 300 === 120) inputs.push({ type: 'SET_SIGNAL', target: 'ALL_RED' });
      if (t % 300 === 160) inputs.push({ type: 'SET_SIGNAL', target: 'NS_GREEN' });
      if (t % 500 === 0) inputs.push({ type: 'TRIGGER_BUS_PRIORITY' });
      if (state.cat && state.cat.phase === 'sitting') inputs.push({ type: 'SHOO_CAT' });

      state = step(state, inputs, FIXED_DT);
      assertNoConflictViolation(state);
    }
  });

  it('NEVER lets EW and NS occupy conflict zone simultaneously on Level 2 (rainy, 180s)', () => {
    let state = createInitialState({ levelId: 'rainy', seed: 202, enableTutorial: false });
    for (let t = 0; t < GAME_DURATION_SEC * SIM_HZ; t++) {
      const inputs: SimInput[] = [];
      if (t % 110 === 0) inputs.push({ type: 'TOGGLE_SIGNAL' });
      if (t % 420 === 0) inputs.push({ type: 'ACTIVATE_TIDAL' });
      if (state.cat && state.cat.phase === 'sitting') inputs.push({ type: 'SHOO_CAT' });
      state = step(state, inputs, FIXED_DT);
      assertNoConflictViolation(state);
    }
  });

  it('NEVER lets EW and NS occupy conflict zone simultaneously on Level 3 (holiday reversed flow, 180s)', () => {
    let state = createInitialState({ levelId: 'holiday', seed: 303, enableTutorial: false });
    for (let t = 0; t < GAME_DURATION_SEC * SIM_HZ; t++) {
      const inputs: SimInput[] = [];
      if (t % 140 === 0) inputs.push({ type: 'TOGGLE_SIGNAL' });
      if (t % 360 === 0) inputs.push({ type: 'TRIGGER_BUS_PRIORITY' });
      if (state.cat && state.cat.phase === 'sitting') inputs.push({ type: 'SHOO_CAT' });
      state = step(state, inputs, FIXED_DT);
      assertNoConflictViolation(state);
    }
  });

  const levelCases: LevelId[] = ['regular', 'rainy', 'holiday'];
  for (const levelId of levelCases) {
    it(`NEVER allows any vehicles or pedestrians to overlap in the same lane (${levelId}, 180s)`, () => {
      let state = createInitialState({ levelId, seed: 500 + levelId.length, enableTutorial: false });
      for (let t = 0; t < GAME_DURATION_SEC * SIM_HZ; t++) {
        const inputs: SimInput[] = [];
        if (t % 150 === 0) inputs.push({ type: 'TOGGLE_SIGNAL' });
        if (t === 150 || t === 1800) inputs.push({ type: 'ACTIVATE_TIDAL' });
        if (state.cat && state.cat.phase === 'sitting' && t % 20 === 0) {
          inputs.push({ type: 'SHOO_CAT' });
        }
        state = step(state, inputs, FIXED_DT);
        assertNoLaneOverlap(state);
      }
    });
  }

  it('keeps stopped vehicles behind stopLine during red light', () => {
    let state = createInitialState({ levelId: 'regular', seed: 601, enableTutorial: false });
    // 立刻切到全红并运行 5 秒
    state = step(state, [{ type: 'SET_SIGNAL', target: 'ALL_RED' }], FIXED_DT);
    for (let i = 0; i < 150; i++) {
      state = step(state, [], FIXED_DT);
    }
    for (const e of state.entities) {
      expect(isEntityInConflictBox(e)).toBe(false);
    }
  });
});
