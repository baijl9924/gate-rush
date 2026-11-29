import { ScenarioId } from './scenarios';
import { EscapeMetrics, SimState } from '../sim/types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CinematicSfxCue =
  | 'spark'
  | 'ignition'
  | 'alarm'
  | 'outage'
  | 'cough'
  | 'backdraft'
  | 'elevator'
  | 'siren'
  | 'win_chime';

export interface CinematicBeat {
  startSec: number;
  endSec: number;
  clockLabel: string;
  headline: string;
  factTag: string;
  camFrom: Vec3;
  camTo: Vec3;
  lookFrom: Vec3;
  lookTo: Vec3;
  /** 0..1 火焰蔓延倍率（开场从 0 爆发至 1，制造震撼蔓延视觉！） */
  fireScaleFrom?: number;
  fireScaleTo?: number;
  /** 走廊浓烟天花板下沉高度（米） */
  smokeYFrom?: number;
  smokeYTo?: number;
  /** 第一人称眼皮闭合程度（1=完全闭眼黑屏，0=睁眼清晰，模拟凌晨惊醒眨眼！） */
  eyelidFrom?: number;
  eyelidTo?: number;
  /** 镜头惊慌晃动强度（0..1） */
  tremble?: number;
  /** 浓烟呛咳雾霾强度（0..1） */
  chokeExposure?: number;
  /** 红边危险脉动（0..1） */
  dangerPulse?: number;
  /** 强制跳闸断电画面 */
  forcePowerOut?: boolean;
  /** 强制开启手机手电 */
  forceFlashlight?: boolean;
  /** 强制点亮红蓝消防云梯警灯 */
  forceRescueLights?: boolean;
  /** 强制点亮高温门缝火光 */
  forceHotDoorGlow?: boolean;
  /** 本片段起播瞬间的特效粒子与音效触发 */
  sfx?: CinematicSfxCue;
  sparkPos?: Vec3;
}

export interface CinematicSequence {
  id: string;
  kind: 'intro' | 'outro_win' | 'outro_fail';
  badge: string;
  title: string;
  durationSec: number;
  beats: CinematicBeat[];
}

export interface SampledCinematicFrame {
  elapsedSec: number;
  progress: number;
  beatIndex: number;
  beat: CinematicBeat;
  camPos: Vec3;
  lookAt: Vec3;
  fireScale: number;
  smokeY: number;
  eyelid: number;
  tremble: number;
  chokeExposure: number;
  dangerPulse: number;
  forcePowerOut: boolean;
  forceFlashlight: boolean;
  forceRescueLights: boolean;
  forceHotDoorGlow: boolean;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

/**
 * 确定性采样任意时刻 t 的 3D 镜头位置、注视点、火焰蔓延度、烟层高度与眼睑开合状态。
 */
export function sampleCinematicFrame(seq: CinematicSequence, elapsedSec: number): SampledCinematicFrame {
  const tClamped = Math.max(0, Math.min(seq.durationSec, elapsedSec));
  let beatIndex = seq.beats.length - 1;
  for (let i = 0; i < seq.beats.length; i++) {
    if (tClamped < seq.beats[i].endSec || i === seq.beats.length - 1) {
      beatIndex = i;
      break;
    }
  }
  const beat = seq.beats[beatIndex];
  const span = Math.max(0.001, beat.endSec - beat.startSec);
  const localT = smoothstep((tClamped - beat.startSec) / span);

  return {
    elapsedSec: tClamped,
    progress: seq.durationSec > 0 ? tClamped / seq.durationSec : 1,
    beatIndex,
    beat,
    camPos: lerpVec3(beat.camFrom, beat.camTo, localT),
    lookAt: lerpVec3(beat.lookFrom, beat.lookTo, localT),
    fireScale: lerp(beat.fireScaleFrom ?? 1, beat.fireScaleTo ?? 1, localT),
    smokeY: lerp(beat.smokeYFrom ?? 2.35, beat.smokeYTo ?? 2.35, localT),
    eyelid: lerp(beat.eyelidFrom ?? 0, beat.eyelidTo ?? 0, localT),
    tremble: beat.tremble ?? 0,
    chokeExposure: beat.chokeExposure ?? 0.08,
    dangerPulse: beat.dangerPulse ?? 0,
    forcePowerOut: Boolean(beat.forcePowerOut),
    forceFlashlight: Boolean(beat.forceFlashlight),
    forceRescueLights: Boolean(beat.forceRescueLights),
    forceHotDoorGlow: Boolean(beat.forceHotDoorGlow),
  };
}

/**
 * 4 大剧本专属 12 秒实时 3D 一镜到底开场导入动画（火灾起火蔓延 → 凌晨睡梦惊醒眨眼 → 无缝接管第一人称！）
 * 注：场景 4「盲盒突发火情」全程锁定 402 暗室第一人称惊醒，绝不剧透走廊火情！
 */
export function getIntroCinematic(scenarioId: ScenarioId): CinematicSequence {
  if (scenarioId === 'corridor_escape') {
    return {
      id: 'intro_corridor_escape',
      kind: 'intro',
      badge: 'REC · 凌晨火灾实景导入',
      title: '场景 1 · 违规充电电瓶热失控起火',
      durationSec: 12.0,
      beats: [
        {
          startSec: 0,
          endSec: 3.1,
          clockLabel: '02:11:04',
          headline: '4F 东走廊，一台违规飞线充电的电动车电瓶突然爆出电火花！',
          factTag: '真实消防数据：锂电池热失控仅需 15 秒即可蹿出 2 米烈焰并释放剧毒气体',
          camFrom: { x: 6.2, y: 1.25, z: 0.7 },
          camTo: { x: 7.4, y: 1.05, z: 0.25 },
          lookFrom: { x: 9.2, y: 0.5, z: -0.1 },
          lookTo: { x: 9.2, y: 0.85, z: -0.1 },
          fireScaleFrom: 0.06,
          fireScaleTo: 0.58,
          smokeYFrom: 2.95,
          smokeYTo: 2.75,
          tremble: 0.08,
          sfx: 'spark',
          sparkPos: { x: 9.2, y: 0.55, z: -0.1 },
        },
        {
          startSec: 3.1,
          endSec: 6.3,
          clockLabel: '02:13:18',
          headline: '烈火迅速引燃走廊杂物封死东通道，滚滚黑烟沿天花板压顶蔓延！',
          factTag: '真实警示：西侧楼梯口因违规堆放快递纸箱被锁堵，逃生必须扑灭东走廊初火',
          camFrom: { x: 5.4, y: 1.45, z: -0.3 },
          camTo: { x: -3.2, y: 1.25, z: -0.15 },
          lookFrom: { x: 9.2, y: 1.1, z: -0.1 },
          lookTo: { x: -14.8, y: 0.9, z: -0.1 },
          fireScaleFrom: 0.62,
          fireScaleTo: 1.0,
          smokeYFrom: 2.75,
          smokeYTo: 2.45,
          tremble: 0.14,
          chokeExposure: 0.14,
          sfx: 'ignition',
          sparkPos: { x: 9.2, y: 0.8, z: -0.1 },
        },
        {
          startSec: 6.3,
          endSec: 9.4,
          clockLabel: '02:14:47',
          headline: '刺耳火警与焦糊烟味把你从 402 睡梦中骤然呛醒！',
          factTag: '真实统计：高校宿舍凌晨火灾 80% 伤亡源于熟睡中吸入过量 CO 昏迷',
          camFrom: { x: -0.9, y: 0.92, z: 6.9 },
          camTo: { x: -0.25, y: 1.48, z: 7.1 },
          lookFrom: { x: -1.4, y: 0.8, z: 4.5 },
          lookTo: { x: 0, y: 1.25, z: 2.2 },
          fireScaleFrom: 1.0,
          fireScaleTo: 1.0,
          smokeYFrom: 2.45,
          smokeYTo: 2.45,
          eyelidFrom: 1.0,
          eyelidTo: 0.12,
          tremble: 0.34,
          chokeExposure: 0.24,
          dangerPulse: 0.35,
          sfx: 'cough',
        },
        {
          startSec: 9.4,
          endSec: 12.0,
          clockLabel: '02:15:00',
          headline: '黄金逃生窗口仅剩 180 秒——叫醒下铺室友、浸湿毛巾、先试门温！',
          factTag: '即将接管第一人称行动 · 全程按 C 弯腰低姿，按 T 手背测温',
          camFrom: { x: -0.25, y: 1.48, z: 7.1 },
          camTo: { x: 0, y: 1.62, z: 7.2 },
          lookFrom: { x: 0, y: 1.25, z: 2.2 },
          lookTo: { x: 0, y: 1.56, z: 2.2 },
          eyelidFrom: 0.12,
          eyelidTo: 0,
          tremble: 0.08,
          chokeExposure: 0.06,
          sfx: 'alarm',
        },
      ],
    };
  }

  if (scenarioId === 'hot_door_detour') {
    return {
      id: 'intro_hot_door_detour',
      kind: 'intro',
      badge: 'REC · 凌晨火灾实景导入',
      title: '场景 2 · 东楼梯引燃 92°C 与线路跳闸',
      durationSec: 12.0,
      beats: [
        {
          startSec: 0,
          endSec: 3.3,
          clockLabel: '03:36:12',
          headline: '东侧安全楼梯间堆积杂物猛烈起火，防火门背侧瞬间飙升至 92°C！',
          factTag: '真实数据：未测温盲目推开高温门，涌入氧气 0.5 秒内即可引发 600°C 致命轰燃',
          camFrom: { x: 10.6, y: 1.35, z: 0.4 },
          camTo: { x: 12.9, y: 1.15, z: -0.1 },
          lookFrom: { x: 15.2, y: 1.15, z: -0.1 },
          lookTo: { x: 15.2, y: 1.1, z: -0.1 },
          fireScaleFrom: 0.35,
          fireScaleTo: 1.0,
          smokeYFrom: 2.55,
          smokeYTo: 2.22,
          forceHotDoorGlow: true,
          tremble: 0.16,
          dangerPulse: 0.25,
          sfx: 'ignition',
          sparkPos: { x: 12.6, y: 0.7, z: 0.9 },
        },
        {
          startSec: 3.3,
          endSec: 6.5,
          clockLabel: '03:38:29',
          headline: '线路过载骤然跳闸断电！黑烟急速压顶，走廊只剩贴地绿灯闪烁！',
          factTag: '真实规律：火灾常伴断电，浓烟压顶时唯有 1 米以下贴地层保留清净视野',
          camFrom: { x: 6.0, y: 1.35, z: -0.2 },
          camTo: { x: -4.2, y: 0.85, z: -0.1 },
          lookFrom: { x: -9.0, y: 0.75, z: -0.2 },
          lookTo: { x: -14.8, y: 0.65, z: -0.1 },
          fireScaleFrom: 0.8,
          fireScaleTo: 1.0,
          smokeYFrom: 2.22,
          smokeYTo: 2.12,
          forcePowerOut: true,
          tremble: 0.22,
          chokeExposure: 0.18,
          sfx: 'outage',
          sparkPos: { x: 0, y: 2.6, z: -0.1 },
        },
        {
          startSec: 6.5,
          endSec: 9.5,
          clockLabel: '03:39:44',
          headline: '漆黑断电的 402 寝室内，你在刺耳火警与浓烟中剧烈呛醒！',
          factTag: '切记：推每一扇门前都先按 T 手背测温，发现高温立刻改道西侧备用楼梯',
          camFrom: { x: -0.8, y: 0.92, z: 6.8 },
          camTo: { x: -0.2, y: 1.48, z: 7.1 },
          lookFrom: { x: 1.0, y: 1.1, z: 3.5 },
          lookTo: { x: 0, y: 1.25, z: 2.2 },
          eyelidFrom: 1.0,
          eyelidTo: 0.1,
          tremble: 0.36,
          chokeExposure: 0.26,
          dangerPulse: 0.4,
          sfx: 'cough',
        },
        {
          startSec: 9.5,
          endSec: 12.0,
          clockLabel: '03:40:00',
          headline: '线路即将全面跳闸——冷静测温、低姿避险、寻找安全通道！',
          factTag: '即将接管第一人称行动 · 断电后手机手电(L)将自动点亮',
          camFrom: { x: -0.2, y: 1.48, z: 7.1 },
          camTo: { x: 0, y: 1.62, z: 7.2 },
          lookFrom: { x: 0, y: 1.25, z: 2.2 },
          lookTo: { x: 0, y: 1.56, z: 2.2 },
          eyelidFrom: 0.1,
          eyelidTo: 0,
          tremble: 0.1,
          sfx: 'alarm',
        },
      ],
    };
  }

  if (scenarioId === 'shelter_in_place') {
    return {
      id: 'intro_shelter_in_place',
      kind: 'intro',
      badge: 'REC · 凌晨火灾实景导入',
      title: '场景 3 · 402 门外全面爆燃 96°C 封路',
      durationSec: 12.0,
      beats: [
        {
          startSec: 0,
          endSec: 3.4,
          clockLabel: '04:06:15',
          headline: '402 房门正前方走廊突发全面爆燃，烈火直接封死寝室门外！',
          factTag: '真实警示：门体发烫至 96°C 时 90% 的人仍本能推门硬冲，生还率不足 10%',
          camFrom: { x: -4.2, y: 1.1, z: -0.5 },
          camTo: { x: 3.2, y: 1.25, z: -0.3 },
          lookFrom: { x: 0, y: 1.0, z: 0.8 },
          lookTo: { x: 0, y: 1.15, z: 2.2 },
          fireScaleFrom: 0.35,
          fireScaleTo: 1.0,
          smokeYFrom: 2.55,
          smokeYTo: 2.3,
          forceHotDoorGlow: true,
          tremble: 0.22,
          dangerPulse: 0.35,
          sfx: 'ignition',
          sparkPos: { x: 0, y: 0.9, z: -0.2 },
        },
        {
          startSec: 3.4,
          endSec: 6.4,
          clockLabel: '04:08:02',
          headline: '滚烫火光照亮门缝，唯独南侧阳台还保留着通向夜空的清净上风口！',
          factTag: '国家消防救援局铁律：烈火封门绝不强冲！退回室内封门缝、阳台呼救 119',
          camFrom: { x: 0, y: 1.3, z: 3.8 },
          camTo: { x: 0, y: 1.45, z: 7.4 },
          lookFrom: { x: 0, y: 1.4, z: 9.8 },
          lookTo: { x: 0, y: 1.5, z: 9.8 },
          fireScaleFrom: 1.0,
          fireScaleTo: 1.0,
          smokeYFrom: 2.3,
          smokeYTo: 2.3,
          tremble: 0.08,
          sfx: 'alarm',
        },
        {
          startSec: 6.4,
          endSec: 9.4,
          clockLabel: '04:09:38',
          headline: '门外爆裂轰鸣与炙热焦味把你从熟睡中惊醒——门缝正渗出灼红火光！',
          factTag: '致命考题：先按 T 用手背试 402 门温，千万别直接按 F 拉门！',
          camFrom: { x: -0.9, y: 0.92, z: 6.8 },
          camTo: { x: -0.2, y: 1.46, z: 7.1 },
          lookFrom: { x: -0.5, y: 0.85, z: 3.2 },
          lookTo: { x: 0, y: 1.15, z: 2.2 },
          eyelidFrom: 1.0,
          eyelidTo: 0.1,
          forceHotDoorGlow: true,
          tremble: 0.38,
          chokeExposure: 0.22,
          dangerPulse: 0.45,
          sfx: 'cough',
        },
        {
          startSec: 9.4,
          endSec: 12.0,
          clockLabel: '04:10:00',
          headline: '冷静测温 → 叫醒室友 → 湿毛巾封门缝 → 阳台呼救 119 并挥手引梯！',
          factTag: '即将接管第一人称行动 · 门体发烫时切忌强行开门',
          camFrom: { x: -0.2, y: 1.46, z: 7.1 },
          camTo: { x: 0, y: 1.62, z: 7.2 },
          lookFrom: { x: 0, y: 1.15, z: 2.2 },
          lookTo: { x: 0, y: 1.56, z: 2.2 },
          eyelidFrom: 0.1,
          eyelidTo: 0,
          forceHotDoorGlow: true,
          tremble: 0.1,
        },
      ],
    };
  }

  // 场景 4：盲盒突发火情考场 —— 全程 100% 锁定 402 室内惊醒，绝对零剧透走廊火情！
  return {
    id: 'intro_mystery_drill',
    kind: 'intro',
    badge: 'REC · 未知盲盒考场 · 零剧透',
    title: '场景 4 · 凌晨突发未知火警',
    durationSec: 11.2,
    beats: [
      {
        startSec: 0,
        endSec: 3.4,
        clockLabel: '??:??:??',
        headline: '深夜一声闷响惊雷般传来，整栋宿舍楼的火警警报瞬间撕裂漆黑夜空！',
        factTag: '盲盒考场铁律：起火点、高温门位置与逃生/固守路线完全随机，绝无剧透！',
        camFrom: { x: -1.1, y: 0.88, z: 6.7 },
        camTo: { x: -0.75, y: 1.15, z: 6.85 },
        lookFrom: { x: -2.2, y: 0.9, z: 5.2 },
        lookTo: { x: -2.4, y: 0.95, z: 5.4 },
        eyelidFrom: 1.0,
        eyelidTo: 0.25,
        forcePowerOut: true,
        tremble: 0.42,
        chokeExposure: 0.26,
        dangerPulse: 0.38,
        sfx: 'cough',
      },
      {
        startSec: 3.4,
        endSec: 7.2,
        clockLabel: '??:??:??',
        headline: '下铺室友仍在熟睡，东墙洗手台就在身侧，402 房门外传来未知噼啪火声！',
        factTag: '真实火场不会提前告诉你答案——能救你的只有手背测门温与冷静观察',
        camFrom: { x: -0.75, y: 1.15, z: 6.85 },
        camTo: { x: -0.25, y: 1.48, z: 7.05 },
        lookFrom: { x: -2.4, y: 0.95, z: 5.4 },
        lookTo: { x: 3.1, y: 1.0, z: 4.0 },
        eyelidFrom: 0.25,
        eyelidTo: 0.04,
        tremble: 0.24,
        chokeExposure: 0.16,
        sfx: 'alarm',
      },
      {
        startSec: 7.2,
        endSec: 11.2,
        clockLabel: '03:00 倒计时',
        headline: '立刻叫醒室友、浸湿毛巾，亲手按 T 测出 402 门温决定突围还是固守！',
        factTag: '即将接管第一人称盲演 · 180 秒实战生死考验开始',
        camFrom: { x: -0.25, y: 1.48, z: 7.05 },
        camTo: { x: 0, y: 1.62, z: 7.2 },
        lookFrom: { x: 3.1, y: 1.0, z: 4.0 },
        lookTo: { x: 0, y: 1.56, z: 2.2 },
        eyelidFrom: 0.04,
        eyelidTo: 0,
        tremble: 0.08,
      },
    ],
  };
}

/**
 * 演练结束后的 6 秒真实校园火灾案例 3D 对照复盘动画（成功与失败均有对应真实案例！）
 */
export function getOutroCaseCinematic(state: SimState, metrics: EscapeMetrics): CinematicSequence {
  // 1. 失败案例：盲目开门触发轰燃
  if (!metrics.survived && metrics.backdraftTriggered > 0) {
    return {
      id: 'outro_fail_backdraft',
      kind: 'outro_fail',
      badge: '真实校园火灾警示复盘 · 轰燃',
      title: '为何盲推高温门会在 0.5 秒内致命？',
      durationSec: 6.2,
      beats: [
        {
          startSec: 0,
          endSec: 3.0,
          clockLabel: '案例回放 · 盲推火门',
          headline: '门后高温缺氧积聚大量可燃烟气——未试门温一把拉开，冷空气瞬间灌入！',
          factTag: '真实教训：多起楼道亡人火灾中，遇险者贸然开门引发 600°C 轰燃火浪瞬间倒地',
          camFrom: { x: 0, y: 1.45, z: 4.4 },
          camTo: { x: 0, y: 1.38, z: 2.85 },
          lookFrom: { x: 0, y: 1.25, z: 2.2 },
          lookTo: { x: 0, y: 1.2, z: 2.2 },
          forceHotDoorGlow: true,
          tremble: 0.45,
          dangerPulse: 0.85,
          sfx: 'backdraft',
          sparkPos: { x: 0, y: 1.2, z: 2.2 },
        },
        {
          startSec: 3.0,
          endSec: 6.2,
          clockLabel: '保命铁律 · 手背试温',
          headline: '推任何紧闭房门前，务必先用手背轻触门把与门板——烫手绝不开门！',
          factTag: '牢记：用手背（而非手掌）测温可防触电/灼伤抽搐，门烫立刻改道或封门待援',
          camFrom: { x: 0, y: 1.38, z: 2.85 },
          camTo: { x: 0, y: 1.48, z: 5.4 },
          lookFrom: { x: 0, y: 1.2, z: 2.2 },
          lookTo: { x: 0, y: 1.25, z: 2.2 },
          forceHotDoorGlow: true,
          tremble: 0.14,
          dangerPulse: 0.35,
        },
      ],
    };
  }

  // 2. 失败案例：火场误乘电梯（烟囱效应）
  if (!metrics.survived && metrics.elevatorTrapped > 0) {
    return {
      id: 'outro_fail_elevator',
      kind: 'outro_fail',
      badge: '真实校园火灾警示复盘 · 电梯陷阱',
      title: '火场中电梯井为何被称为“夺命烟囱”？',
      durationSec: 6.2,
      beats: [
        {
          startSec: 0,
          endSec: 3.1,
          clockLabel: '案例回放 · 误乘电梯',
          headline: '火灾随时引发配电跳闸困梯，且电梯井高速抽吸浓烟产生剧烈“烟囱效应”！',
          factTag: '真实消防数据：烟气在竖井中垂直上升速度达 3–5 m/s，3 分钟即可灌满轿厢',
          camFrom: { x: 0, y: 1.5, z: 0.4 },
          camTo: { x: 0, y: 1.45, z: -1.75 },
          lookFrom: { x: 0, y: 1.3, z: -2.4 },
          lookTo: { x: 0, y: 1.25, z: -2.4 },
          smokeYFrom: 1.9,
          smokeYTo: 1.12,
          forcePowerOut: true,
          chokeExposure: 0.65,
          dangerPulse: 0.65,
          tremble: 0.35,
          sfx: 'elevator',
        },
        {
          startSec: 3.1,
          endSec: 6.2,
          clockLabel: '保命铁律 · 走防烟楼梯',
          headline: '哪怕电梯仍亮着灯也绝不按下！顺贴地荧光绿「安全出口」走疏散楼梯！',
          factTag: '即将展示本次《火场逃生实战体检单》与逐项改进建议',
          camFrom: { x: 0, y: 0.82, z: -0.4 },
          camTo: { x: 5.5, y: 0.78, z: -0.2 },
          lookFrom: { x: 14.8, y: 0.85, z: -0.1 },
          lookTo: { x: 14.8, y: 0.85, z: -0.1 },
          smokeYFrom: 1.25,
          smokeYTo: 1.25,
          chokeExposure: 0.12,
        },
      ],
    };
  }

  // 3. 失败案例：直立穿烟窒息 / 灼伤 / 超时
  if (!metrics.survived) {
    return {
      id: 'outro_fail_smoke',
      kind: 'outro_fail',
      badge: '真实校园火灾警示复盘 · 浓烟窒息',
      title: '直立 1.62m vs 低姿 0.78m：差这 80 厘米就是生死线',
      durationSec: 6.2,
      beats: [
        {
          startSec: 0,
          endSec: 3.0,
          clockLabel: '直立 1.62m · 毒烟吞没',
          headline: '高温有毒浓烟积聚在楼道上方，直立奔跑吸入 CO 不到 2 分钟即失去行动能力！',
          factTag: '真实消防数据：全国建筑火灾 80% 以上遇难者死于浓烟窒息而非直接烧伤',
          camFrom: { x: -3.0, y: 1.66, z: -0.1 },
          camTo: { x: 1.5, y: 1.64, z: -0.1 },
          lookFrom: { x: 12.0, y: 1.5, z: -0.1 },
          lookTo: { x: 12.0, y: 1.5, z: -0.1 },
          smokeYFrom: 1.28,
          smokeYTo: 1.15,
          chokeExposure: 0.76,
          dangerPulse: 0.55,
          tremble: 0.28,
          sfx: 'cough',
        },
        {
          startSec: 3.0,
          endSec: 6.2,
          clockLabel: '弯腰 0.78m · 清净生路',
          headline: '按 C 弯腰低姿贴地并捂湿毛巾——毒烟吸入骤降 75%，贴地绿灯瞬间清晰！',
          factTag: '即将展示本次《火场逃生实战体检单》，再练一次就能把动作刻进本能',
          camFrom: { x: 1.5, y: 1.55, z: -0.1 },
          camTo: { x: 6.5, y: 0.78, z: -0.2 },
          lookFrom: { x: 14.8, y: 0.75, z: -0.1 },
          lookTo: { x: 14.8, y: 0.75, z: -0.1 },
          smokeYFrom: 1.18,
          smokeYTo: 1.18,
          chokeExposure: 0.1,
          tremble: 0.04,
        },
      ],
    };
  }

  // 4. 成功案例：固守待援获救（场景 3 或盲盒固守分支）
  if (metrics.activeWinGoal === 'shelter_rescue') {
    return {
      id: 'outro_win_shelter',
      kind: 'outro_win',
      badge: '真实高校成功案例对照 · 固守待援',
      title: '你的冷静抉择，重现了高校宿舍“零伤亡获救教科书”！',
      durationSec: 6.0,
      beats: [
        {
          startSec: 0,
          endSec: 3.0,
          clockLabel: '成功复盘 · 封门阻烟',
          headline: '面对门外 96°C 烈火果断放弃强冲，浸湿毛巾严密封堵门缝锁住清净空气！',
          factTag: '真实高校成功案例：某高校宿舍凌晨浓烟封门，4 名同学湿被封缝拒不开门',
          camFrom: { x: 0, y: 0.95, z: 4.5 },
          camTo: { x: 0, y: 1.15, z: 5.8 },
          lookFrom: { x: 0, y: 0.45, z: 2.2 },
          lookTo: { x: 0, y: 1.3, z: 9.8 },
          smokeYFrom: 2.35,
          smokeYTo: 2.35,
          forceRescueLights: true,
          sfx: 'siren',
        },
        {
          startSec: 3.0,
          endSec: 6.0,
          clockLabel: '成功复盘 · 119 云梯定位',
          headline: '在南阳台上风口拨打 119 报清门牌并挥灯引梯，12 分钟全员平安获救！',
          factTag: '你的本次实战规范分 ' + metrics.survivalScore + '/100 · 即将生成高清体检单',
          camFrom: { x: 0, y: 1.25, z: 6.5 },
          camTo: { x: 0, y: 1.48, z: 8.6 },
          lookFrom: { x: 0, y: 1.55, z: 11.5 },
          lookTo: { x: 0, y: 1.7, z: 12.0 },
          forceRescueLights: true,
          sfx: 'win_chime',
        },
      ],
    };
  }

  // 5. 成功案例：规范穿烟/灭火安全撤离（场景 1 / 2 / 盲盒逃生）
  const exitRight = state.player.x >= 0;
  return {
    id: 'outro_win_escape',
    kind: 'outro_win',
    badge: '真实高校成功案例对照 · 规范疏散',
    title: '你的逃生路线，重现了高校宿舍“2 分钟全层零伤亡脱险”！',
    durationSec: 6.0,
    beats: [
      {
        startSec: 0,
        endSec: 3.0,
        clockLabel: '成功复盘 · 低姿穿烟突围',
        headline: metrics.roommateWoken
          ? '第一时间叫醒熟睡室友、手背测温低姿撤离，完美避开电梯与浓烟杀手！'
          : '冷静手背测温、弯腰低姿沿贴地绿灯撤离，成功避开浓烟与火场陷阱！',
        factTag: '真实高校成功案例：某高校男生宿舍违规电瓶起火，学生规范自救 2 分钟全层平安撤离',
        camFrom: { x: exitRight ? 2.5 : -2.5, y: 0.82, z: -0.15 },
        camTo: { x: exitRight ? 10.5 : -10.5, y: 0.82, z: -0.1 },
        lookFrom: { x: exitRight ? 15.2 : -15.2, y: 1.0, z: -0.1 },
        lookTo: { x: exitRight ? 15.2 : -15.2, y: 1.0, z: -0.1 },
        smokeYFrom: 1.65,
        smokeYTo: 1.65,
        chokeExposure: 0.08,
        sfx: 'win_chime',
      },
      {
        startSec: 3.0,
        endSec: 6.0,
        clockLabel: '成功复盘 · 跨入防烟楼梯',
        headline:
          metrics.firesExtinguished > 0
            ? '更用干粉灭火器对准根部彻底扑灭初期明火，为整层同学抢出宝贵通道！'
            : '安全踏入绿色疏散楼梯间，把“测温·湿巾·低姿·关门”真正刻进了肌肉记忆！',
        factTag: `本次耗时 ${metrics.elapsedSec}s · 消防规范分 ${metrics.survivalScore}/100 · 即将生成体检单`,
        camFrom: { x: exitRight ? 10.5 : -10.5, y: 0.88, z: -0.1 },
        camTo: { x: exitRight ? 15.4 : -15.4, y: 1.25, z: -0.1 },
        lookFrom: { x: exitRight ? 17.0 : -17.0, y: 1.2, z: -0.1 },
        lookTo: { x: exitRight ? 17.0 : -17.0, y: 1.2, z: -0.1 },
        smokeYFrom: 1.85,
        smokeYTo: 1.85,
        chokeExposure: 0.04,
      },
    ],
  };
}
