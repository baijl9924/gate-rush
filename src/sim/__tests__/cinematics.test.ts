import { describe, expect, it } from 'vitest';
import {
  buildPreviewCinematic,
  ENDING_CATALOG,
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

  it('Scenario 1 intro transitions from 2.39:1 fire-science documentary through CCTV signal loss into sideways blurred 02:14 WeChat lock-screen wake-up', () => {
    const seq = getIntroCinematic('corridor_escape');
    const t0 = sampleCinematicFrame(seq, 0);
    const tDoc2 = sampleCinematicFrame(seq, 3.6);
    const tCctvEnd = sampleCinematicFrame(seq, 6.8);
    const tWake = sampleCinematicFrame(seq, 7.38);
    const tPhone = sampleCinematicFrame(seq, 10.6);
    const tEnd = sampleCinematicFrame(seq, seq.durationSec);

    expect(t0.visualMode).toBe('cinema_doc');
    expect(t0.beat.headline).toContain('3 分钟');
    expect(t0.fireScale).toBeLessThan(0.2);
    expect(tDoc2.visualMode).toBe('cinema_doc');
    expect(tDoc2.beat.docTips?.length).toBeGreaterThanOrEqual(3);

    expect(tCctvEnd.visualMode).toBe('cctv');
    expect(tCctvEnd.fireScale).toBeGreaterThan(0.9);
    expect(tCctvEnd.staticNoise).toBeGreaterThan(0.5);

    expect(tWake.visualMode).toBe('wakeup_phone');
    expect(tWake.eyelid).toBeGreaterThan(0.7);
    expect(tWake.camRoll).toBeGreaterThan(0.2);
    expect(tWake.blurPx).toBeGreaterThan(5);

    expect(tPhone.visualMode).toBe('wakeup_phone');
    expect(tPhone.eyelid).toBe(0);
    expect(seq.phoneMessages?.length).toBeGreaterThanOrEqual(3);
    expect(tEnd.camRoll).toBe(0);
    expect(tEnd.blurPx).toBe(0);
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

    // 3. Smoke asphyxia failure -> realistic first-person fainting collapse CG (blur, floor fall, sideways roll, full blackout eyelid)
    const sSmoke = createInitialState('corridor_escape');
    sSmoke.finished = true;
    sSmoke.survived = false;
    sSmoke.player = { ...sSmoke.player, x: 4.5, z: -0.1, eyeY: 1.62 };
    const smokeOutro = getOutroCaseCinematic(sSmoke, computeMetrics(sSmoke));
    expect(smokeOutro.id).toBe('outro_fail_smoke');
    const collapseFrame = sampleCinematicFrame(smokeOutro, 4.35);
    expect(collapseFrame.blurPx).toBeGreaterThanOrEqual(12);
    expect(Math.abs(collapseFrame.camRoll)).toBeGreaterThan(0.8);
    expect(collapseFrame.camPos.y).toBeLessThan(0.35);
    expect(collapseFrame.eyelid).toBeGreaterThanOrEqual(0.95);

    // 3.5 Electric water-shock failure -> dedicated electric shock collapse CG
    const sElec = createInitialState('corridor_escape');
    sElec.finished = true;
    sElec.survived = false;
    sElec.waterShocked = 1;
    expect(getOutroCaseCinematic(sElec, computeMetrics(sElec)).id).toBe('outro_fail_electric');

    // 3.6 Fire burn failure -> dedicated heat burn collapse CG
    const sBurn = createInitialState('corridor_escape');
    sBurn.finished = true;
    sBurn.survived = false;
    sBurn.player.health = 0;
    sBurn.player.oxygen = 75;
    expect(getOutroCaseCinematic(sBurn, computeMetrics(sBurn)).id).toBe('outro_fail_burn');

    // 3.7 Verify BOTH alternate endings & hot 404 door are reachable inside the unified single scenario (`corridor_escape`)!
    // (a) Blindly opening Door 404 (-9.2, -2.36) triggers fatal backdraft CG directly!
    let sHot404 = createInitialState('corridor_escape');
    sHot404.player = { ...sHot404.player, x: -9.2, z: -1.1, yaw: 0 };
    sHot404 = step(sHot404, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(sHot404.finished).toBe(true);
    expect(sHot404.backdraftTriggered).toBe(1);
    expect(getOutroCaseCinematic(sHot404, computeMetrics(sHot404)).id).toBe('outro_fail_backdraft');

    // (b) Wetting towel + opening balcony window + calling 119 + sealing Door 402 -> aerial-ladder rescue CG!
    let sBalc = createInitialState('corridor_escape');
    sBalc.player = { ...sBalc.player, hasWetTowel: true, x: 0, z: 8.2, yaw: Math.PI };
    sBalc = step(sBalc, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(sBalc.balconyWindowOpen).toBe(true);
    expect(sBalc.called119).toBe(false);
    sBalc = step(sBalc, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(sBalc.events.some((e) => e.type === 'phone_prompt')).toBe(true);
    sBalc = step(sBalc, { ...EMPTY_INPUT, call119: 'precise' }, FIXED_DT);
    expect(sBalc.called119).toBe(true);
    // 回 402 门前用湿毛巾封堵门缝
    sBalc.player = { ...sBalc.player, x: 0, z: 3.4, yaw: 0 };
    sBalc = step(sBalc, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(sBalc.doors[0].sealedWithWetTowel).toBe(true);
    expect(sBalc.activeWinGoal).toBe('shelter_rescue');
    // 回到阳台等待救援抵达
    sBalc.player = { ...sBalc.player, x: 0, z: 8.2, yaw: Math.PI };
    for (let i = 0; i < 60 * 15; i++) {
      sBalc = step(sBalc, EMPTY_INPUT, FIXED_DT);
      if (sBalc.finished) break;
    }
    expect(sBalc.survived).toBe(true);
    expect(getOutroCaseCinematic(sBalc, computeMetrics(sBalc)).id).toBe('outro_win_shelter');

    // 4. Shelter-in-place success (outdoor aerial ladder rescue finale + bespoke firefighter ladder voice)
    const sShelterWin = createInitialState('shelter_in_place');
    sShelterWin.finished = true;
    sShelterWin.survived = true;
    sShelterWin.called119 = true;
    sShelterWin.doors[0].sealedWithWetTowel = true;
    const shelterOutro = getOutroCaseCinematic(sShelterWin, computeMetrics(sShelterWin));
    expect(shelterOutro.id).toBe('outro_win_shelter');
    expect(shelterOutro.kind).toBe('outro_win');
    expect(shelterOutro.voiceClip).toBe('ending_he02_ladder');
    expect(shelterOutro.voiceMode).toBe('megaphone');
    expect(sampleCinematicFrame(shelterOutro, shelterOutro.durationSec).camPos.z).toBeGreaterThan(20);

    // 5. Corridor escape success (stairwell burst-out + outdoor campus fire-truck rescue finale)
    const sEscWin = createInitialState('corridor_escape');
    sEscWin.finished = true;
    sEscWin.survived = true;
    sEscWin.player.x = 31.6;
    const escOutro = getOutroCaseCinematic(sEscWin, computeMetrics(sEscWin));
    expect(escOutro.id).toBe('outro_win_escape');
    expect(escOutro.kind).toBe('outro_win');
    expect(escOutro.voiceClip).toBe('ending_he01_escape');
    expect(escOutro.voiceMode).toBe('megaphone');
    expect(sampleCinematicFrame(escOutro, escOutro.durationSec).camPos.z).toBeGreaterThan(20);
  });

  it('Scenario 1 East corridor fire spans the corridor width so wall-hugging past it unextinguished causes heavy burn damage', () => {
    let s = createInitialState('corridor_escape');
    // 贴着走廊南墙 (z = 1.62) 从 x = 13.8 向东硬冲过火点 (16.2, -0.1)
    s.player = { ...s.player, x: 13.8, z: 1.62, yaw: -Math.PI / 2 };
    for (let i = 0; i < 85; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
    }
    expect(s.player.health).toBeLessThan(70);
  });

  it('Ending Codex catalog covers all 7 branchable 3D endings with 7 UNIQUE voiceovers, 7 UNIQUE fxThemes, and valid frames', () => {
    expect(ENDING_CATALOG).toHaveLength(7);
    expect(ENDING_CATALOG.filter((e) => e.category === 'win')).toHaveLength(2);
    expect(ENDING_CATALOG.filter((e) => e.category === 'fail')).toHaveLength(5);
    const seenVoices = new Set<string>();
    const seenThemes = new Set<string>();
    for (const item of ENDING_CATALOG) {
      const { state, sequence } = buildPreviewCinematic(item.id, createInitialState('corridor_escape'));
      expect(sequence.id).toBe(item.id);
      expect(sequence.kind).not.toBe('intro');
      expect(sequence.voiceClip).toBeTruthy();
      expect(sequence.fxTheme).toBeTruthy();
      seenVoices.add(sequence.voiceClip!);
      seenThemes.add(sequence.fxTheme!);
      expect(sequence.beats.length).toBeGreaterThanOrEqual(3);
      const mid = sampleCinematicFrame(sequence, sequence.durationSec * 0.5);
      expect(Number.isFinite(mid.camPos.x)).toBe(true);
      expect(Number.isFinite(mid.camPos.y)).toBe(true);
      expect(Number.isFinite(state.player.x)).toBe(true);
    }
    expect(seenVoices.size).toBe(7);
    expect(seenThemes.size).toBe(7);
  });
});
