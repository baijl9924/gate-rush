import { describe, expect, it } from 'vitest';
import { FIXED_DT, GAME_DURATION_SEC, SIM_HZ } from '../../config/constants';
import { createInitialState, step } from '../engine';
import { nextRandom, nextRandomInt, nextRandomRange, normalizeSeed } from '../prng';
import type { LevelId, SimInput } from '../types';

function runScriptedMatch(levelId: LevelId, seed: number, totalSeconds: number) {
  let state = createInitialState({ levelId, seed, enableTutorial: levelId === 'regular' });
  const totalTicks = Math.round(totalSeconds * SIM_HZ);

  for (let t = 0; t < totalTicks; t++) {
    const inputs: SimInput[] = [];
    if (t === 60) inputs.push({ type: 'SET_SIGNAL', target: 'NS_GREEN' });
    if (t === 180) inputs.push({ type: 'ACTIVATE_TIDAL' });
    if (t === 380) inputs.push({ type: 'TRIGGER_BUS_PRIORITY' });
    if (t > 400 && t % 240 === 0) inputs.push({ type: 'TOGGLE_SIGNAL' });
    if (state.cat && state.cat.phase === 'sitting') inputs.push({ type: 'SHOO_CAT' });
    state = step(state, inputs, FIXED_DT);
  }
  return state;
}

describe('Seeded PRNG & Pure Determinism', () => {
  it('normalizes zero and negative seeds safely into positive uint32', () => {
    expect(normalizeSeed(0)).toBeGreaterThan(0);
    expect(normalizeSeed(-42)).toBeGreaterThan(0);
    expect(normalizeSeed(123.9)).toBe(123);
  });

  it('produces identical sequence from identical seed', () => {
    let a = normalizeSeed(2026);
    let b = normalizeSeed(2026);
    for (let i = 0; i < 30; i++) {
      const ra = nextRandom(a);
      const rb = nextRandom(b);
      expect(ra.value).toBe(rb.value);
      expect(ra.nextState).toBe(rb.nextState);
      a = ra.nextState;
      b = rb.nextState;
    }
  });

  it('produces values strictly within [0, 1)', () => {
    let s = normalizeSeed(999);
    for (let i = 0; i < 200; i++) {
      const r = nextRandom(s);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThan(1);
      s = r.nextState;
    }
  });

  it('nextRandomInt respects [min, max) bounds', () => {
    let s = normalizeSeed(777);
    for (let i = 0; i < 100; i++) {
      const r = nextRandomInt(s, 2, 7);
      expect(Number.isInteger(r.value)).toBe(true);
      expect(r.value).toBeGreaterThanOrEqual(2);
      expect(r.value).toBeLessThan(7);
      s = r.nextState;
    }
  });

  it('nextRandomRange respects [min, max) floating bounds', () => {
    let s = normalizeSeed(555);
    for (let i = 0; i < 100; i++) {
      const r = nextRandomRange(s, -18, 18);
      expect(r.value).toBeGreaterThanOrEqual(-18);
      expect(r.value).toBeLessThan(18);
      s = r.nextState;
    }
  });

  it('step() is a pure function that does not mutate previous state', () => {
    const initial = createInitialState({ levelId: 'regular', seed: 1001 });
    const snapshot = JSON.stringify(initial);
    const next = step(initial, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);

    expect(JSON.stringify(initial)).toBe(snapshot);
    expect(next).not.toBe(initial);
    expect(next.tick).toBe(1);
    expect(initial.tick).toBe(0);
  });

  it('same seed + same inputs yields bit-for-bit identical 180s result on Level 1', () => {
    const runA = runScriptedMatch('regular', 20260801, GAME_DURATION_SEC);
    const runB = runScriptedMatch('regular', 20260801, GAME_DURATION_SEC);
    expect(runA.finished).toBe(true);
    expect(runA).toEqual(runB);
  });

  it('same seed + same inputs yields bit-for-bit identical 180s result on Level 2 (rainy)', () => {
    const runA = runScriptedMatch('rainy', 20260802, GAME_DURATION_SEC);
    const runB = runScriptedMatch('rainy', 20260802, GAME_DURATION_SEC);
    expect(runA.finished).toBe(true);
    expect(runA).toEqual(runB);
  });

  it('same seed + same inputs yields bit-for-bit identical 180s result on Level 3 (holiday)', () => {
    const runA = runScriptedMatch('holiday', 20260803, GAME_DURATION_SEC);
    const runB = runScriptedMatch('holiday', 20260803, GAME_DURATION_SEC);
    expect(runA.finished).toBe(true);
    expect(runA).toEqual(runB);
  });

  it('different seeds diverge in entity spawns and rngState', () => {
    const runA = runScriptedMatch('regular', 10001, 45);
    const runB = runScriptedMatch('regular', 99999, 45);
    expect(runA.rngState).not.toBe(runB.rngState);
    expect(runA.entities).not.toEqual(runB.entities);
  });

  it('step() returns identical finished state once match has ended', () => {
    const endState = runScriptedMatch('regular', 20260801, GAME_DURATION_SEC);
    expect(endState.finished).toBe(true);
    const afterEnd = step(endState, [{ type: 'TOGGLE_SIGNAL' }], FIXED_DT);
    expect(afterEnd).toBe(endState);
  });
});
