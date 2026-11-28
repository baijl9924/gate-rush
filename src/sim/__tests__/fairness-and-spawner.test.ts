import { describe, expect, it } from 'vitest';
import { FIXED_DT, INTERSECTION_SPACING, LANE_COUNT } from '../../config/constants';
import { LEVELS, LevelId } from '../../config/levels';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { computeGateSignal, spawnWavesAhead } from '../spawner';

describe('Sector Pacing & Zero-Impossible-Wall Fairness', () => {
  it('every sector follows a valid sawtooth pacing curve: starts with teach and rests before climax', () => {
    for (const lv of LEVELS) {
      expect(lv.beats.length).toBeGreaterThanOrEqual(4);
      expect(lv.beats[0].type).toBe('teach');
      expect(lv.beats[0].startRatio).toBe(0);

      let highRun = 0;
      for (let i = 0; i < lv.beats.length; i++) {
        const beat = lv.beats[i];
        highRun = beat.intensity >= 0.8 ? highRun + 1 : 0;
        expect(highRun).toBeLessThanOrEqual(2);
        if (beat.type === 'climax') {
          expect(i).toBeGreaterThan(0);
          expect(lv.beats[i - 1].type).toBe('rest');
        }
      }
      expect(lv.beats[lv.beats.length - 1].endRatio).toBe(1);
    }
  });

  const levelIds: LevelId[] = ['greenbus', 'cyberstorm', 'overheat'];
  for (const levelId of levelIds) {
    it(`NEVER spawns an unavoidable 4-lane wall of tall blocks on ${levelId}`, () => {
      const level = LEVELS.find((l) => l.id === levelId)!;
      const allEntities = [];
      let nextWaveZ = 68;
      let nextEntityId = 1;
      let rngState = level.defaultSeed;

      for (let z = 0; z < level.targetDistance; z += 90) {
        const out = spawnWavesAhead({
          playerZ: z,
          targetDistance: level.targetDistance,
          nextWaveZ,
          nextEntityId,
          rngState,
          level,
          existingEntities: allEntities,
          gates: [],
        });
        allEntities.push(...out.spawned);
        nextWaveZ = out.nextWaveZ;
        nextEntityId = out.nextEntityId;
        rngState = out.rngState;
      }

      for (let probeZ = 50; probeZ < level.targetDistance - 40; probeZ += 4) {
        const blockedTallLanes = new Set<number>();
        for (const e of allEntities) {
          if (e.category === 'traffic' && !e.jumpable && Math.abs(e.z - probeZ) < 6) {
            blockedTallLanes.add(e.lane);
          }
        }
        expect(blockedTallLanes.size).toBeLessThan(LANE_COUNT);
      }

      const nearFinishHazards = allEntities.filter(
        (e) => e.category !== 'pickup' && e.z > level.targetDistance - 38
      );
      expect(nearFinishHazards).toHaveLength(0);
    });
  }

  it('spawns API rate-limit gantries spaced cleanly along the fiber bus', () => {
    const state = createInitialState('greenbus');
    expect(state.gates.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < state.gates.length; i++) {
      expect(state.gates[i].z - state.gates[i - 1].z).toBe(INTERSECTION_SPACING);
    }
    for (const g of state.gates) {
      expect(g.openLaneOnRed).toBeGreaterThanOrEqual(0);
      expect(g.openLaneOnRed).toBeLessThan(LANE_COUNT);
    }
  });

  it('computeGateSignal cycles cleanly through 200 OK -> 429 WARN -> 503 BLOCK', () => {
    expect(computeGateSignal(1.0, 0)).toBe('green');
    expect(computeGateSignal(6.5, 0)).toBe('yellow');
    expect(computeGateSignal(9.5, 0)).toBe('red');
    expect(computeGateSignal(12.5, 0)).toBe('green');
  });

  it('cyberstorm includes heatzones and overheat includes DDoS packet clusters', () => {
    let storm = createInitialState('cyberstorm', 20260802);
    let inferno = createInitialState('overheat', 20260803);
    let sawHeat = false;
    let sawDdos = false;

    for (let i = 0; i < 1600; i++) {
      storm = step(storm, EMPTY_INPUT, FIXED_DT);
      inferno = step(inferno, EMPTY_INPUT, FIXED_DT);
      if (storm.entities.some((e) => e.kind === 'heatzone')) sawHeat = true;
      if (inferno.entities.some((e) => e.kind === 'ddos')) sawDdos = true;
    }

    expect(sawHeat).toBe(true);
    expect(sawDdos).toBe(true);
  });
});
