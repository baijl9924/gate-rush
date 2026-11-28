import { describe, expect, it } from 'vitest';
import { FIXED_DT, LANE_CENTERS } from '../../config/constants';
import {
  BATCH_SPECS,
  estimateVramUsageGb,
  InferenceConfig,
  LLM_CONCEPT_CARDS,
  PRECISION_SPECS,
} from '../../config/inferenceLab';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { buildFullReport } from '../metrics';
import { RoadEntity, SimState } from '../types';

function emptyLabState(cfg: InferenceConfig): SimState {
  return { ...createInitialState('greenbus', 2026, cfg), entities: [], nextWaveZ: 9999 };
}

function makeWall(x: number, z: number): RoadEntity {
  return {
    id: 8800,
    kind: 'firewall',
    category: 'traffic',
    lane: 1,
    targetLane: 1,
    laneChangeTelegraph: 0,
    laneChangeProgress: 0,
    x,
    z,
    speed: 0,
    width: 2.52,
    length: 4.0,
    height: 3.4,
    jumpable: false,
    colorIndex: 0,
    nearMissed: false,
    vaulted: false,
    consumed: false,
    smashed: false,
    smashVx: 0,
    smashVy: 0,
  };
}

describe('LLM Inference Sandbox Physics (Quantization, Batching & Telemetry)', () => {
  it('estimateVramUsageGb reflects lower VRAM for INT4 and higher VRAM for Batch=8', () => {
    const fp16b8 = estimateVramUsageGb({ precision: 'fp16', batchSize: 8 });
    const int4b1 = estimateVramUsageGb({ precision: 'int4', batchSize: 1 });
    expect(fp16b8).toBeGreaterThan(20);
    expect(int4b1).toBeLessThan(6);
    expect(fp16b8).toBeGreaterThan(int4b1);
  });

  it('INT4 quantization delivers noticeably higher cruising speed than FP16', () => {
    let fp16 = emptyLabState({ precision: 'fp16', batchSize: 4 });
    let int4 = emptyLabState({ precision: 'int4', batchSize: 4 });

    for (let i = 0; i < 120; i++) {
      fp16 = step(fp16, EMPTY_INPUT, FIXED_DT);
      int4 = step(int4, EMPTY_INPUT, FIXED_DT);
    }
    expect(int4.player.speed).toBeGreaterThan(fp16.player.speed + 2.5);
  });

  it('INT4 shrinks lateral hitbox so shuttle slips cleanly past a tight gap that crashes FP16', () => {
    const wallX = LANE_CENTERS[1] + 1.64;
    let fp16: SimState = {
      ...createInitialState('greenbus', 2026, { precision: 'fp16', batchSize: 1 }),
      entities: [makeWall(wallX, 5)],
      nextWaveZ: 9999,
    };
    let int4: SimState = {
      ...createInitialState('greenbus', 2026, { precision: 'int4', batchSize: 1 }),
      entities: [makeWall(wallX, 5)],
      nextWaveZ: 9999,
    };

    for (let i = 0; i < 30; i++) {
      fp16 = step(fp16, EMPTY_INPUT, FIXED_DT);
      int4 = step(int4, EMPTY_INPUT, FIXED_DT);
    }

    expect(fp16.crashes).toBe(1);
    expect(int4.crashes).toBe(0);
    expect(int4.nearMisses).toBe(1);
  });

  it('INT4 introduces subtle steering drift (lower lateral grip) compared to FP16', () => {
    let fp16 = emptyLabState({ precision: 'fp16', batchSize: 4 });
    let int4 = emptyLabState({ precision: 'int4', batchSize: 4 });

    for (let i = 0; i < 4; i++) {
      fp16 = step(fp16, { ...EMPTY_INPUT, steer: 1 }, FIXED_DT);
      int4 = step(int4, { ...EMPTY_INPUT, steer: 1 }, FIXED_DT);
    }
    expect(fp16.player.vx).toBeGreaterThan(int4.player.vx);
  });

  it('Batch=8 produces significantly higher throughput score multiplier than Batch=1', () => {
    let b1 = emptyLabState({ precision: 'fp16', batchSize: 1 });
    let b8 = emptyLabState({ precision: 'fp16', batchSize: 8 });

    for (let i = 0; i < 90; i++) {
      b1 = step(b1, EMPTY_INPUT, FIXED_DT);
      b8 = step(b8, EMPTY_INPUT, FIXED_DT);
    }
    expect(b8.score).toBeGreaterThan(b1.score * 1.6);
  });

  it('Batch=8 packs tighter wave density on the fiber bus than Batch=1', () => {
    const b1 = createInitialState('greenbus', 20260801, { precision: 'fp16', batchSize: 1 });
    const b8 = createInitialState('greenbus', 20260801, { precision: 'fp16', batchSize: 8 });
    expect(b8.entities.length).toBeGreaterThanOrEqual(b1.entities.length);
    expect(BATCH_SPECS[8].densityScale).toBeGreaterThan(BATCH_SPECS[1].densityScale);
  });

  it('tracks speculativeBoosts accurately when igniting Speculative Decoding boost', () => {
    let s = emptyLabState({ precision: 'int8', batchSize: 4 });
    s = step(s, { ...EMPTY_INPUT, boostHeld: true }, FIXED_DT);
    s = step(s, { ...EMPTY_INPUT, boostHeld: true }, FIXED_DT);
    s = step(s, EMPTY_INPUT, FIXED_DT);
    s = step(s, { ...EMPTY_INPUT, boostHeld: true }, FIXED_DT);

    expect(s.speculativeBoosts).toBe(2);
    const report = buildFullReport(s);
    expect(report.metrics.speculativeBoosts).toBe(2);
    expect(report.metrics.inference.precision).toBe('int8');
    expect(report.diagnosis).toContain('INT8');
  });

  it('ships 6 complete LLM inference concept cards covering all core principles', () => {
    expect(LLM_CONCEPT_CARDS).toHaveLength(6);
    expect(Object.keys(PRECISION_SPECS)).toEqual(['fp16', 'int8', 'int4']);
    for (const c of LLM_CONCEPT_CARDS) {
      expect(c.title.length).toBeGreaterThan(3);
      expect(c.plainExplanation.length).toBeGreaterThan(15);
      expect(c.realWorldTech.length).toBeGreaterThan(3);
    }
  });
});
