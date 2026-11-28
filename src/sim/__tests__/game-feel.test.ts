import { describe, expect, it } from 'vitest';
import { GameFeelController } from '../../render/gameFeel';

describe('GameFeelController (game-feel skill verification)', () => {
  it('decays trauma cleanly to exact 0 within 1 / decay seconds', () => {
    const feel = new GameFeelController();
    feel.addTrauma(0.8);
    expect(feel.trauma).toBe(0.8);

    const steps = Math.ceil((1 / feel.decay + 0.1) * 60);
    let lastOut = { offsetX: 1, offsetY: 1, offsetZ: 1 };
    for (let i = 0; i < steps; i++) {
      lastOut = feel.update(1 / 60);
    }

    expect(feel.trauma).toBe(0);
    expect(lastOut).toEqual({ offsetX: 0, offsetY: 0, offsetZ: 0 });
  });

  it('handles overlapping hit-stops 30ms apart and restores timeScale to exact 1.0 after the longer stop', () => {
    const feel = new GameFeelController();
    feel.triggerHitStop(0.06, 0.2);
    expect(feel.getTimeScale()).toBe(0.2);

    // 30ms 后再次触发更长的 hit-stop
    feel.update(0.03);
    expect(feel.getTimeScale()).toBe(0.2);
    feel.triggerHitStop(0.08, 0.15);
    expect(feel.getTimeScale()).toBe(0.15);

    // 再过 40ms（原本第一次该结束，但第二次仍在生效）
    feel.update(0.04);
    expect(feel.getTimeScale()).toBe(0.15);

    // 再过 50ms，第二次结束，精确恢复 1.0
    feel.update(0.05);
    expect(feel.getTimeScale()).toBe(1.0);
  });

  it('returns squash-and-stretch pop scale to exact rest (1, 1, 1) after duration', () => {
    const feel = new GameFeelController();
    feel.triggerPop('gantry', 0.28, 0.2);

    feel.update(0.05);
    const mid = feel.getPopScale('gantry');
    expect(mid.sy).not.toBe(1);
    // 体积近似守恒：sx * sy * sz ≈ 1
    expect(mid.sx * mid.sy * mid.sz).toBeCloseTo(1, 4);

    // 超过持续时长后严格回到 1（按 60fps 帧步进）
    for (let i = 0; i < 15; i++) {
      feel.update(1 / 60);
    }
    expect(feel.getPopScale('gantry')).toEqual({ sx: 1, sy: 1, sz: 1 });
  });

  it('re-triggering pop on the same key resets cleanly without scale drift', () => {
    const feel = new GameFeelController();
    feel.triggerPop('bus', 0.3, 0.2);
    feel.update(0.08);
    feel.triggerPop('bus', 0.3, 0.2);
    for (let i = 0; i < 16; i++) {
      feel.update(1 / 60);
    }
    expect(feel.getPopScale('bus')).toEqual({ sx: 1, sy: 1, sz: 1 });
  });

  it('respects reduceMotion accessibility toggle by disabling shake and hit-stop', () => {
    const feel = new GameFeelController();
    feel.setReduceMotion(true);
    feel.triggerTier('large', 'cat');

    expect(feel.trauma).toBe(0);
    expect(feel.getTimeScale()).toBe(1.0);
    expect(feel.getPopScale('cat')).toEqual({ sx: 1, sy: 1, sz: 1 });
    expect(feel.update(0.016)).toEqual({ offsetX: 0, offsetY: 0, offsetZ: 0 });
  });

  it('scales trauma proportionally across small, medium, and large tiers', () => {
    const a = new GameFeelController();
    const b = new GameFeelController();
    const c = new GameFeelController();
    a.triggerTier('small');
    b.triggerTier('medium');
    c.triggerTier('large');

    expect(a.trauma).toBeGreaterThan(0);
    expect(b.trauma).toBeGreaterThan(a.trauma);
    expect(c.trauma).toBeGreaterThan(b.trauma);
  });

  it('keeps hit-stop duration capped safely below 0.15s to avoid feeling like input lag', () => {
    const feel = new GameFeelController();
    feel.triggerHitStop(2.0, 0.05);
    feel.update(0.08);
    feel.update(0.08);
    expect(feel.getTimeScale()).toBe(1.0);
  });

  it('clamps cumulative trauma cleanly at 1.0 under rapid bursts', () => {
    const feel = new GameFeelController();
    feel.addTrauma(0.6);
    feel.addTrauma(0.8);
    expect(feel.trauma).toBe(1.0);
  });
});
