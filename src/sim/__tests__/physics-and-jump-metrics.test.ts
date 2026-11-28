import { describe, expect, it } from 'vitest';
import {
  FIXED_DT,
  MAX_LEAN_RAD,
  NITRO_MAX,
  PLAYER_MAX_X,
  PLAYER_MIN_X,
} from '../../config/constants';
import { LevelId } from '../../config/levels';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { ENTITY_SPECS } from '../spawner';
import { SimState } from '../types';

function emptyBusState(levelId: LevelId = 'greenbus'): SimState {
  return { ...createInitialState(levelId, 20260801), entities: [], nextWaveZ: 9999 };
}

describe('Measured Jump Physics, Banking & Overclock Dynamics', () => {
  it('measured pulse-jump apex cleanly clears EVERY jumpable cyber hazard height', () => {
    let s = emptyBusState('greenbus');
    let maxY = 0;
    let airtimeTicks = 0;
    let sawJump = false;
    let sawLand = false;

    for (let i = 0; i < 90; i++) {
      s = step(s, { ...EMPTY_INPUT, jumpPressed: i === 2 }, FIXED_DT);
      if (s.events.some((e) => e.type === 'jump')) sawJump = true;
      if (s.events.some((e) => e.type === 'land')) sawLand = true;
      if (s.player.y > 0) {
        airtimeTicks += 1;
        if (s.player.y > maxY) maxY = s.player.y;
      }
    }

    expect(sawJump).toBe(true);
    expect(sawLand).toBe(true);
    expect(airtimeTicks * FIXED_DT).toBeGreaterThan(0.55);
    expect(airtimeTicks * FIXED_DT).toBeLessThan(0.95);

    const jumpableSpecs = Object.values(ENTITY_SPECS).filter((spec) => spec.jumpable);
    expect(jumpableSpecs.length).toBeGreaterThanOrEqual(4);
    for (const spec of jumpableSpecs) {
      expect(maxY).toBeGreaterThan(spec.height + 0.6);
    }
  });

  it('jump input buffer triggers jump immediately upon landing when pressed early', () => {
    let s = emptyBusState('greenbus');
    s = step(s, { ...EMPTY_INPUT, jumpPressed: true }, FIXED_DT);
    let secondJump = false;
    let landedOnce = false;

    for (let i = 0; i < 100; i++) {
      const pressBuffer = s.player.y > 0 && s.player.y < 0.7 && s.player.vy < 0 && !landedOnce;
      s = step(s, { ...EMPTY_INPUT, jumpPressed: pressBuffer }, FIXED_DT);
      if (s.events.some((e) => e.type === 'land')) landedOnce = true;
      if (landedOnce && s.events.some((e) => e.type === 'jump')) {
        secondJump = true;
        break;
      }
    }
    expect(secondJump).toBe(true);
  });

  it('steering clamps strictly inside fiber bus bounds [PLAYER_MIN_X, PLAYER_MAX_X]', () => {
    let leftState = emptyBusState('greenbus');
    let rightState = emptyBusState('greenbus');

    for (let i = 0; i < 180; i++) {
      leftState = step(leftState, { ...EMPTY_INPUT, steer: -1 }, FIXED_DT);
      rightState = step(rightState, { ...EMPTY_INPUT, steer: 1 }, FIXED_DT);
      expect(leftState.player.x).toBeGreaterThanOrEqual(PLAYER_MIN_X);
      expect(rightState.player.x).toBeLessThanOrEqual(PLAYER_MAX_X);
    }
    expect(leftState.player.x).toBeCloseTo(PLAYER_MIN_X, 2);
    expect(rightState.player.x).toBeCloseTo(PLAYER_MAX_X, 2);
  });

  it('steering banks shuttle leanAngle naturally within MAX_LEAN_RAD', () => {
    let s = emptyBusState('greenbus');
    for (let i = 0; i < 25; i++) {
      s = step(s, { ...EMPTY_INPUT, steer: 1 }, FIXED_DT);
    }
    expect(s.player.leanAngle).toBeLessThan(-0.08);
    expect(Math.abs(s.player.leanAngle)).toBeLessThanOrEqual(MAX_LEAN_RAD + 1e-6);
  });

  it('cyberstorm sector has slightly driftier lateral grip than greenbus sector', () => {
    let green = emptyBusState('greenbus');
    let storm = emptyBusState('cyberstorm');
    for (let i = 0; i < 5; i++) {
      green = step(green, { ...EMPTY_INPUT, steer: 1 }, FIXED_DT);
      storm = step(storm, { ...EMPTY_INPUT, steer: 1 }, FIXED_DT);
    }
    expect(green.player.vx).toBeGreaterThan(storm.player.vx);
  });

  it('overclock boost raises top speed significantly and drains overclock meter cleanly', () => {
    let normal = emptyBusState('greenbus');
    let boosted = emptyBusState('greenbus');
    boosted.player = { ...boosted.player, nitro: NITRO_MAX };

    for (let i = 0; i < 90; i++) {
      normal = step(normal, EMPTY_INPUT, FIXED_DT);
      boosted = step(boosted, { ...EMPTY_INPUT, boostHeld: true }, FIXED_DT);
    }

    expect(boosted.player.speed).toBeGreaterThan(normal.player.speed + 10);
    expect(boosted.player.nitro).toBeLessThan(NITRO_MAX);
  });

  it('cannot ignite overclock below minimum threshold and passively recharges slowly', () => {
    let s = emptyBusState('greenbus');
    s.player = { ...s.player, nitro: 5 };
    s = step(s, { ...EMPTY_INPUT, boostHeld: true }, FIXED_DT);
    expect(s.player.boosting).toBe(false);
    expect(s.player.nitro).toBeGreaterThan(5);
  });

  it('braking gently reduces cruising speed without ever going negative', () => {
    let s = emptyBusState('greenbus');
    for (let i = 0; i < 90; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    const cruiseSpeed = s.player.speed;
    for (let i = 0; i < 60; i++) {
      s = step(s, { ...EMPTY_INPUT, brakeHeld: true }, FIXED_DT);
    }
    expect(s.player.speed).toBeLessThan(cruiseSpeed - 5);
    expect(s.player.speed).toBeGreaterThan(10);
  });
});
