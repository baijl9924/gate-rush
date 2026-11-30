import { describe, expect, it } from 'vitest';
import {
  BACKDRAFT_HEALTH_DAMAGE,
  ELEVATOR_TRAP_O2_PENALTY,
  EXTINGUISHER_MAX_AMMO,
  FIXED_DT,
  STAND_EYE_Y,
} from '../../config/constants';
import { createInitialState, EMPTY_INPUT, step } from '../engine';

describe('Life-Saving Mechanics: Door Temp Test, Backdraft, Roommate, Close Door, Blackout, Extinguisher & Mystery', () => {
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

  it('waking the sleeping roommate in Dorm 402 logs rescue decision and event', () => {
    let s = createInitialState('corridor_escape');
    // 室友在 (-2.4, 5.4)，站在 (-1.0, 5.4) 面向西 yaw = +PI/2
    s.player = { ...s.player, x: -1.0, z: 5.4, yaw: Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.roommateWoken).toBe(true);
    expect(s.events.some((e) => e.type === 'wake_roommate')).toBe(true);
    expect(s.decisions.some((d) => d.good && d.id === 'wake_roommate')).toBe(true);
  });

  it('closing Dorm 402 door behind you in the corridor slows smoke descent and logs bonus decision', () => {
    let openCase = createInitialState('corridor_escape');
    openCase.doors[0].isOpen = true;
    openCase.player = { ...openCase.player, x: 0, z: 0.9, yaw: Math.PI };

    let closedCase = createInitialState('corridor_escape');
    closedCase.doors[0].isOpen = true;
    closedCase.player = { ...closedCase.player, x: 0, z: 0.9, yaw: Math.PI };
    // 回身面向 402 房门按 F 随手关门
    closedCase = step(closedCase, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(closedCase.doors[0].isOpen).toBe(false);
    expect(closedCase.closedDoorBehind).toBe(true);
    expect(closedCase.events.some((e) => e.type === 'door_close')).toBe(true);

    // 对比 10 秒后烟雾下沉高度：关门组浓烟下沉更慢！
    for (let i = 0; i < 60 * 10; i++) {
      openCase = step(openCase, EMPTY_INPUT, FIXED_DT);
      closedCase = step(closedCase, EMPTY_INPUT, FIXED_DT);
    }
    expect(closedCase.smokeCeilingY).toBeGreaterThan(openCase.smokeCeilingY + 0.05);
  });

  it('Scenario 1 West Exit is blocked by illegal corridor clutter and cannot be opened', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: -24.7, z: -0.1, yaw: Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    const westDoor = s.doors.find((d) => d.role === 'west_exit')!;
    expect(westDoor.isOpen).toBe(false);
    expect(s.events.some((e) => e.type === 'door_blocked')).toBe(true);
  });

  it('interacting with Dorm 402 sink equips wet towel and logs good decision', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 2.0, z: 4.0, yaw: -Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.player.hasWetTowel).toBe(true);
    expect(s.events.some((e) => e.type === 'wet_towel')).toBe(true);
  });

  it('pulling the manual corridor fire alarm records a good decision', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: -4.6, z: -0.9, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.decisions.some((d) => d.id === 'manual_alarm')).toBe(true);
    expect(s.events.some((e) => e.type === 'alarm_pull')).toBe(true);
  });

  it('extinguisher requires opening the red glass fire cabinet first, then pulling pin & suppressing fire with regrowth check', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 6.2, z: -0.9, yaw: 0 };
    // 第 1 次按 F：先打开消防器材箱玻璃门锁扣（不能隔着玻璃直接隔空取走！）
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.player.hasExtinguisher).toBe(false);
    expect(s.events.some((e) => e.type === 'cabinet_open')).toBe(true);
    expect(s.interactables.find((i) => i.kind === 'extinguisher')?.cabinetOpened).toBe(true);

    // 第 2 次按 F：从敞开的消防箱取出干粉灭火器并拔除保险销！
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.player.hasExtinguisher).toBe(true);
    expect(s.events.some((e) => e.type === 'pickup_extinguisher')).toBe(true);
    expect(s.player.extinguisherAmmo).toBe(EXTINGUISHER_MAX_AMMO);

    // 对准东走廊小火 (16.2, -0.1)，先喷 0.45s 再停手 1.5s，验证余火复燃
    s.player = { ...s.player, x: 13.0, z: -0.1, yaw: -Math.PI / 2 };
    for (let i = 0; i < 27; i++) {
      s = step(s, { ...EMPTY_INPUT, sprayHeld: true }, FIXED_DT);
    }
    expect(s.aimedFire?.sprayingHit).toBe(true);
    const partialIntensity = s.fires[0].intensity;
    expect(partialIntensity).toBeGreaterThan(0.1);
    expect(partialIntensity).toBeLessThan(0.5);

    for (let i = 0; i < 90; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.fires[0].intensity).toBeGreaterThan(partialIntensity);

    // 持续按住 Space 彻底扑灭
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

  it('power outage automatically enables phone flashlight and L toggles it cleanly', () => {
    let s = createInitialState('hot_door_detour');
    expect(s.powerOut).toBe(false);
    expect(s.player.flashlightOn).toBe(false);
    let outageFired = false;
    for (let i = 0; i < 60 * 11; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.events.some((e) => e.type === 'power_outage')) outageFired = true;
    }
    expect(outageFired).toBe(true);
    expect(s.powerOut).toBe(true);
    expect(s.player.flashlightOn).toBe(true);

    s = step(s, { ...EMPTY_INPUT, flashlightTogglePressed: true }, FIXED_DT);
    expect(s.player.flashlightOn).toBe(false);
  });

  it('sprinting moves faster in clean air but drains oxygen faster in dense corridor smoke', () => {
    let walk = createInitialState('hot_door_detour');
    walk.smokeCeilingY = 1.25;
    walk.player = { ...walk.player, x: -4, z: 0, yaw: -Math.PI / 2, eyeY: STAND_EYE_Y };

    let sprint = createInitialState('hot_door_detour');
    sprint.smokeCeilingY = 1.25;
    sprint.player = { ...sprint.player, x: -4, z: 0, yaw: -Math.PI / 2, eyeY: STAND_EYE_Y };

    for (let i = 0; i < 60 * 2; i++) {
      walk = step(walk, { ...EMPTY_INPUT, forward: 1, sprintHeld: false }, FIXED_DT);
      sprint = step(sprint, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
    }
    expect(sprint.player.x).toBeGreaterThan(walk.player.x + 1.5);
    expect(sprint.player.oxygen).toBeLessThan(walk.player.oxygen - 3);
  });

  it('walking directly into an active unextinguished fire causes heat burn damage', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 15.6, z: -0.1, yaw: -Math.PI / 2 };
    for (let i = 0; i < 60; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.player.health).toBeLessThan(85);
    expect(s.player.heatExposure).toBeGreaterThan(0.5);
  });

  it('Scenario 3: testing hot door, wetting towel, sealing door, calling 119 and waving speeds up rescue victory', () => {
    let s = createInitialState('shelter_in_place');
    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    expect(s.hotDoorsAvoided).toBe(1);

    s.player = { ...s.player, x: 2.0, z: 4.0, yaw: -Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);

    s.player = { ...s.player, x: 0, z: 3.4, yaw: 0 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.doors[0].sealedWithWetTowel).toBe(true);

    s.player = { ...s.player, x: 0, z: 8.2, yaw: Math.PI };
    // 第 1 次按 F：先推开阳台推拉玻璃窗透气
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.balconyWindowOpen).toBe(true);
    expect(s.called119).toBe(false);
    expect(s.events.some((e) => e.type === 'balcony_open')).toBe(true);
    // 第 2 次按 F：触发掏手机拨打 119 弹窗，然后选择报清位置
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.events.some((e) => e.type === 'phone_prompt')).toBe(true);
    s = step(s, { ...EMPTY_INPUT, call119: 'precise' }, FIXED_DT);
    expect(s.called119).toBe(true);
    expect(s.call119Quality).toBe('precise');

    // 冷却结束再按 F 挥手晃手电，云梯救援倒计时明显提前！
    for (let i = 0; i < 90; i++) s = step(s, EMPTY_INPUT, FIXED_DT);
    const beforeWave = s.rescueTimerSec;
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.events.some((e) => e.type === 'wave_rescue')).toBe(true);
    expect(s.rescueTimerSec).toBeLessThan(beforeWave - 2.0);

    for (let i = 0; i < 60 * 14; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
      if (s.finished) break;
    }
    expect(s.finished).toBe(true);
    expect(s.survived).toBe(true);
  });

  it('Scenario 1 (East Exit) & Scenario 2 (West Exit) descend full 3D concrete stairwell to 1F and win cleanly', () => {
    // 场景 1 走东安全出口 (26.0, -0.1) -> 沿 3D 下行混凝土楼梯冲至 1F 推杆门 (|x| >= 31.45, floorY = -2.55)
    let s1 = createInitialState('corridor_escape');
    s1.player = { ...s1.player, x: 24.7, z: -0.1, yaw: -Math.PI / 2, crouching: true };
    s1 = step(s1, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    s1 = step(s1, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 240; i++) {
      s1 = step(s1, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
      if (s1.finished) break;
    }
    expect(s1.enteredStairwell).toBe(true);
    expect(s1.player.floorY).toBeLessThanOrEqual(-2.4);
    expect(s1.finished).toBe(true);
    expect(s1.survived).toBe(true);

    // 场景 2 走西安全出口 (-26.0, -0.1) -> 沿 3D 下行混凝土楼梯冲至 1F 推杆门
    let s2 = createInitialState('hot_door_detour');
    s2.player = { ...s2.player, x: -24.7, z: -0.1, yaw: Math.PI / 2, crouching: true };
    s2 = step(s2, { ...EMPTY_INPUT, testDoorPressed: true }, FIXED_DT);
    s2 = step(s2, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 240; i++) {
      s2 = step(s2, { ...EMPTY_INPUT, forward: 1, sprintHeld: true }, FIXED_DT);
      if (s2.finished) break;
    }
    expect(s2.enteredStairwell).toBe(true);
    expect(s2.player.floorY).toBeLessThanOrEqual(-2.4);
    expect(s2.finished).toBe(true);
    expect(s2.survived).toBe(true);
  });

  it('anti-clipping colliders prevent walking through corridor dispenser, clutter barricade, e-bike core, or companion', () => {
    // 1. 西侧被纸箱杂物封死处 (-25.35, -0.1) 无法穿模穿过
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: -24.2, z: -0.1, yaw: Math.PI / 2 };
    for (let i = 0; i < 60; i++) {
      s = step(s, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    expect(s.player.x).toBeGreaterThan(-24.95);

    // 2. 走廊北墙饮水机 (-19.5, -2.05) 实体碰撞箱不穿模
    let sDisp = createInitialState('corridor_escape');
    sDisp.player = { ...sDisp.player, x: -19.5, z: -1.1, yaw: 0 };
    for (let i = 0; i < 60; i++) {
      sDisp = step(sDisp, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    expect(sDisp.player.z).toBeGreaterThan(-1.65);

    // 3. 叫醒 402 室友后朝室友直走，角色间距保持安全距离不穿模
    let sComp = createInitialState('corridor_escape');
    sComp.player = { ...sComp.player, x: -1.0, z: 5.4, yaw: Math.PI / 2 };
    sComp = step(sComp, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    for (let i = 0; i < 40; i++) {
      sComp = step(sComp, { ...EMPTY_INPUT, forward: 1 }, FIXED_DT);
    }
    const dist = Math.hypot(sComp.player.x - sComp.companion.x, sComp.player.z - sComp.companion.z);
    expect(dist).toBeGreaterThanOrEqual(0.85);
  });

  it('waking Dorm 402 roommate activates living 3D companion following behind the player', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: -1.0, z: 5.4, yaw: Math.PI / 2 };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.companion.active).toBe(true);
    const startX = s.companion.x;
    // 玩家向右走到东墙，室友跟着向右靠近
    s.player = { ...s.player, x: 2.2, z: 5.4, yaw: 0 };
    for (let i = 0; i < 90; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.companion.x).toBeGreaterThan(startX + 1.2);
  });

  it('pulling breaker box cuts live electrical fire power while splashing water on live fire causes fatal electric shock', () => {
    // 1. 未断总闸直接泼水盆 (10.8, 1.45) → 触发触电爆闪扣血 + fatal mistake
    let shock = createInitialState('corridor_escape');
    shock.player = { ...shock.player, x: 10.8, z: 0.3, yaw: Math.PI };
    shock = step(shock, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(shock.waterShocked).toBe(1);
    expect(shock.player.health).toBeLessThan(80);
    expect(shock.events.some((e) => e.type === 'water_shock')).toBe(true);
    expect(shock.decisions.some((d) => d.fatal && d.id === 'fatal_water_electric')).toBe(true);

    // 2. 先拉北墙配电箱总闸 (10.4, -2.25) → 成功断电并记录正确决策
    let safe = createInitialState('corridor_escape');
    safe.player = { ...safe.player, x: 10.4, z: -1.0, yaw: 0 };
    safe = step(safe, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(safe.breakerCut).toBe(true);
    expect(safe.powerOut).toBe(true);
    expect(safe.player.flashlightOn).toBe(true);
    expect(safe.events.some((e) => e.type === 'breaker_cut')).toBe(true);
  });

  it('warning Neighbor 403 in the corridor logs rescue decision with world coordinates', () => {
    let s = createInitialState('corridor_escape');
    // 面向 403 房门 (12.8, 1.9)，站在 (12.8, 0.7) 面向南 yaw = Math.PI
    s.player = { ...s.player, x: 12.8, z: 0.7, yaw: Math.PI };
    s = step(s, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s.neighborWarned).toBe(true);
    expect(s.events.some((e) => e.type === 'neighbor_warned')).toBe(true);
    const rec = s.decisions.find((d) => d.id === 'warn_neighbor_403');
    expect(rec?.x).toBeDefined();
    expect(rec?.z).toBeDefined();
  });

  it('corridor falling ceiling fixture triggers warning event and rewards dodging outside its radius', () => {
    let s = createInitialState('corridor_escape');
    s.player = { ...s.player, x: 2.6, z: 0.0, yaw: -Math.PI / 2 };
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.fallingHazard?.phase).toBe('warning');
    expect(s.events.some((e) => e.type === 'ceiling_warn')).toBe(true);

    // 停在预警圈外等待 2.1s 坠落，无伤且记录避险决策
    for (let i = 0; i < 60 * 2.1; i++) {
      s = step(s, EMPTY_INPUT, FIXED_DT);
    }
    expect(s.fallingHazard?.phase).toBe('impacted');
    expect(s.player.health).toBe(100);
    expect(s.decisions.some((d) => d.id === 'dodged_ceiling_debris')).toBe(true);
  });

  it('context-aware roommate dialogue adapts when towel is already wet and clears stale dorm lines once in corridor', () => {
    // 1. 先浸湿毛巾再叫醒室友 -> 室友不会再傻喊“去拿毛巾”，而是触发 wake_roommate_ready 提示测门温
    let s1 = createInitialState('corridor_escape');
    s1.player = { ...s1.player, hasWetTowel: true, x: -1.0, z: 5.4, yaw: Math.PI / 2 };
    s1 = step(s1, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s1.events.some((e) => e.type === 'wake_roommate_ready')).toBe(true);
    expect(s1.companion.callout).toContain('402 门温');
    expect(s1.companion.callout).not.toContain('快去东墙洗手台');

    // 2. 叫醒室友提示去湿毛巾后，玩家直接冲出 402 走廊 (z < 2.15) -> 旧“洗手台”台词立刻被清空并切为走廊台词
    let s2 = createInitialState('corridor_escape');
    s2.player = { ...s2.player, x: -1.0, z: 5.4, yaw: Math.PI / 2 };
    s2 = step(s2, { ...EMPTY_INPUT, interactPressed: true }, FIXED_DT);
    expect(s2.companion.callout).toContain('洗手台');

    s2.player = { ...s2.player, x: 0, z: 1.4, yaw: 0 };
    s2 = step(s2, EMPTY_INPUT, FIXED_DT);
    expect(s2.companion.callout).not.toContain('洗手台');
    expect(s2.events.some((e) => e.type === 'roommate_corridor_notowel')).toBe(true);
  });

  it('roommate alerts player urgently at low O2 (<=62%) and critical hypoxia (<=34%) without raw key prompts', () => {
    let s = createInitialState('corridor_escape');
    s.companion.active = true;
    s.player = { ...s.player, x: 2.0, z: 0.0, oxygen: 60 };
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.roommateLowO2Warned).toBe(true);
    expect(s.events.some((e) => e.type === 'roommate_low_o2_warn')).toBe(true);
    expect(s.companion.callout).not.toMatch(/按\s*[CFTSL]/);

    s.player = { ...s.player, oxygen: 30 };
    s = step(s, EMPTY_INPUT, FIXED_DT);
    expect(s.roommateCriticalO2Warned).toBe(true);
    expect(s.events.some((e) => e.type === 'roommate_low_o2_critical')).toBe(true);
    expect(s.companion.callout).toContain('缺氧');
  });
});
