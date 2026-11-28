import { describe, expect, it } from 'vitest';
import { evaluateTitle, TITLE_RULES } from '../../config/titles';
import { buildShareText } from '../../render/reportCardCanvas';
import type { ReportMetrics } from '../types';

function makeMetrics(overrides: Partial<ReportMetrics> = {}): ReportMetrics {
  return {
    onTimeCommuters: 50,
    lateCommuters: 18,
    totalWaitSec: 500,
    completedCount: 50,
    avgWaitSec: 10.0,
    maxQueueLength: 7,
    deadlockCount: 0,
    busesPassed: 4,
    busesOnTime: 3,
    busOnTimeRate: 75,
    busPriorityUsed: 1,
    catsShooed: 1,
    vehiclesPassed: 45,
    levelId: 'regular',
    seed: 20260801,
    ...overrides,
  };
}

describe('Funny Title Rules & Share Copy', () => {
  it('defines at least 5 distinct humorous titles in config', () => {
    expect(TITLE_RULES.length).toBeGreaterThanOrEqual(5);
    const ids = new Set(TITLE_RULES.map((r) => r.id));
    expect(ids.size).toBe(TITLE_RULES.length);
  });

  it('awards 「早八活菩萨」 for near-perfect performance', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 0,
        lateCommuters: 4,
        busOnTimeRate: 100,
        onTimeCommuters: 85,
        avgWaitSec: 5.2,
      })
    );
    expect(rule.title).toBe('早八活菩萨');
  });

  it('awards 「南门定海神针」 for zero deadlocks and low wait time', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 0,
        lateCommuters: 10,
        busOnTimeRate: 75,
        onTimeCommuters: 60,
        avgWaitSec: 8.2,
      })
    );
    expect(rule.title).toBe('南门定海神针');
  });

  it('awards 「校巴御用开道官」 when bus on-time rate is 100% with priority used', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 1,
        lateCommuters: 18,
        busesPassed: 4,
        busesOnTime: 4,
        busOnTimeRate: 100,
        busPriorityUsed: 2,
        onTimeCommuters: 50,
      })
    );
    expect(rule.title).toBe('校巴御用开道官');
  });

  it('awards 「南门兼职铲屎交警」 when player shooed 3+ campus cats cleanly', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 1,
        lateCommuters: 20,
        busOnTimeRate: 75,
        catsShooed: 3,
        onTimeCommuters: 48,
      })
    );
    expect(rule.title).toBe('南门兼职铲屎交警');
  });

  it('awards 「早八极限卡点王」 for high throughput with edge-of-bell late count', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 1,
        onTimeCommuters: 68,
        lateCommuters: 26,
        avgWaitSec: 12.0,
        busOnTimeRate: 60,
        catsShooed: 1,
      })
    );
    expect(rule.title).toBe('早八极限卡点王');
  });

  it('awards 「南门堵神」 for severe deadlocks, extreme queue, or extreme wait', () => {
    expect(evaluateTitle(makeMetrics({ deadlockCount: 3 })).title).toBe('南门堵神');
    expect(evaluateTitle(makeMetrics({ maxQueueLength: 16, onTimeCommuters: 30 })).title).toBe(
      '南门堵神'
    );
    expect(evaluateTitle(makeMetrics({ avgWaitSec: 18.5, onTimeCommuters: 30 })).title).toBe(
      '南门堵神'
    );
  });

  it('awards 「保安大叔最佳拍档」 when security uncle intervened exactly twice without extreme jam', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 2,
        maxQueueLength: 10,
        avgWaitSec: 12.0,
        onTimeCommuters: 42,
        lateCommuters: 25,
      })
    );
    expect(rule.title).toBe('保安大叔最佳拍档');
  });

  it('falls back to 「南门见习指挥员」 for modest average runs', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 1,
        onTimeCommuters: 35,
        lateCommuters: 28,
        avgWaitSec: 11.5,
        maxQueueLength: 9,
        busOnTimeRate: 50,
        catsShooed: 0,
      })
    );
    expect(rule.title).toBe('南门见习指挥员');
  });

  it('prioritizes 「早八活菩萨」 over 「南门定海神针」 and 「校巴御用开道官」 when all thresholds match', () => {
    const rule = evaluateTitle(
      makeMetrics({
        deadlockCount: 0,
        lateCommuters: 2,
        avgWaitSec: 4.5,
        onTimeCommuters: 95,
        busesPassed: 5,
        busesOnTime: 5,
        busOnTimeRate: 100,
        busPriorityUsed: 3,
        catsShooed: 3,
      })
    );
    expect(rule.id).toBe('early_bodhisattva');
  });

  it('every title rule produces a non-empty personalized diagnosis string', () => {
    const sample = makeMetrics();
    for (const rule of TITLE_RULES) {
      const text = rule.diagnosis(sample);
      expect(typeof text).toBe('string');
      expect(text.length).toBeGreaterThan(10);
    }
  });

  it('buildShareText includes hashtag #2026 Qoder 高校创造力大赛 and earned title', () => {
    const metrics = makeMetrics({ levelId: 'rainy', onTimeCommuters: 76, lateCommuters: 4, busOnTimeRate: 100 });
    const titleRule = evaluateTitle(metrics);
    const copy = buildShareText({
      metrics,
      titleRule,
      diagnosis: titleRule.diagnosis(metrics),
    });
    expect(copy).toContain('#2026 Qoder 高校创造力大赛');
    expect(copy).toContain(titleRule.title);
    expect(copy).toContain('下雨天外卖暴增');
  });
});
