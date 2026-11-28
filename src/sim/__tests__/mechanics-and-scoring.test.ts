import { describe, expect, it } from 'vitest';
import {
  CRASH_TIME_PENALTY_SEC,
  FEVER_COMBO_THRESHOLD,
  FIXED_DT,
  LANE_CENTERS,
  NITRO_GAIN_CRYSTAL,
  RED_LIGHT_PENALTY_SEC,
  SCORE_GLITCH_VAULT,
  SCORE_RATE_DASH,
} from '../../config/constants';
import { LevelId } from '../../config/levels';
import { computeAutopilotInput, createInitialState, EMPTY_INPUT, step } from '../engine';
import { RoadEntity } from '../types';

function makeTestEntity(overrides: Partial<RoadEntity>): RoadEntity {
  return {
    id: 9001,
    kind: 'firewall',
    category: 'traffic',
    lane: 1,
    targetLane: 1,
    laneChangeTelegraph: 0,
    laneChangeProgress: 0,
    x: LANE_CENTERS[1],
    z: 20,
    speed: 12,
    width: 2.52,
    length: 9.2,
    height: 3.4,
    jumpable: false,
    colorIndex: 0,
    nearMissed: false,
    vaulted: false,
    consumed: false,
    smashed: false,
    smashVx: 0,
    smashVy: 0,
    ...overrides,
  };
}

describe('Core Token Rush Mechanics: Near-Miss, Overdrive, Vaulting, Pickups, Gates & Crashes', () => {
  it('triggers Near-Miss combo, overclock refill, and Overdrive at 5 consecutive near-misses', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[1], speed: 28, nitro: 10 };
    s.nextWaveZ = 9999;
    const blocks: RoadEntity[] = [];
    for (let i = 0; i < FEVER_COMBO_THRESHOLD; i++) {
      blocks.push(
        makeTestEntity({
          id: 500 + i,
          kind: 'memleak',
          width: 2.02,
          length: 4.5,
          x: LANE_CENTERS[1] + 2.05,
          z: 8 + i * 10,
          speed: 0,
        })
      );
    }
    s.entities = blocks;

    let feverTriggered = false;
    for (let i = 0; i < 160; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'fever_start')) feverTriggered = true;
    }

    expect(s.nearMisses).toBe(FEVER_COMBO_THRESHOLD);
    expect(s.player.maxCombo).toBe(FEVER_COMBO_THRESHOLD);
    expect(feverTriggered).toBe(true);
    expect(s.player.feverActive).toBe(true);
    expect(s.player.nitro).toBeGreaterThan(70);
  });

  it('vaulting cleanly over a while(true) Holographic Cat awards SCORE_GLITCH_VAULT and zero crash', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 24, y: 1.3, vy: 2 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 700,
        kind: 'glitchcat',
        category: 'hazard',
        x: LANE_CENTERS[1],
        z: 1.5,
        speed: 0,
        width: 1.18,
        length: 1.25,
        height: 0.65,
        jumpable: true,
      }),
    ];

    let vaulted = false;
    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'glitch_vault')) vaulted = true;
    }
    expect(vaulted).toBe(true);
    expect(s.glitchCatsVaulted).toBe(1);
    expect(s.crashes).toBe(0);
    expect(s.score).toBeGreaterThanOrEqual(SCORE_GLITCH_VAULT);
  });

  it('picking up Liquid-Cooling Crystal refills overclock and increments crystalsCollected', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 24, nitro: 20 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 701,
        kind: 'crystal',
        category: 'pickup',
        x: LANE_CENTERS[1],
        z: 2.0,
        speed: 0,
        width: 1.35,
        length: 1.35,
        height: 1.4,
      }),
    ];
    for (let i = 0; i < 12; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.crystalsCollected).toBe(1);
    expect(s.player.nitro).toBeGreaterThanOrEqual(20 + NITRO_GAIN_CRYSTAL - 1);
  });

  it('ROOT shield smashes through a Firewall monolith with zero crash and zero time penalty', () => {
    let s = createInitialState('greenbus');
    const remBefore = s.remainingSec;
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 26, shieldTimer: 4.0 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 702,
        kind: 'firewall',
        x: LANE_CENTERS[1],
        z: 5.5,
        speed: 0,
      }),
    ];

    let shieldSmashed = false;
    for (let i = 0; i < 20; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'shield_smash')) shieldSmashed = true;
    }
    expect(shieldSmashed).toBe(true);
    expect(s.crashes).toBe(0);
    expect(remBefore - s.remainingSec).toBeLessThan(1.0);
  });

  it('crashing into a Firewall without shield penalizes TTL, resets combo, and grants brief invulnerability', () => {
    let s = createInitialState('greenbus');
    const remBefore = s.remainingSec;
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 26, combo: 4, comboTimer: 3 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 703,
        kind: 'firewall',
        x: LANE_CENTERS[1],
        z: 5.5,
        speed: 0,
      }),
    ];

    for (let i = 0; i < 25; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.crashes).toBe(1);
    expect(s.player.combo).toBe(0);
    expect(s.player.invulnTimer).toBeGreaterThan(1.0);
    expect(remBefore - s.remainingSec).toBeGreaterThanOrEqual(CRASH_TIME_PENALTY_SEC);
  });

  it('dashing through a 429 WARN gantry awards rate_dash bonus', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, z: 458, speed: 26 };
    s.entities = [];
    s.nextWaveZ = 9999;
    s.gates = [
      {
        id: 1,
        z: 460,
        cycleOffset: 6.0,
        currentSignal: 'yellow',
        passed: false,
        openLaneOnRed: 0,
      },
    ];

    let sawRateDash = false;
    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'rate_dash')) sawRateDash = true;
    }
    expect(sawRateDash).toBe(true);
    expect(s.rateDashes).toBe(1);
    expect(s.score).toBeGreaterThanOrEqual(SCORE_RATE_DASH);
  });

  it('hitting a 503 BLOCK gantry outside proxy bypass lane incurs block_penalty', () => {
    let s = createInitialState('greenbus');
    const remBefore = s.remainingSec;
    s.player = { ...s.player, x: LANE_CENTERS[3], z: 458, speed: 26 };
    s.entities = [];
    s.nextWaveZ = 9999;
    s.gates = [
      {
        id: 1,
        z: 460,
        cycleOffset: 9.0,
        currentSignal: 'red',
        passed: false,
        openLaneOnRed: 0,
      },
    ];

    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.blockPenalties).toBe(1);
    expect(remBefore - s.remainingSec).toBeGreaterThanOrEqual(RED_LIGHT_PENALTY_SEC);
  });

  it('threading the cyan proxy bypass gap on 503 BLOCK avoids penalty', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[0], z: 458, speed: 26 };
    s.entities = [];
    s.nextWaveZ = 9999;
    s.gates = [
      {
        id: 1,
        z: 460,
        cycleOffset: 9.0,
        currentSignal: 'red',
        passed: false,
        openLaneOnRed: 0,
      },
    ];
    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.blockPenalties).toBe(0);
    expect(s.gates[0].passed).toBe(true);
  });

  it('ROOT shield forces upcoming 503 BLOCK gantry to turn 200 OK green', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[3], z: 420, speed: 26, shieldTimer: 4.5 };
    s.entities = [];
    s.nextWaveZ = 9999;
    s.gates = [
      {
        id: 1,
        z: 460,
        cycleOffset: 9.5,
        currentSignal: 'red',
        passed: false,
        openLaneOnRed: 0,
      },
    ];
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.gates[0].currentSignal).toBe('green');
  });

  it('overclock boost shatters laserbar with barrier_smash event and zero crash', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 34, nitro: 80, boosting: true };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 705,
        kind: 'laserbar',
        category: 'hazard',
        x: LANE_CENTERS[1],
        z: 3.5,
        speed: 0,
        width: 1.85,
        length: 0.9,
        height: 0.82,
        jumpable: true,
      }),
    ];
    let smashed = false;
    for (let i = 0; i < 15; i++) {
      s = step(s, { ...EMPTY_INPUT, boostHeld: true }, FIXED_DT);
      if (s.events.some((e) => e.type === 'barrier_smash')) smashed = true;
    }
    expect(smashed).toBe(true);
    expect(s.crashes).toBe(0);
  });

  it('Bug Drone telegraphs lane-change for ~0.85s before shifting lanes', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[0], z: 0, speed: 20 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 706,
        kind: 'bugdrone',
        category: 'traffic',
        lane: 1,
        targetLane: 2,
        x: LANE_CENTERS[1],
        z: 45,
        speed: 18,
        width: 1.24,
        length: 2.35,
        height: 1.65,
      }),
    ];
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.entities[0].laneChangeTelegraph).toBeGreaterThan(0.5);
    expect(s.entities[0].x).toBeCloseTo(LANE_CENTERS[1], 3);

    for (let i = 0; i < 110; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.entities[0].lane).toBe(2);
    expect(s.entities[0].x).toBeCloseTo(LANE_CENTERS[2], 2);
  });

  it('combo decays back to 0 and disables Overdrive after cooldown', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, combo: 6, maxCombo: 6, comboTimer: 0.1, feverActive: true };
    s.entities = [];
    s.nextWaveZ = 9999;
    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.player.combo).toBe(0);
    expect(s.player.feverActive).toBe(false);
    expect(s.player.maxCombo).toBe(6);
  });

  it('picking up ROOT key activates shieldTimer and increments rootKeysCollected', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 26 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 707,
        kind: 'rootkey',
        category: 'pickup',
        x: LANE_CENTERS[1],
        z: 2.5,
        speed: 0,
        width: 1.35,
        length: 1.35,
        height: 1.4,
      }),
    ];
    for (let i = 0; i < 12; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.rootKeysCollected).toBe(1);
    expect(s.player.shieldTimer).toBeGreaterThan(3.5);
  });

  it('rolling over a lagstrip without jumping lowers speed and emits lag_hit', () => {
    let s = createInitialState('greenbus');
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 28 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 708,
        kind: 'lagstrip',
        category: 'hazard',
        x: LANE_CENTERS[1],
        z: 2.5,
        speed: 0,
        width: 2.85,
        length: 1.1,
        height: 0.36,
        jumpable: true,
      }),
    ];
    let hit = false;
    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'lag_hit')) hit = true;
    }
    expect(hit).toBe(true);
    expect(s.player.speed).toBeLessThan(26);
  });

  it('entering heatzone without jumping triggers slipTimer throttle', () => {
    let s = createInitialState('cyberstorm');
    s.player = { ...s.player, x: LANE_CENTERS[1], z: 0, speed: 25 };
    s.nextWaveZ = 9999;
    s.entities = [
      makeTestEntity({
        id: 709,
        kind: 'heatzone',
        category: 'hazard',
        x: LANE_CENTERS[1],
        z: 3,
        speed: 0,
        width: 2.5,
        length: 3.5,
        height: 0.16,
        jumpable: true,
      }),
    ];
    for (let i = 0; i < 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.player.slipTimer).toBeGreaterThan(0.5);
  });

  it('TTL expiration triggers finish_timeout (HTTP 504) cleanly', () => {
    let s = createInitialState('greenbus');
    s.remainingSec = 0.05;
    s.entities = [];
    for (let i = 0; i < 10; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.finished).toBe(true);
    expect(s.finishedOnTime).toBe(false);
    expect(s.remainingSec).toBe(0);
  });

  const allLevels: LevelId[] = ['greenbus', 'cyberstorm', 'overheat'];
  for (const levelId of allLevels) {
    it(`autopilot reaches 200 OK Output Portal on time across full ${levelId} sector`, () => {
      let s = createInitialState(levelId);
      while (!s.finished && s.tick < 8000) {
        s = step(s, computeAutopilotInput(s), FIXED_DT);
      }
      expect(s.finished).toBe(true);
      expect(s.finishedOnTime).toBe(true);
      expect(s.player.z).toBeGreaterThanOrEqual(s.targetDistance);
    });
  }
});
