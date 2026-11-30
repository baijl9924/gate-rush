import { describe, expect, it } from 'vitest';
import { extract119FieldsLocally, fallbackRoommateEval } from '../../ai/fireAiClient';
import { createInitialState, EMPTY_INPUT, step } from '../engine';

describe('AI 119 接警与 AI 舍友 3D 协作分工', () => {
  it('本地 119 要素提取器能准确区分清晰报警与模糊报警', () => {
    const vague = extract119FieldsLocally('着火了快来救人啊！');
    expect(vague.building).toBe(false);
    expect(vague.floor).toBe(false);
    expect(vague.hazard).toBe(true);

    const precise = extract119FieldsLocally('4号宿舍楼4层402，走廊电瓶车着火，我们2个人，电话13800001111');
    expect(precise.building).toBe(true);
    expect(precise.floor).toBe(true);
    expect(precise.room).toBe(true);
    expect(precise.hazard).toBe(true);
    expect(precise.people).toBe(true);
    expect(precise.phone).toBe(true);
  });

  it('AI 舍友危机劝阻：未讲原因不放行，讲出正确消防原因立即说服并分配安全动作', () => {
    const weak = fallbackRoommateEval('别去，听我的！', 'elevator', {});
    expect(weak.persuaded).toBe(false);

    const good = fallbackRoommateEval('火场坐电梯会断电困梯而且电梯井灌毒烟，跟我走楼梯！', 'elevator', {});
    expect(good.persuaded).toBe(true);
    expect(good.action).toBe('follow');

    const water = fallbackRoommateEval('带电电瓶车泼水会触电！快去北墙拉总闸！', 'water_electric', {});
    expect(water.persuaded).toBe(true);
    expect(water.action).toBe('cut_breaker');

    // 402 门外已知滚烫时绝不允许派舍友去拉走廊电闸
    const safeOverride = fallbackRoommateEval('去北墙拉总闸', null, { dormDoorHot: true, dormDoorSealed: false });
    expect(safeOverride.action).toBe('seal_door');
  });

  it('3D 模拟引擎：指挥 AI 舍友去洗手台湿毛巾，舍友会自动走过去并完成装备', () => {
    let st = createInitialState('corridor_escape');
    // 先唤醒室友
    st = {
      ...st,
      roommateWoken: true,
      companion: { ...st.companion, active: true, x: -1.8, z: 5.4 },
    };

    st = step(
      st,
      {
        ...EMPTY_INPUT,
        roommateOrder: { action: 'wet_towel', replyText: '马上把毛巾浸湿给你！' },
      },
      1 / 60
    );
    expect(st.companion.task).toBe('wet_towel');

    for (let i = 0; i < 180; i++) {
      st = step(st, EMPTY_INPUT, 1 / 60);
      if (st.player.hasWetTowel) break;
    }

    expect(st.player.hasWetTowel).toBe(true);
    expect(st.roommateTasksCompleted).toBe(1);
    expect(st.companion.task).toBe('follow');
  });

  it('防软锁：玩家还在走廊时，即使指挥 AI 舍友去封 402 门缝也不会把玩家锁在门外', () => {
    let st = createInitialState('corridor_escape');
    st = {
      ...st,
      roommateWoken: true,
      leftDormRoom: true,
      player: { ...st.player, x: 3.0, z: 0.2 },
      companion: { ...st.companion, active: true, x: 0.2, z: 3.2 },
      doors: st.doors.map((d) => (d.role === 'dorm' ? { ...d, isOpen: true, openProgress: 1 } : d)),
    };

    st = step(st, { ...EMPTY_INPUT, roommateOrder: { action: 'seal_door' } }, 1 / 60);
    for (let i = 0; i < 60; i++) {
      st = step(st, EMPTY_INPUT, 1 / 60);
    }

    const dormDoor = st.doors.find((d) => d.role === 'dorm')!;
    expect(dormDoor.sealedWithWetTowel).toBe(false);
    expect(st.companion.task).toBe('stay_safe');
  });

  it('在走廊靠近带电火源时自动触发一次惊慌危机事件，劝阻后计入指标且不重复触发', () => {
    let st = createInitialState('corridor_escape');
    st = {
      ...st,
      roommateWoken: true,
      leftDormRoom: true,
      player: { ...st.player, x: 3.4, z: 0.1, crouching: true },
      companion: { ...st.companion, active: true, x: 2.2, z: 0.2 },
      doors: st.doors.map((d) => (d.role === 'dorm' ? { ...d, isOpen: true, openProgress: 1 } : d)),
    };

    st = step(st, EMPTY_INPUT, 1 / 60);
    expect(st.roommateCrisisTriggered).toBe(true);
    expect(st.activeRoommateCrisis).toBe('water_electric');
    expect(st.events.some((e) => e.type === 'roommate_crisis_prompt')).toBe(true);

    st = step(
      st,
      {
        ...EMPTY_INPUT,
        roommateOrder: { action: 'cut_breaker', persuadedCrisis: 'water_electric' },
      },
      1 / 60
    );
    expect(st.roommatePersuadedCount).toBe(1);
    expect(st.activeRoommateCrisis).toBeNull();
    expect(st.decisions.some((d) => d.id === 'persuade_roommate_water_electric')).toBe(true);
  });
});
