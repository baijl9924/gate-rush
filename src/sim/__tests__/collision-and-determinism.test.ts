import { describe, expect, it } from 'vitest';
import { FIXED_DT, PLAYER_RADIUS } from '../../config/constants';
import { DORM_FLOOR_WALLS } from '../../config/scenarios';
import { resolvePlayerMovement } from '../collision';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { nextRandom, nextRandomInt, nextRandomRange, normalizeSeed } from '../prng';

describe('PRNG, Determinism & Architectural Wall/Door Collision', () => {
  it('normalizeSeed produces non-zero uint32 seeds', () => {
    expect(normalizeSeed(0)).toBeGreaterThan(0);
    expect(normalizeSeed(-9)).toBeGreaterThan(0);
    expect(normalizeSeed(20261191)).toBe(20261191);
  });

  it('nextRandom, nextRandomInt and nextRandomRange are strictly deterministic', () => {
    let a = normalizeSeed(119);
    let b = normalizeSeed(119);
    for (let i = 0; i < 30; i++) {
      const ra = nextRandom(a);
      const rb = nextRandom(b);
      expect(ra.value).toBe(rb.value);
      a = ra.nextState;
      b = rb.nextState;
    }
    expect(nextRandomInt(a, 0, 5).value).toBeLessThan(5);
    const rRange = nextRandomRange(a, 1.0, 2.5);
    expect(rRange.value).toBeGreaterThanOrEqual(1.0);
    expect(rRange.value).toBeLessThanOrEqual(2.5);
  });

  it('step() is a pure function that never mutates previous SimState', () => {
    const s0 = createInitialState('corridor_escape');
    const origZ = s0.player.z;
    const s1 = step(s0, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    expect(s0.player.z).toBe(origZ);
    expect(s0.tick).toBe(0);
    expect(s1.tick).toBe(1);
    expect(s1.player.z).toBeLessThan(origZ);
  });

  it('same seed + same inputs yield bit-for-bit identical simulation state', () => {
    let a = createInitialState('corridor_escape', 1192026);
    let b = createInitialState('corridor_escape', 1192026);
    for (let i = 0; i < 300; i++) {
      const inp = {
        ...EMPTY_INPUT,
        forward: i < 120 ? 1 : 0,
        strafe: i >= 120 && i < 200 ? 1 : 0,
        crouchTogglePressed: i === 20,
        turnYaw: i % 40 === 0 ? 0.1 : 0,
      };
      a = step(a, inp, FIXED_DT);
      b = step(b, inp, FIXED_DT);
    }
    expect(a.player.x).toBe(b.player.x);
    expect(a.player.z).toBe(b.player.z);
    expect(a.player.oxygen).toBe(b.player.oxygen);
    expect(a.smokeCeilingY).toBe(b.smokeCeilingY);
  });

  it('closed Dorm 402 door blocks walking straight into the corridor until opened', () => {
    let s = createInitialState('corridor_escape');
    for (let i = 0; i < 240; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    // 门中心在 z=2.2，未开门前玩家必定被阻挡在 z >= 2.2 + 0.16 + radius - eps
    expect(s.player.z).toBeGreaterThan(2.55);
  });

  it('opening Dorm 402 door allows walking smoothly into the corridor', () => {
    let s = createInitialState('corridor_escape');
    // 走到门前
    for (let i = 0; i < 100; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    // 按 T 试门温，再按 F 打开
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 90; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    expect(s.player.z).toBeLessThan(1.5);
  });

  it('player NEVER clips through west/east dorm room walls or corridor north wall', () => {
    let s = createInitialState('corridor_escape');
    // 室内一直向东走（贴靠拓宽后的 402 东墙 X=5.2 与家具）
    for (let i = 0; i < 180; i++) {
      s = step(s, { ...EMPTY_INPUT, strafe: 1 }, FIXED_DT);
    }
    expect(s.player.x).toBeLessThanOrEqual(5.2 - PLAYER_RADIUS + 0.05);

    // 走廊一直向北走（贴靠走廊北墙 Z=-2.4）
    const northPush = resolvePlayerMovement(6.0, -2.35, PLAYER_RADIUS, s.doors, DORM_FLOOR_WALLS);
    expect(northPush.z).toBeGreaterThanOrEqual(-2.4 + PLAYER_RADIUS - 0.05);
  });

  it('player cannot walk through closed elevator shaft doors', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 0, z: 0, yaw: 0 };
    for (let i = 0; i < 180; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    expect(s.player.z).toBeGreaterThan(-2.3);
  });

  it('pitch clamps cleanly within comfortable human neck limits', () => {
    let s = createInitialState('corridor_escape');
    for (let i = 0; i < 60; i++) {
      s = step(s, { ...EMPTY_INPUT, turnPitch: 0.2 }, FIXED_DT);
    }
    expect(s.player.pitch).toBeLessThanOrEqual(0.75);
    for (let i = 0; i < 120; i++) {
      s = step(s, { ...EMPTY_INPUT, turnPitch: -0.2 }, FIXED_DT);
    }
    expect(s.player.pitch).toBeGreaterThanOrEqual(-0.8);
  });
});
