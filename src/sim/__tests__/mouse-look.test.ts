import { describe, expect, it } from 'vitest';
import {
  clampTurnRadians,
  MAX_RAD_PER_TICK,
  POINTER_LOCK_MAX_STEP_PX,
  sanitizeMouseDelta,
} from '../mouseLook';

describe('FPS Mouse-Look Anti-Spike & View-Snap Protection', () => {
  it('passes normal smooth mouse movements untouched', () => {
    const res = sanitizeMouseDelta(14, -8);
    expect(res.rejectedSpike).toBe(false);
    expect(res.dx).toBe(14);
    expect(res.dy).toBe(-8);
  });

  it('completely rejects Chromium Windows pointer-lock recenter warp spikes (> 180px)', () => {
    const warpRight = sanitizeMouseDelta(640, -12);
    expect(warpRight.rejectedSpike).toBe(true);
    expect(warpRight.dx).toBe(0);
    expect(warpRight.dy).toBe(0);

    const warpUp = sanitizeMouseDelta(8, -420);
    expect(warpUp.rejectedSpike).toBe(true);
    expect(warpUp.dx).toBe(0);
    expect(warpUp.dy).toBe(0);
  });

  it('rejects non-finite NaN/Infinity pointer values safely', () => {
    const bad = sanitizeMouseDelta(Number.NaN, 10);
    expect(bad.rejectedSpike).toBe(true);
    expect(bad.dx).toBe(0);
    expect(bad.dy).toBe(0);
  });

  it('clamps fast legitimate flicks cleanly without sudden 180-degree snaps', () => {
    const flick = sanitizeMouseDelta(120, -95);
    expect(flick.rejectedSpike).toBe(false);
    expect(flick.dx).toBe(POINTER_LOCK_MAX_STEP_PX);
    expect(flick.dy).toBe(-POINTER_LOCK_MAX_STEP_PX);

    expect(clampTurnRadians(1.8)).toBe(MAX_RAD_PER_TICK);
    expect(clampTurnRadians(-2.4)).toBe(-MAX_RAD_PER_TICK);
  });
});
