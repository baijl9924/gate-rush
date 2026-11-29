import { describe, expect, it } from 'vitest';
import {
  getIntroCinematic,
  getOutroCaseCinematic,
  sampleCinematicFrame,
} from '../../config/cinematics';
import { FIXED_DT } from '../../config/constants';
import { SCENARIOS } from '../../config/scenarios';
import { createInitialState, EMPTY_INPUT, step } from '../engine';
import { computeMetrics } from '../metrics';

describe('3D Intro Cinematics, Mystery Zero-Spoiler Guard, Real Campus Case Outros & Corridor Fire Blocking', () => {
  it('all 4 scenarios produce valid 11-12s intro cinematics ending cleanly at Dorm 402 spawn', () => {
    for (const sc of SCENARIOS) {
      const seq = getIntroCinematic(sc.id);
      expect(seq.kind).toBe('intro');
      expect(seq.durationSec).toBeGreaterThanOrEqual(10);
      expect(seq.durationSec).toBeLessThanOrEqual(15);
      expect(seq.beats.length).toBeGreaterThanOrEqual(3);

      const start = sampleCinematicFrame(seq, 0);
      const end = sampleCinematicFrame(seq, seq.durationSec);
      expect(Number.isFinite(start.camPos.x)).toBe(true);
      expect(end.camPos.x).toBeCloseTo(sc.spawn.x, 1);
      expect(end.camPos.z).toBeCloseTo(sc.spawn.z, 1);
      expect(end.eyelid).toBeCloseTo(0, 2);
    }
  });

  it('Scenario 1 intro animates fire ignition from spark to blazing flame and includes wake-up blink', () => {
    const seq = getIntroCinematic('corridor_escape');
    const t0 = sampleCinematicFrame(seq, 0);
    const tMid = sampleCinematicFrame(seq, 5.8);
    const tWake = sampleCinematicFrame(seq, 6.4);
    const tEnd = sampleCinematicFrame(seq, seq.durationSec);

    expect(t0.fireScale).toBeLessThan(0.15);
    expect(tMid.fireScale).toBeGreaterThan(0.9);
    expect(tWake.eyelid).toBeGreaterThan(0.8);
    expect(tEnd.eyelid).toBe(0);
  });

  it('Scenario 4 (mystery_drill) intro stays strictly inside Dorm 402 (z > 2.2) to guarantee zero corridor spoilers', () => {
    const seq = getIntroCinematic('mystery_drill');
    for (let t = 0; t <= seq.durationSec; t += 0.25) {
      const f = sampleCinematicFrame(seq, t);
      expect(f.camPos.z).toBeGreaterThan(2.2);
      expect(f.lookAt.z).toBeGreaterThanOrEqual(2.2);
    }
  });

  it('dispatches distinct real-campus 3D case-study outros for BOTH failure causes and success victories', () => {
    // 1. Backdraft failure
    const sBackdraft = createInitialState('shelter_in_place');
    sBackdraft.finished = true;
    sBackdraft.survived = false;
    sBackdraft.backdraftTriggered = 1;
    expect(getOutroCaseCinematic(sBackdraft, computeMetrics(sBackdraft)).id).toBe('outro_fail_backdraft');

    // 2. Elevator trap failure
    const sElev = createInitialState('corridor_escape');
    sElev.finished = true;
    sElev.survived = false;
    sElev.elevatorTrapped = 1;
    expect(getOutroCaseCinematic(sElev, computeMetrics(sElev)).id).toBe('outro_fail_elevator');

    // 3. Smoke asphyxia failure
    const sSmoke = createInitialState('hot_door_detour');
    sSmoke.finished = true;
    sSmoke.survived = false;
    expect(getOutroCaseCinematic(sSmoke, computeMetrics(sSmoke)).id).toBe('outro_fail_smoke');

    // 4. Shelter-in-place success
    const sShelterWin = createInitialState('shelter_in_place');
    sShelterWin.finished = true;
    sShelterWin.survived = true;
    sShelterWin.called119 = true;
    sShelterWin.doors[0].sealedWithWetTowel = true;
    const shelterOutro = getOutroCaseCinematic(sShelterWin, computeMetrics(sShelterWin));
    expect(shelterOutro.id).toBe('outro_win_shelter');
    expect(shelterOutro.kind).toBe('outro_win');

    // 5. Corridor escape success
    const sEscWin = createInitialState('corridor_escape');
    sEscWin.finished = true;
    sEscWin.survived = true;
    sEscWin.player.x = 15.8;
    const escOutro = getOutroCaseCinematic(sEscWin, computeMetrics(sEscWin));
    expect(escOutro.id).toBe('outro_win_escape');
    expect(escOutro.kind).toBe('outro_win');
  });

  it('Scenario 1 East corridor fire spans the corridor width so wall-hugging past it unextinguished causes heavy burn damage', () => {
    let s = createInitialState('corridor_escape');
    // 贴着走廊南墙 (z = 1.62) 从 x = 6.8 向东硬冲过火点 (9.2, -0.1)
    s.player = { ...s.player, x: 6.8, z: 1.62, yaw: -Math.PI / 2 };
    for (let i = 0; i < 85; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
    }
    expect(s.player.health).toBeLessThan(70);
  });
});
