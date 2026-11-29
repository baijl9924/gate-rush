import { describe, expect, it } from 'vitest';
import {
  BACKDRAFT_HEALTH_DAMAGE,
  ELEVATOR_TRAP_O2_PENALTY,
  EXTINGUISHER_MAX_AMMO,
  FIXED_DT,
} from '../../config/constants';
import { createInitialState, EMPTY_INPUT, step } from '../engine';

describe('Life-Saving Mechanics: Door Temp Test, Backdraft, Elevator Trap, Extinguisher & Alarm', () => {
  it('testing a cool door with T logs a good safety decision and marks door tested', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    expect(s.doorsTestedCount).toBe(1);
    expect(s.doors[0].tested).toBe(true);
    expect(s.events.some((e) => e.type === 'door_test_cool')).toBe(true);
    expect(s.decisions.some((d) => d.good && d.id === 'test_cool_door_402')).toBe(true);
  });

  it('testing a scorching hot door (92°C / 96°C) warns player and increments hotDoorsAvoided with zero damage', () => {
    let s = createInitialState('shelter_in_place');
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    expect(s.hotDoorsAvoided).toBe(1);
    expect(s.player.health).toBe(100);
    expect(s.backdraftTriggered).toBe(0);
    expect(s.events.some((e) => e.type === 'door_test_hot')).toBe(true);
  });

  it('blindly pressing F on an untested HOT door triggers a lethal BACKDRAFT explosion', () => {
    let s = createInitialState('shelter_in_place');
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.backdraftTriggered).toBe(1);
    expect(s.player.health).toBeLessThanOrEqual(100 - BACKDRAFT_HEALTH_DAMAGE);
    expect(s.events.some((e) => e.type === 'backdraft')).toBe(true);
    expect(s.decisions.some((d) => d.fatal && d.id.startsWith('fatal_backdraft'))).toBe(true);
  });

  it('trying to take the elevator in a fire triggers the Elevator Trap fatal penalty', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 0, z: -1.1, yaw: 0 }; // 面对电梯门 (0, -2.4)
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.elevatorTrapped).toBe(1);
    expect(s.player.oxygen).toBeLessThanOrEqual(100 - ELEVATOR_TRAP_O2_PENALTY);
    expect(s.events.some((e) => e.type === 'elevator_trap')).toBe(true);
    expect(s.decisions.some((d) => d.fatal && d.id === 'fatal_elevator')).toBe(true);
  });

  it('interacting with Dorm 402 sink equips wet towel and logs good decision', () => {
    let s = createInitialState('corridor_escape');
    // 面向东墙洗手台 (3.1, 4.0) → yaw = -PI/2 面向东(+X)
    s.player = { ...s.player, x: 2.0, z: 4.0, yaw: -Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.player.hasWetTowel).toBe(true);
    expect(s.events.some((e) => e.type === 'wet_towel')).toBe(true);
  });

  it('pulling the manual corridor fire alarm records a good decision', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: -3.2, z: -0.9, yaw: 0 }; // 面向北墙报警按钮 (-3.2, -2.25)
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.decisions.some((d) => d.id === 'manual_alarm')).toBe(true);
    expect(s.events.some((e) => e.type === 'alarm_pull')).toBe(true);
  });

  it('picking up extinguisher and holding Space aimed at fire extinguishes corridor fire completely', () => {
    let s = createInitialState('corridor_escape');
    // 1. 取用灭火器 (4.6, -2.15)
    s.player = { ...s.player, x: 4.6, z: -0.9, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.player.hasExtinguisher).toBe(true);
    expect(s.player.extinguisherAmmo).toBe(EXTINGUISHER_MAX_AMMO);

    // 2. 面对东走廊火源 (9.2, -0.1)，距离 3.2m，面向东 yaw = -PI/2，按住 Space 喷射 2.2 秒
    s.player = { ...s.player, x: 6.0, z: -0.1, yaw: -Math.PI / 2 };
    let extinguishedEvent = false;
    for (let i = 0; i < 140; i++) {
      s = step(s, { ...EMPTY_INPUT, sprayHeld: true }, FIXED_DT);
      if (s.events.some((e) => e.type === 'fire_extinguished')) extinguishedEvent = true;
    }

    expect(extinguishedEvent).toBe(true);
    expect(s.firesExtinguished).toBe(1);
    expect(s.fires[0].intensity).toBe(0);
    expect(s.player.extinguisherAmmo).toBeLessThan(EXTINGUISHER_MAX_AMMO);
  });

  it('walking directly into an active unextinguished fire causes heat burn damage', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 8.6, z: -0.1, yaw: -Math.PI / 2 };
    for (let i = 0; i < 60; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.player.health).toBeLessThan(85);
  });

  it('Scenario 3: testing hot door, wetting towel, sealing door gap, and calling 119 at balcony achieves rescue victory', () => {
    let s = createInitialState('shelter_in_place');
    // 1. 测 402 门温 (96°C 滚烫)
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    expect(s.hotDoorsAvoided).toBe(1);

    // 2. 去洗手台浸湿毛巾
    s.player = { ...s.player, x: 2.0, z: 4.0, yaw: -Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.player.hasWetTowel).toBe(true);

    // 3. 回 402 房门按 F 封堵门缝
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.doors[0].sealedWithWetTowel).toBe(true);

    // 4. 转身去南阳台 (0, 8.2) 面向南 yaw = Math.PI，按 F 开窗并拨打 119
    s.player = { ...s.player, x: 0, z: 8.2, yaw: Math.PI };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.called119).toBe(true);
    expect(s.balconyWindowOpen).toBe(true);

    // 5. 等待消防云梯抵达（14 秒）
    for (let i = 0; i < 60 * 15; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.finished) break;
    }
    expect(s.finished).toBe(true);
    expect(s.survived).toBe(true);
  });

  it('Scenario 1 & 2 reachability: opening cool exit door and stepping into stairwell wins cleanly', () => {
    for (const scenarioId of ['corridor_escape', 'hot_door_detour'] as const) {
      let s = createInitialState(scenarioId);
      // 走到西侧安全楼梯门前 (-15.2, -0.1)，面朝西 yaw = +PI/2
      s.player = { ...s.player, x: -13.9, z: -0.1, yaw: Math.PI / 2, crouching: true };
      s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
      s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
      for (let i = 0; i < 120; i++) {
        s = step(s, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
        if (s.finished) break;
      }
      expect(s.finished).toBe(true);
      expect(s.survived).toBe(true);
    }
  });
});
