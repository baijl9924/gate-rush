import { describe, expect, it } from 'vitest';
import {
  BUS_PRIORITY_MAX_USES,
  FIXED_DT,
  ROAD_GEOMETRY,
  TIDAL_COOLDOWN_SEC,
  TIDAL_DURATION_SEC,
  TUTORIAL_MAX_DURATION_SEC,
} from '../../config/constants';
import { LEVEL_CONFIGS } from '../../config/levels';
import { getEntityWorldCenter, hitTestWorld } from '../../render/canvasRenderer';
import { createInitialState, findEligiblePriorityBus, step } from '../engine';
import type { SimState } from '../types';

function advanceSeconds(state: SimState, seconds: number): SimState {
  let cur = state;
  const ticks = Math.round(seconds * 30);
  for (let i = 0; i < ticks; i++) {
    cur = step(cur, [], FIXED_DT);
  }
  return cur;
}

describe('Core Gameplay Mechanics (Tidal Lane, Bus Priority, Cat, Tutorial, Levels)', () => {
  it('opens tidal lane for 20s and enters 30s cooldown afterward', () => {
    let state = createInitialState({ levelId: 'regular', seed: 700, enableTutorial: false });
    state = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);

    expect(state.tidal.activeRemaining).toBeCloseTo(TIDAL_DURATION_SEC - FIXED_DT, 3);
    expect(state.tidal.timesActivated).toBe(1);
    expect(state.events.some((e) => e.type === 'TIDAL_OPEN')).toBe(true);

    // 激活期间重复点击无效
    const again = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);
    expect(again.tidal.timesActivated).toBe(1);

    // 推进 20.5 秒后进入 30 秒冷却
    state = advanceSeconds(state, 20.5);
    expect(state.tidal.activeRemaining).toBe(0);
    expect(state.tidal.cooldownRemaining).toBeGreaterThan(28);
    expect(state.tidal.cooldownRemaining).toBeLessThanOrEqual(TIDAL_COOLDOWN_SEC);

    // 冷却期间无法再次开启
    const duringCooldown = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);
    expect(duringCooldown.tidal.activeRemaining).toBe(0);

    // 冷却结束后可再次开启
    state = advanceSeconds(state, 31);
    expect(state.tidal.cooldownRemaining).toBe(0);
    state = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);
    expect(state.tidal.activeRemaining).toBeGreaterThan(19);
    expect(state.tidal.timesActivated).toBe(2);
  });

  it('splits queued NS_EBIKE entities into NS_TIDAL immediately upon activation', () => {
    let state = createInitialState({ levelId: 'regular', seed: 701, enableTutorial: false });
    // 保持 EW_GREEN 8 秒让南侧电动车排队
    state = advanceSeconds(state, 8);
    const ebikesBefore = state.entities.filter((e) => e.lane === 'NS_EBIKE' && !e.hasPassedStopLine);
    expect(ebikesBefore.length).toBeGreaterThanOrEqual(2);

    state = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);
    const tidalEbikes = state.entities.filter((e) => e.lane === 'NS_TIDAL');
    expect(tidalEbikes.length).toBeGreaterThanOrEqual(1);
  });

  it('spawns scheduled shuttle bus and grants green wave priority up to 3 times', () => {
    let state = createInitialState({ levelId: 'regular', seed: 702, enableTutorial: false });
    expect(state.busPriorityUsesLeft).toBe(BUS_PRIORITY_MAX_USES);

    // 推进到第 1 班校巴到达（12s）
    state = advanceSeconds(state, 12.5);
    const bus = findEligiblePriorityBus(state);
    expect(bus).toBeDefined();

    // 若当前切为 NS_GREEN，再点校巴优先应触发 NS_YELLOW -> EW_GREEN
    state = step(state, [{ type: 'SET_SIGNAL', target: 'ALL_RED' }], FIXED_DT);
    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    state = step(state, [{ type: 'TRIGGER_BUS_PRIORITY', entityId: bus!.id }], FIXED_DT);

    expect(state.busPriorityUsesLeft).toBe(BUS_PRIORITY_MAX_USES - 1);
    expect(state.metrics.busPriorityUsed).toBe(1);
    expect(state.signal.phase).toBe('NS_YELLOW');
    expect(state.signal.targetPhase).toBe('EW_GREEN');
    expect(state.events.some((e) => e.type === 'BUS_PRIORITY')).toBe(true);

    const updatedBus = state.entities.find((e) => e.id === bus!.id)!;
    expect(updatedBus.priorityGranted).toBe(true);
  });

  it('rejects bus priority when no bus is approaching or uses are exhausted', () => {
    let state = createInitialState({ levelId: 'regular', seed: 703, enableTutorial: false });
    // 开局无校巴
    const next = step(state, [{ type: 'TRIGGER_BUS_PRIORITY' }], FIXED_DT);
    expect(next.busPriorityUsesLeft).toBe(BUS_PRIORITY_MAX_USES);
    expect(next.metrics.busPriorityUsed).toBe(0);

    // 用完次数后即使有校巴也不能触发
    state = advanceSeconds(state, 12.5);
    const exhausted: SimState = { ...state, busPriorityUsesLeft: 0 };
    const afterExhaust = step(exhausted, [{ type: 'TRIGGER_BUS_PRIORITY' }], FIXED_DT);
    expect(afterExhaust.metrics.busPriorityUsed).toBe(0);
  });

  it('spawns campus cat on schedule, enters sitting state, and flees when shooed', () => {
    let state = createInitialState({ levelId: 'regular', seed: 704, enableTutorial: false });
    // 正常切换一次红绿灯避免纯挂机拥堵，推进到第 1 只猫计划出现时间（36s）
    state = advanceSeconds(state, 18);
    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    state = advanceSeconds(state, 18.2);
    expect(state.cat).not.toBeNull();
    expect(state.cat!.phase).toBe('entering');

    // 1.5s 后坐下阻挡车道
    state = advanceSeconds(state, 1.5);
    expect(state.cat!.phase).toBe('sitting');

    // 玩家点击赶猫
    state = step(state, [{ type: 'SHOO_CAT' }], FIXED_DT);
    expect(state.cat!.phase).toBe('fleeing');
    expect(state.metrics.catsShooed).toBe(1);
    expect(state.events.some((e) => e.type === 'CAT_SHOOED')).toBe(true);

    // 1 秒后猫咪完全离开画布
    state = advanceSeconds(state, 1.0);
    expect(state.cat).toBeNull();
  });

  it('hitTestWorld accurately detects cat, approaching bus, and traffic light pole', () => {
    let state = createInitialState({ levelId: 'regular', seed: 705, enableTutorial: false });
    // 灯柱检测
    const poleHit = hitTestWorld(
      state,
      ROAD_GEOMETRY.trafficPoleHitCenter.x,
      ROAD_GEOMETRY.trafficPoleHitCenter.y
    );
    expect(poleHit).toEqual({ type: 'traffic_pole' });

    // 校巴检测
    state = advanceSeconds(state, 13.0);
    const bus = findEligiblePriorityBus(state);
    expect(bus).toBeDefined();
    const busPos = getEntityWorldCenter(bus!);
    const busHit = hitTestWorld(state, busPos.x, busPos.y);
    expect(busHit).toEqual({ type: 'bus', entityId: bus!.id });

    // 正常切灯后推进到 36s 校园猫出现
    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    state = advanceSeconds(state, 23.5);
    expect(state.cat).not.toBeNull();
    const catHit = hitTestWorld(state, state.cat!.x + 10, state.cat!.y - 8);
    expect(catHit).toEqual({ type: 'cat' });
  });

  it('progresses interactive tutorial through switch_signal -> open_tidal -> bus_priority -> done', () => {
    let state = createInitialState({ levelId: 'regular', seed: 706, enableTutorial: true });
    expect(state.tutorialStep).toBe('switch_signal');

    state = step(state, [{ type: 'SET_SIGNAL', target: 'NS_GREEN' }], FIXED_DT);
    expect(state.tutorialStep).toBe('open_tidal');

    state = step(state, [{ type: 'ACTIVATE_TIDAL' }], FIXED_DT);
    expect(state.tutorialStep).toBe('bus_priority');
    // 引导第3步应确保已有校巴入场供玩家体验
    expect(findEligiblePriorityBus(state)).toBeDefined();

    state = step(state, [{ type: 'TRIGGER_BUS_PRIORITY' }], FIXED_DT);
    expect(state.tutorialStep).toBe('done');
  });

  it('supports SKIP_TUTORIAL and auto-completes tutorial after timeout', () => {
    let s1 = createInitialState({ levelId: 'regular', seed: 707, enableTutorial: true });
    s1 = step(s1, [{ type: 'SKIP_TUTORIAL' }], FIXED_DT);
    expect(s1.tutorialStep).toBe('done');
    expect(s1.tutorialEnabled).toBe(false);

    let s2 = createInitialState({ levelId: 'regular', seed: 708, enableTutorial: true });
    s2 = advanceSeconds(s2, TUTORIAL_MAX_DURATION_SEC + 0.5);
    expect(s2.tutorialStep).toBe('done');
  });

  it('Level 2 (rainy) doubles delivery spawn rate, slows vehicles by 20%, and gives students umbrellas', () => {
    const l1 = LEVEL_CONFIGS.regular;
    const l2 = LEVEL_CONFIGS.rainy;
    expect(l2.spawnRates.delivery).toBeCloseTo(l1.spawnRates.delivery * 2, 5);
    expect(l2.vehicleSpeedMultiplier).toBeCloseTo(0.8, 5);
    expect(l2.theme).toBe('rainy');

    const state = createInitialState({ levelId: 'rainy', seed: 709 });
    const student = state.entities.find((e) => e.kind === 'student')!;
    expect(student.hasUmbrella).toBe(true);
    expect(student.hasSuitcase).toBe(false);
  });

  it('Level 3 (holiday) reverses pedestrian flow, slows pedestrians by 40%, adds suitcases and more taxis', () => {
    const l1 = LEVEL_CONFIGS.regular;
    const l3 = LEVEL_CONFIGS.holiday;
    expect(l3.reversePedestrianFlow).toBe(true);
    expect(l3.pedestrianSpeedMultiplier).toBeCloseTo(0.6, 5);
    expect(l3.spawnRates.taxi).toBeGreaterThan(l1.spawnRates.taxi * 3);

    const state = createInitialState({ levelId: 'holiday', seed: 710 });
    const student = state.entities.find((e) => e.kind === 'student')!;
    expect(student.dir).toBe(1); // North -> South
    expect(student.hasSuitcase).toBe(true);
    expect(student.hasUmbrella).toBe(false);
  });

  it('triggers subway/dismissal pulse waves periodically', () => {
    let state = createInitialState({ levelId: 'regular', seed: 711, enableTutorial: false });
    let sawWave = false;
    for (let i = 0; i < 30 * 30; i++) {
      state = step(state, [], FIXED_DT);
      if (state.events.some((e) => e.type === 'SUBWAY_WAVE')) {
        sawWave = true;
        break;
      }
    }
    expect(sawWave).toBe(true);
  });
});
