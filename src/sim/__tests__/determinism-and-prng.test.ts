import { describe, expect, it } from 'vitest';
import { FIXED_DT } from '../../config/constants';
import { LevelId } from '../../config/levels';
import { computeAutopilotInput, createInitialState, EMPTY_INPUT, step } from '../engine';
import { nextRandom, nextRandomInt, nextRandomRange, normalizeSeed } from '../prng';

describe('Seeded PRNG & Pure Simulation Determinism', () => {
  it('normalizeSeed coerces 0 and negative numbers to valid uint32 seeds', () => {
    expect(normalizeSeed(0)).toBeGreaterThan(0);
    expect(normalizeSeed(-42)).toBeGreaterThan(0);
    expect(normalizeSeed(20260801)).toBe(20260801);
  });

  it('nextRandom produces identical sequences in [0, 1) from same seed', () => {
    let a = normalizeSeed(123456);
    let b = normalizeSeed(123456);
    for (let i = 0; i < 40; i++) {
      const ra = nextRandom(a);
      const rb = nextRandom(b);
      expect(ra.value).toBe(rb.value);
      expect(ra.value).toBeGreaterThanOrEqual(0);
      expect(ra.value).toBeLessThan(1);
      a = ra.nextState;
      b = rb.nextState;
    }
  });

  it('nextRandomInt stays strictly inside [min, max)', () => {
    let s = normalizeSeed(7777);
    for (let i = 0; i < 100; i++) {
      const r = nextRandomInt(s, 0, 4);
      expect(r.value).toBeGreaterThanOrEqual(0);
      expect(r.value).toBeLessThan(4);
      expect(Number.isInteger(r.value)).toBe(true);
      s = r.nextState;
    }
  });

  it('nextRandomRange stays inside [min, max]', () => {
    let s = normalizeSeed(8888);
    for (let i = 0; i < 50; i++) {
      const r = nextRandomRange(s, -5.5, 5.5);
      expect(r.value).toBeGreaterThanOrEqual(-5.5);
      expect(r.value).toBeLessThanOrEqual(5.5);
      s = r.nextState;
    }
  });

  it('step() is a pure function that does not mutate previous SimState', () => {
    const s0 = createInitialState('greenbus', 20260801);
    const snapshotZ = s0.player.z;
    const snapshotCount = s0.entities.length;
    const s1 = step(s0, { steer: 1, jumpPressed: true, boostHeld: true, brakeHeld: false }, FIXED_DT);
    expect(s0.player.z).toBe(snapshotZ);
    expect(s0.entities.length).toBe(snapshotCount);
    expect(s0.tick).toBe(0);
    expect(s1.tick).toBe(1);
    expect(s1.player.z).toBeGreaterThan(snapshotZ);
  });

  const levels: LevelId[] = ['greenbus', 'cyberstorm', 'overheat'];
  for (const levelId of levels) {
    it(`produces bit-for-bit identical results on ${levelId} with same seed and inputs`, () => {
      let a = createInitialState(levelId, 20260999);
      let b = createInitialState(levelId, 20260999);
      for (let t = 0; t < 1800; t++) {
        const input = {
          steer: t % 90 < 30 ? -0.8 : t % 90 < 60 ? 0.8 : 0,
          jumpPressed: t % 120 === 10,
          boostHeld: t % 200 > 120,
          brakeHeld: false,
        };
        a = step(a, input, FIXED_DT);
        b = step(b, input, FIXED_DT);
      }
      expect(a.player.z).toBe(b.player.z);
      expect(a.player.x).toBe(b.player.x);
      expect(a.score).toBe(b.score);
      expect(a.rngState).toBe(b.rngState);
      expect(a.nearMisses).toBe(b.nearMisses);
      expect(a.crashes).toBe(b.crashes);
    });
  }

  it('different seeds produce distinct fiber bus entity layouts', () => {
    const a = createInitialState('greenbus', 1001);
    const b = createInitialState('greenbus', 2002);
    const sigA = a.entities.map((e) => `${e.kind}@${e.lane}:${Math.round(e.z)}`).join(',');
    const sigB = b.entities.map((e) => `${e.kind}@${e.lane}:${Math.round(e.z)}`).join(',');
    expect(sigA).not.toBe(sigB);
  });

  it('finished state freezes cleanly on subsequent step() calls', () => {
    let s = createInitialState('greenbus', 20260801);
    while (!s.finished && s.tick < 8000) {
      s = step(s, computeAutopilotInput(s), FIXED_DT);
    }
    expect(s.finished).toBe(true);
    const frozenScore = s.score;
    const frozenZ = s.player.z;
    const after = step(s, EMPTY_INPUT, FIXED_DT);
    expect(after.score).toBe(frozenScore);
    expect(after.player.z).toBe(frozenZ);
    expect(after.events).toHaveLength(0);
  });
});
