import { VoiceAcousticMode, VoiceClipId } from '../audio/soundEngine';
import { ScenarioId } from './scenarios';
import { EscapeMetrics, SimState } from '../sim/types';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type CinematicSfxCue =
  | 'cinema_boom'
  | 'spark'
  | 'ignition'
  | 'cctv_static'
  | 'phone_vibrate'
  | 'alarm'
  | 'outage'
  | 'cough'
  | 'backdraft'
  | 'water_shock'
  | 'elevator'
  | 'faint_collapse'
  | 'faint_blackout'
  | 'siren'
  | 'win_chime';

export type EndingFxTheme =
  | 'smoke'
  | 'backdraft'
  | 'electric'
  | 'elevator'
  | 'burn'
  | 'rescue_escape'
  | 'rescue_ladder';

export type CinematicVisualMode = 'cinema_doc' | 'cctv' | 'wakeup_phone' | 'case_replay';

export interface PhoneChatMessage {
  /** 从整段动画第几秒弹出（搭配震动与微信提示音！） */
  atSec: number;
  sender: string;
  groupName: string;
  avatarText: string;
  avatarBg: string;
  text: string;
  urgent?: boolean;
}

export interface CinematicBeat {
  startSec: number;
  endSec: number;
  visualMode: CinematicVisualMode;
  clockLabel: string;
  cameraLabel?: string;
  /** 2.39:1 电影级消防科普短片眉标（如“国家消防救援局 · 高校宿舍火场警示实录”） */
  docEyebrow?: string;
  /** 电影科普短片底部三条黄金逃生准则条 */
  docTips?: string[];
  headline: string;
  factTag: string;
  camFrom: Vec3;
  camTo: Vec3;
  lookFrom: Vec3;
  lookTo: Vec3;
  /** 摄像机侧倾翻身角度（弧度：侧卧枕头 ~0.26 → 翻身坐起 0） */
  camRollFrom?: number;
  camRollTo?: number;
  /** 刚醒来时的光学虚焦模糊像素 (px) */
  blurFrom?: number;
  blurTo?: number;
  /** 0..1 火焰蔓延倍率 */
  fireScaleFrom?: number;
  fireScaleTo?: number;
  /** 走廊浓烟天花板下沉高度（米） */
  smokeYFrom?: number;
  smokeYTo?: number;
  /** 眼睑瞬间眨眼闭合度（仅短暂眨眼，绝不长期大片黑屏！） */
  eyelidFrom?: number;
  eyelidTo?: number;
  /** 镜头惊慌晃动强度（0..1） */
  tremble?: number;
  /** 浓烟呛咳雾霾强度（0..1） */
  chokeExposure?: number;
  /** 红边危险脉动（0..1） */
  dangerPulse?: number;
  /** 监控尾段信号雪花干扰强度（0..1） */
  staticNoise?: number;
  forcePowerOut?: boolean;
  forceFlashlight?: boolean;
  forceRescueLights?: boolean;
  forceHotDoorGlow?: boolean;
  sfx?: CinematicSfxCue;
  sparkPos?: Vec3;
}

export interface CinematicSequence {
  id: string;
  kind: 'intro' | 'outro_win' | 'outro_fail';
  /** 结局编号（HE 01–02 / BE 01–05）与专属视效主题，让 7 个结局视觉、音效、讲解彻底不重样！ */
  endingCode?: string;
  fxTheme?: EndingFxTheme;
  badge: string;
  title: string;
  durationSec: number;
  /** 凌晨手机锁屏时间与宿舍微信群炸屏消息（仅开场导入使用） */
  phoneClock?: string;
  phoneDate?: string;
  phoneMessages?: PhoneChatMessage[];
  /** 真实神经网络情感中文角色配音片段 + 物理空间声学滤镜（走廊广播 / 消防扩音喇叭 / 教官直录） */
  voiceClip?: VoiceClipId;
  voiceMode?: VoiceAcousticMode;
  voiceAtSec?: number;
  beats: CinematicBeat[];
}

export interface SampledCinematicFrame {
  elapsedSec: number;
  progress: number;
  beatIndex: number;
  beat: CinematicBeat;
  visualMode: CinematicVisualMode;
  camPos: Vec3;
  lookAt: Vec3;
  camRoll: number;
  blurPx: number;
  fireScale: number;
  smokeY: number;
  eyelid: number;
  tremble: number;
  chokeExposure: number;
  dangerPulse: number;
  staticNoise: number;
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
    visualMode: beat.visualMode,
    camPos: lerpVec3(beat.camFrom, beat.camTo, localT),
    lookAt: lerpVec3(beat.lookFrom, beat.lookTo, localT),
    camRoll: lerp(beat.camRollFrom ?? 0, beat.camRollTo ?? 0, localT),
    blurPx: lerp(beat.blurFrom ?? 0, beat.blurTo ?? 0, localT),
    fireScale: lerp(beat.fireScaleFrom ?? 1, beat.fireScaleTo ?? 1, localT),
    smokeY: lerp(beat.smokeYFrom ?? 2.35, beat.smokeYTo ?? 2.35, localT),
    eyelid: lerp(beat.eyelidFrom ?? 0, beat.eyelidTo ?? 0, localT),
    tremble: beat.tremble ?? 0,
    chokeExposure: beat.chokeExposure ?? 0.06,
    dangerPulse: beat.dangerPulse ?? 0,
    staticNoise: beat.staticNoise ?? 0,
    forcePowerOut: Boolean(beat.forcePowerOut),
    forceFlashlight: Boolean(beat.forceFlashlight),
    forceRescueLights: Boolean(beat.forceRescueLights),
    forceHotDoorGlow: Boolean(beat.forceHotDoorGlow),
  };
}

/**
 * 4 大剧本全沉浸电影级开场导入：
 * 2.39:1 消防科普纪录短片（长走廊推轨运镜 + 权威数据警示 + 黄金三准则）
 * → 4F 高位闭路监控受热断讯 → 凌晨枕边手机微信炸屏 + 模糊睁眼翻身下床零剪辑接管！
 */
export function getIntroCinematic(scenarioId: ScenarioId): CinematicSequence {
  if (scenarioId === 'corridor_escape') {
    return {
      id: 'intro_corridor_escape',
      kind: 'intro',
      badge: 'FIRE SCIENCE FILM · 04F',
      title: '3 分钟宿舍火场逃生 · 电影级科普导入',
      durationSec: 14.4,
      phoneClock: '02:14',
      phoneDate: '11月29日 星期日',
      voiceClip: 'pa_corridor',
      voiceMode: 'intercom',
      voiceAtSec: 8.3,
      phoneMessages: [
        {
          atSec: 7.7,
          sender: '405-阿凯',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '凯',
          avatarBg: '#2563EB',
          text: '卧槽！！外面谁电瓶飞线充电爆火花了！！烧起来了！！',
        },
        {
          atSec: 9.0,
          sender: '4号楼宿管阿姨',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '管',
          avatarBg: '#DC2626',
          text: '@所有人 4楼东走廊着火了！别坐电梯！拉总闸灭火或湿毛巾弯腰快撤！',
          urgent: true,
        },
        {
          atSec: 10.4,
          sender: '403-小陈',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '陈',
          avatarBg: '#D97706',
          text: '402 醒了没有！！走廊全是黑烟！！西楼梯被纸箱堵死了！！',
        },
      ],
      beats: [
        {
          startSec: 0,
          endSec: 2.9,
          visualMode: 'cinema_doc',
          clockLabel: '02:11:04 · 4号楼 4F 走廊',
          docEyebrow: '国家消防救援局 · 高校宿舍火场警示实录',
          headline: '「 3 分钟 · 决定生死 」',
          factTag: '锂电池热失控仅需 30 秒，有毒黑烟 90 秒即可封锁整条 52 米楼道',
          camFrom: { x: 4.5, y: 1.05, z: 0.72 },
          camTo: { x: 10.8, y: 1.15, z: 0.45 },
          lookFrom: { x: 16.2, y: 0.72, z: -0.22 },
          lookTo: { x: 16.2, y: 0.92, z: -0.22 },
          fireScaleFrom: 0.14,
          fireScaleTo: 0.68,
          smokeYFrom: 3.25,
          smokeYTo: 2.95,
          tremble: 0.02,
          chokeExposure: 0.04,
          sfx: 'cinema_boom',
          sparkPos: { x: 16.2, y: 0.55, z: -0.1 },
        },
        {
          startSec: 2.9,
          endSec: 5.8,
          visualMode: 'cinema_doc',
          clockLabel: '02:12:48 · 毒烟沿吊顶蔓延',
          docEyebrow: '致命真相 · 毒烟扩散规律',
          headline: '「 致死元凶不是火，是滚烫毒烟 」',
          factTag: '超 70% 遇难源于高温毒烟窒息——弯腰贴地 0.8 米才留有最后净气',
          docTips: ['01 先拨 119 报清楼栋房号', '02 开门必先手背试门温', '03 湿巾低姿 · 绝不坐电梯'],
          camFrom: { x: 10.8, y: 1.15, z: 0.45 },
          camTo: { x: 5.6, y: 1.98, z: 0.65 },
          lookFrom: { x: 16.2, y: 1.15, z: -0.22 },
          lookTo: { x: 14.8, y: 1.38, z: -0.22 },
          fireScaleFrom: 0.68,
          fireScaleTo: 1.0,
          smokeYFrom: 2.95,
          smokeYTo: 2.48,
          tremble: 0.07,
          chokeExposure: 0.14,
          sfx: 'ignition',
          sparkPos: { x: 16.2, y: 0.85, z: -0.1 },
        },
        {
          startSec: 5.8,
          endSec: 7.3,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  02:13:46',
          cameraLabel: 'CAM-04F-E · 信号受热中断',
          headline: '',
          factTag: '',
          camFrom: { x: 11.2, y: 2.65, z: -1.65 },
          camTo: { x: 12.0, y: 2.55, z: -1.45 },
          lookFrom: { x: 16.2, y: 1.0, z: -0.1 },
          lookTo: { x: 16.2, y: 1.25, z: -0.1 },
          fireScaleFrom: 0.9,
          fireScaleTo: 1.0,
          smokeYFrom: 2.55,
          smokeYTo: 2.35,
          tremble: 0.16,
          chokeExposure: 0.22,
          staticNoise: 0.78,
          sfx: 'cctv_static',
          sparkPos: { x: 16.2, y: 0.8, z: -0.1 },
        },
        {
          startSec: 7.3,
          endSec: 8.5,
          visualMode: 'wakeup_phone',
          clockLabel: '02:14',
          headline: '枕边手机剧烈震动，刺鼻焦味把你从睡梦中呛醒…',
          factTag: '',
          camFrom: { x: -1.15, y: 0.88, z: 6.85 },
          camTo: { x: -1.05, y: 0.94, z: 6.85 },
          lookFrom: { x: -1.5, y: 0.92, z: 4.2 },
          lookTo: { x: -0.4, y: 1.1, z: 2.6 },
          camRollFrom: 0.3,
          camRollTo: 0.22,
          blurFrom: 9,
          blurTo: 3.5,
          eyelidFrom: 0.88,
          eyelidTo: 0.0,
          tremble: 0.26,
          chokeExposure: 0.16,
          dangerPulse: 0.22,
          sfx: 'cough',
        },
        {
          startSec: 8.5,
          endSec: 11.8,
          visualMode: 'wakeup_phone',
          clockLabel: '02:14',
          headline: '楼道火警撕裂夜空！宿舍群消息狂响，门外火光微透…',
          factTag: '',
          camFrom: { x: -1.05, y: 0.94, z: 6.85 },
          camTo: { x: -0.65, y: 1.18, z: 6.95 },
          lookFrom: { x: -0.4, y: 1.1, z: 2.6 },
          lookTo: { x: 0.1, y: 1.25, z: 2.2 },
          camRollFrom: 0.22,
          camRollTo: 0.12,
          blurFrom: 3.5,
          blurTo: 0.5,
          eyelidFrom: 0,
          eyelidTo: 0,
          tremble: 0.16,
          chokeExposure: 0.08,
          dangerPulse: 0.18,
        },
        {
          startSec: 11.8,
          endSec: 14.4,
          visualMode: 'wakeup_phone',
          clockLabel: '02:15',
          headline: '抓起手机翻身下床！叫醒下铺室友，180 秒倒计时开始！',
          factTag: '',
          camFrom: { x: -0.65, y: 1.18, z: 6.95 },
          camTo: { x: 0, y: 1.62, z: 7.6 },
          lookFrom: { x: 0.1, y: 1.25, z: 2.2 },
          lookTo: { x: 0, y: 1.56, z: 2.2 },
          camRollFrom: 0.12,
          camRollTo: 0,
          blurFrom: 0.5,
          blurTo: 0,
          eyelidFrom: 0,
          eyelidTo: 0,
          tremble: 0.08,
          sfx: 'alarm',
        },
      ],
    };
  }

  if (scenarioId === 'hot_door_detour') {
    return {
      id: 'intro_hot_door_detour',
      kind: 'intro',
      badge: 'FIRE SCIENCE FILM · BACKDRAFT',
      title: '防轰燃与断电改道 · 电影级科普导入',
      durationSec: 14.4,
      phoneClock: '03:39',
      phoneDate: '11月29日 星期日',
      voiceClip: 'pa_hot_door',
      voiceMode: 'intercom',
      voiceAtSec: 8.2,
      phoneMessages: [
        {
          atSec: 7.6,
          sender: '406-老周',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '周',
          avatarBg: '#DC2626',
          text: '千万别开东侧楼梯门！！门把烫死人了，里面全是火！！',
          urgent: true,
        },
        {
          atSec: 8.9,
          sender: '4号楼宿管阿姨',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '管',
          avatarBg: '#B91C1C',
          text: '@所有人 走廊马上跳闸断电！开手机手电弯腰往西侧防烟楼梯撤！！',
        },
        {
          atSec: 10.3,
          sender: '401-林林',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '林',
          avatarBg: '#0284C7',
          text: '402 哥们醒了没！浓烟下压特别快，西走廊也有杂物着火！',
        },
      ],
      beats: [
        {
          startSec: 0,
          endSec: 2.9,
          visualMode: 'cinema_doc',
          clockLabel: '03:36:18 · 东防烟楼梯口',
          docEyebrow: '国家消防救援局 · 火场防轰燃警示实录',
          headline: '「 推错一扇门，600°C 轰燃瞬间扑面 」',
          factTag: '密闭起火空间门温可达 90°C 以上——开门前务必用手背轻触门把与门上部',
          camFrom: { x: 17.5, y: 1.12, z: 0.35 },
          camTo: { x: 21.4, y: 1.18, z: -0.25 },
          lookFrom: { x: 26.0, y: 1.05, z: -0.1 },
          lookTo: { x: 26.0, y: 1.05, z: -0.1 },
          fireScaleFrom: 0.45,
          fireScaleTo: 0.98,
          smokeYFrom: 2.75,
          smokeYTo: 2.35,
          forceHotDoorGlow: true,
          tremble: 0.05,
          sfx: 'cinema_boom',
          sparkPos: { x: 21.5, y: 0.7, z: 0.9 },
        },
        {
          startSec: 2.9,
          endSec: 5.6,
          visualMode: 'cinema_doc',
          clockLabel: '03:38:10 · 全楼跳闸断电',
          docEyebrow: '断电黑暗 · 逆向突围铁律',
          headline: '「 断电黑暗中，试温与贴地绿灯救命 」',
          factTag: '发现东出口发烫或被火封死，果断转身沿贴地荧光绿标改道西侧防烟楼梯',
          docTips: ['01 手背试温防回燃轰燃', '02 按 L 键开启手机手电', '03 贴地绿标引导安全楼梯'],
          camFrom: { x: 18.0, y: 1.55, z: 0.2 },
          camTo: { x: 8.0, y: 0.92, z: 0.15 },
          lookFrom: { x: -25.7, y: 0.72, z: -0.1 },
          lookTo: { x: -25.7, y: 0.65, z: -0.1 },
          smokeYFrom: 2.35,
          smokeYTo: 2.15,
          forcePowerOut: true,
          forceHotDoorGlow: true,
          tremble: 0.08,
          sfx: 'outage',
          sparkPos: { x: 0, y: 2.6, z: -0.1 },
        },
        {
          startSec: 5.6,
          endSec: 7.2,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  03:38:48',
          cameraLabel: 'CAM-04F-E · 配电跳闸断讯',
          headline: '',
          factTag: '',
          camFrom: { x: 20.5, y: 2.55, z: -1.6 },
          camTo: { x: 21.6, y: 2.45, z: -1.35 },
          lookFrom: { x: 26.0, y: 1.05, z: -0.1 },
          lookTo: { x: 21.5, y: 0.85, z: 0.9 },
          smokeYFrom: 2.2,
          smokeYTo: 2.08,
          forcePowerOut: true,
          forceHotDoorGlow: true,
          staticNoise: 0.85,
          tremble: 0.2,
          sfx: 'cctv_static',
        },
        {
          startSec: 7.2,
          endSec: 8.4,
          visualMode: 'wakeup_phone',
          clockLabel: '03:39',
          headline: '漆黑断电的寝室里，枕边手机疯狂震动亮起…',
          factTag: '',
          camFrom: { x: -1.1, y: 0.9, z: 6.85 },
          camTo: { x: -0.95, y: 0.98, z: 6.85 },
          lookFrom: { x: -1.2, y: 0.95, z: 4.4 },
          lookTo: { x: 0, y: 1.15, z: 2.2 },
          camRollFrom: 0.28,
          camRollTo: 0.2,
          blurFrom: 9,
          blurTo: 3,
          eyelidFrom: 0.88,
          eyelidTo: 0,
          tremble: 0.28,
          chokeExposure: 0.18,
          dangerPulse: 0.26,
          sfx: 'cough',
        },
        {
          startSec: 8.4,
          endSec: 11.8,
          visualMode: 'wakeup_phone',
          clockLabel: '03:39',
          headline: '东侧楼梯门已经烫手，门后有大火！开门前务必先试门把手！',
          factTag: '',
          camFrom: { x: -0.95, y: 0.98, z: 6.85 },
          camTo: { x: -0.55, y: 1.24, z: 7.0 },
          lookFrom: { x: 0, y: 1.15, z: 2.2 },
          lookTo: { x: 0, y: 1.35, z: 2.2 },
          camRollFrom: 0.2,
          camRollTo: 0.1,
          blurFrom: 3,
          blurTo: 0.4,
          tremble: 0.18,
        },
        {
          startSec: 11.8,
          endSec: 14.4,
          visualMode: 'wakeup_phone',
          clockLabel: '03:40',
          headline: '翻身下床！保持冷静，测温避险突围西侧防烟楼梯！',
          factTag: '',
          camFrom: { x: -0.55, y: 1.24, z: 7.0 },
          camTo: { x: 0, y: 1.62, z: 7.6 },
          lookFrom: { x: 0, y: 1.35, z: 2.2 },
          lookTo: { x: 0, y: 1.56, z: 2.2 },
          camRollFrom: 0.1,
          camRollTo: 0,
          blurFrom: 0.4,
          blurTo: 0,
          tremble: 0.08,
          sfx: 'alarm',
        },
      ],
    };
  }

  if (scenarioId === 'shelter_in_place') {
    return {
      id: 'intro_shelter_in_place',
      kind: 'intro',
      badge: 'FIRE SCIENCE FILM · SHELTER',
      title: '浓烟关门与阳台待援 · 电影级科普导入',
      durationSec: 14.4,
      phoneClock: '04:09',
      phoneDate: '11月29日 星期日',
      voiceClip: 'pa_shelter',
      voiceMode: 'intercom',
      voiceAtSec: 8.2,
      phoneMessages: [
        {
          atSec: 7.6,
          sender: '405-阿凯',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '凯',
          avatarBg: '#DC2626',
          text: '402 门口整个烧起来了！！火海封死走廊了！！千万别出来！！',
          urgent: true,
        },
        {
          atSec: 8.9,
          sender: '4号楼宿管阿姨',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '管',
          avatarBg: '#B91C1C',
          text: '@402 先用手背摸门温！滚烫绝不开门！湿毛巾堵死门缝去阳台打 119！',
        },
        {
          atSec: 10.3,
          sender: '119 应急联动短信',
          groupName: '消防接警中心',
          avatarText: '119',
          avatarBg: '#EA580C',
          text: '云梯消防车已出动，请被困人员在阳台上风口挥手晃动手机灯光！',
        },
      ],
      beats: [
        {
          startSec: 0,
          endSec: 2.9,
          visualMode: 'cinema_doc',
          clockLabel: '04:06:15 · 402 门外封火',
          docEyebrow: '国家消防救援局 · 浓烟关门待援实录',
          headline: '「 浓烟关门 · 固守待援同样能生还 」',
          factTag: '门外走廊已被大火与毒烟封死时，盲目硬冲生还率极低——反锁防烟门才是生机',
          camFrom: { x: -6.2, y: 1.15, z: -0.8 },
          camTo: { x: -2.8, y: 1.35, z: -0.4 },
          lookFrom: { x: 0, y: 0.95, z: 0.8 },
          lookTo: { x: 0, y: 1.1, z: 2.0 },
          fireScaleFrom: 0.4,
          fireScaleTo: 1.0,
          smokeYFrom: 2.65,
          smokeYTo: 2.28,
          forceHotDoorGlow: true,
          tremble: 0.08,
          dangerPulse: 0.25,
          sfx: 'cinema_boom',
          sparkPos: { x: 0, y: 0.9, z: -0.2 },
        },
        {
          startSec: 2.9,
          endSec: 5.6,
          visualMode: 'cinema_doc',
          clockLabel: '04:07:45 · 402 封门与阳台',
          docEyebrow: '被困自救 · 黄金三步法',
          headline: '「 绝不跳楼，也不躲无窗卫生间 」',
          factTag: '湿毛巾封死门缝隔烟，立即拨打 119 报清房号，到阳台窗口挥灯等待消防云梯',
          docTips: ['01 湿毛巾塞紧门底防烟', '02 拨 119 报清楼栋与 402', '03 去南阳台晃灯等待云梯'],
          camFrom: { x: -1.8, y: 1.42, z: 4.6 },
          camTo: { x: 1.6, y: 1.48, z: 7.2 },
          lookFrom: { x: 0, y: 1.25, z: 2.2 },
          lookTo: { x: 0, y: 1.25, z: 9.6 },
          forceHotDoorGlow: true,
          tremble: 0.04,
          sfx: 'ignition',
        },
        {
          startSec: 5.6,
          endSec: 7.2,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  04:08:52',
          cameraLabel: 'CAM-04F-C · 高温过载断讯',
          headline: '',
          factTag: '',
          camFrom: { x: -4.2, y: 2.55, z: -1.65 },
          camTo: { x: -2.8, y: 2.42, z: -1.3 },
          lookFrom: { x: 0, y: 1.1, z: 2.0 },
          lookTo: { x: 0, y: 1.25, z: 2.2 },
          smokeYFrom: 2.25,
          smokeYTo: 2.05,
          forceHotDoorGlow: true,
          staticNoise: 0.85,
          dangerPulse: 0.4,
          tremble: 0.22,
          sfx: 'cctv_static',
        },
        {
          startSec: 7.2,
          endSec: 8.4,
          visualMode: 'wakeup_phone',
          clockLabel: '04:09',
          headline: '炙热红光正从 402 门缝渗进寝室，手机在枕边狂震！',
          factTag: '',
          camFrom: { x: -1.1, y: 0.9, z: 6.85 },
          camTo: { x: -0.95, y: 0.98, z: 6.85 },
          lookFrom: { x: -0.5, y: 0.95, z: 3.4 },
          lookTo: { x: 0, y: 1.1, z: 2.2 },
          camRollFrom: 0.3,
          camRollTo: 0.2,
          blurFrom: 9,
          blurTo: 3,
          eyelidFrom: 0.88,
          eyelidTo: 0,
          forceHotDoorGlow: true,
          tremble: 0.28,
          dangerPulse: 0.35,
          sfx: 'cough',
        },
        {
          startSec: 8.4,
          endSec: 11.8,
          visualMode: 'wakeup_phone',
          clockLabel: '04:09',
          headline: '门外爆裂轰鸣震耳欲聋——千万别本能伸手直接拉门！',
          factTag: '',
          camFrom: { x: -0.95, y: 0.98, z: 6.85 },
          camTo: { x: -0.55, y: 1.25, z: 7.0 },
          lookFrom: { x: 0, y: 1.1, z: 2.2 },
          lookTo: { x: 0, y: 1.32, z: 2.2 },
          camRollFrom: 0.2,
          camRollTo: 0.1,
          blurFrom: 3,
          blurTo: 0.4,
          forceHotDoorGlow: true,
          tremble: 0.18,
          dangerPulse: 0.28,
        },
        {
          startSec: 11.8,
          endSec: 14.4,
          visualMode: 'wakeup_phone',
          clockLabel: '04:10',
          headline: '翻身下床！先按 T 测门温确认险情，冷静封门退守阳台！',
          factTag: '',
          camFrom: { x: -0.55, y: 1.25, z: 7.0 },
          camTo: { x: 0, y: 1.62, z: 7.6 },
          lookFrom: { x: 0, y: 1.32, z: 2.2 },
          lookTo: { x: 0, y: 1.56, z: 2.2 },
          camRollFrom: 0.1,
          camRollTo: 0,
          blurFrom: 0.4,
          blurTo: 0,
          forceHotDoorGlow: true,
          tremble: 0.08,
          sfx: 'alarm',
        },
      ],
    };
  }

  // 场景 4：盲盒突发火情考场 —— 全程 100% 锁定 402 室内（z > 2.2），绝不剧透走廊火情！
  return {
    id: 'intro_mystery_drill',
    kind: 'intro',
    badge: 'FIRE SCIENCE FILM · MYSTERY DRILL',
    title: '真实火场盲演 · 电影级零剧透导入',
    durationSec: 12.8,
    phoneClock: '02:47',
    phoneDate: '11月29日 星期日',
    voiceClip: 'pa_mystery',
    voiceMode: 'intercom',
    voiceAtSec: 5.5,
    phoneMessages: [
      {
        atSec: 4.8,
        sender: '4号楼宿管阿姨',
        groupName: '4号楼4层互助群 (68)',
        avatarText: '管',
        avatarBg: '#DC2626',
        text: '@所有人 4楼突发火警！楼道监控全断了！大家快自查门温！',
        urgent: true,
      },
      {
        atSec: 6.2,
        sender: '405-阿凯',
        groupName: '4号楼4层互助群 (68)',
        avatarText: '凯',
        avatarBg: '#7C3AED',
        text: '外面全是黑烟根本看不清哪儿起火了！402 千万先试门温再决定跑不跑！',
      },
      {
        atSec: 7.8,
        sender: '校园安全中心',
        groupName: '紧急预警广播',
        avatarText: '警',
        avatarBg: '#0284C7',
        text: '请立即叫醒同寝室友、浸湿毛巾，严禁乘坐电梯！',
      },
    ],
    beats: [
      {
        startSec: 0,
        endSec: 2.8,
        visualMode: 'cinema_doc',
        clockLabel: '02:46:50 · 402 盲演考核',
        docEyebrow: '真实火场盲演 · 零剧透临场考核',
        headline: '「 真实火灾，从没有标准答案 」',
        factTag: '楼道监控全线中断，起火点、门温与逃生通道全未知——唯有亲手判断才能生还',
        docTips: ['01 先叫醒室友 + 浸湿毛巾', '02 开门必先按 T 手背试温', '03 小火快跑 · 浓烟关门'],
        camFrom: { x: -2.8, y: 1.85, z: 8.2 },
        camTo: { x: 1.8, y: 1.52, z: 7.6 },
        lookFrom: { x: 0, y: 1.25, z: 2.3 },
        lookTo: { x: 0, y: 1.18, z: 2.3 },
        forcePowerOut: true,
        tremble: 0.04,
        chokeExposure: 0.08,
        sfx: 'cinema_boom',
      },
      {
        startSec: 2.8,
        endSec: 4.3,
        visualMode: 'cctv',
        clockLabel: '2026-11-29  02:47:??',
        cameraLabel: 'CAM-04F · SIGNAL LOST（无画面）',
        headline: '',
        factTag: '',
        camFrom: { x: -1.1, y: 0.9, z: 6.85 },
        camTo: { x: -1.08, y: 0.9, z: 6.85 },
        lookFrom: { x: 0, y: 1.2, z: 2.3 },
        lookTo: { x: 0, y: 1.2, z: 2.3 },
        forcePowerOut: true,
        staticNoise: 0.95,
        eyelidFrom: 0.9,
        eyelidTo: 0.85,
        sfx: 'cctv_static',
      },
      {
        startSec: 4.3,
        endSec: 6.0,
        visualMode: 'wakeup_phone',
        clockLabel: '02:47',
        headline: '深夜一声闷响，全楼火警炸响，枕边手机瞬间亮屏狂震！',
        factTag: '',
        camFrom: { x: -1.1, y: 0.9, z: 6.85 },
        camTo: { x: -0.9, y: 1.0, z: 6.9 },
        lookFrom: { x: -2.2, y: 0.95, z: 5.3 },
        lookTo: { x: -1.6, y: 1.0, z: 4.5 },
        camRollFrom: 0.3,
        camRollTo: 0.2,
        blurFrom: 9,
        blurTo: 3,
        eyelidFrom: 0.85,
        eyelidTo: 0,
        forcePowerOut: true,
        tremble: 0.3,
        chokeExposure: 0.18,
        dangerPulse: 0.3,
        sfx: 'cough',
      },
      {
        startSec: 6.0,
        endSec: 10.0,
        visualMode: 'wakeup_phone',
        clockLabel: '02:47',
        headline: '下铺室友仍在熟睡，门外起火点与门温完全未知！',
        factTag: '',
        camFrom: { x: -0.9, y: 1.0, z: 6.9 },
        camTo: { x: -0.45, y: 1.32, z: 7.05 },
        lookFrom: { x: -1.6, y: 1.0, z: 4.5 },
        lookTo: { x: 0, y: 1.35, z: 2.2 },
        camRollFrom: 0.2,
        camRollTo: 0.08,
        blurFrom: 3,
        blurTo: 0.4,
        tremble: 0.16,
        sfx: 'alarm',
      },
      {
        startSec: 10.0,
        endSec: 12.8,
        visualMode: 'wakeup_phone',
        clockLabel: '02:47',
        headline: '抓起手机翻身下床！一切靠你亲手试门温判断生死！',
        factTag: '',
        camFrom: { x: -0.45, y: 1.32, z: 7.05 },
        camTo: { x: 0, y: 1.62, z: 7.6 },
        lookFrom: { x: 0, y: 1.35, z: 2.2 },
        lookTo: { x: 0, y: 1.56, z: 2.2 },
        camRollFrom: 0.08,
        camRollTo: 0,
        blurFrom: 0.4,
        blurTo: 0,
        tremble: 0.08,
      },
    ],
  };
}

/**
 * 演练结束后的 3D 大结局电影动画：
 * - 成功脱险 / 云梯获救：真实室外夜空校园广场 + 红砖 4 号宿舍楼外立面 + 红蓝爆闪 3D 消防云梯车 + 消防员扩音器配音迎候！
 * - 演练遇险：对应真实火灾警示 3D 复盘 + 沉稳教官中文配音复盘！
 */
export function getOutroCaseCinematic(state: SimState, metrics: EscapeMetrics): CinematicSequence {
  const px = state.player.x;
  const pz = state.player.z;
  const py = Math.max(0.75, state.player.floorY + state.player.eyeY);
  const fwdX = -Math.sin(state.player.yaw);
  const fwdZ = -Math.cos(state.player.yaw);
  const lookAheadX = px + fwdX * 5.2;
  const lookAheadZ = pz + fwdZ * 5.2;

  // =========================================================================
  // BE 02 · 盲推 94°C 404 起火门 · 600°C 轰燃冲击波掀翻（炽白→橙红爆闪 + 独立教官轰燃剖析）
  // =========================================================================
  if (!metrics.survived && metrics.backdraftTriggered > 0) {
    return {
      id: 'outro_fail_backdraft',
      kind: 'outro_fail',
      endingCode: 'BE 02',
      fxTheme: 'backdraft',
      badge: 'BE 02 · 盲门轰燃结局',
      title: '高温轰燃火浪半秒掀翻——盲推滚烫火门的致命代价',
      durationSec: 12.8,
      voiceClip: 'ending_be02_backdraft',
      voiceMode: 'direct',
      voiceAtSec: 3.6,
      beats: [
        {
          startSec: 0,
          endSec: 1.9,
          visualMode: 'case_replay',
          clockLabel: '0.5 秒轰燃冲击 · 炽热火浪爆闪',
          headline: '未试门温一把拉开滚烫的 404 起火门——富燃烟气遇冷空气瞬间爆燃，烈焰扑面掀飞！',
          factTag: '炽白火光与冲击波在 0.5 秒内击垮平衡感，耳朵剧烈蜂鸣…',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px - fwdX * 1.15, y: 0.78, z: pz - fwdZ * 1.15 },
          lookFrom: { x: -9.2, y: 1.25, z: -2.36 },
          lookTo: { x: -9.2, y: 1.05, z: -2.36 },
          camRollFrom: 0,
          camRollTo: 0.48,
          blurFrom: 2.0,
          blurTo: 11,
          eyelidFrom: 0.08,
          eyelidTo: 0.52,
          forceHotDoorGlow: true,
          tremble: 0.78,
          chokeExposure: 0.7,
          dangerPulse: 1.0,
          sfx: 'backdraft',
          sparkPos: { x: -9.2, y: 1.25, z: -2.1 },
        },
        {
          startSec: 1.9,
          endSec: 4.1,
          visualMode: 'case_replay',
          clockLabel: '仰摔倒地 · 视野由红转黑',
          headline: '你被热浪掀翻重重摔在西走廊瓷砖上，耳鸣渐远，眼皮沉重闭合…',
          factTag: '真实案例剖析：密闭起火房间内积聚高浓度未燃气体，盲开门即刻诱发回燃爆燃',
          camFrom: { x: px - fwdX * 1.15, y: 0.78, z: pz - fwdZ * 1.15 },
          camTo: { x: px - fwdX * 1.35, y: 0.22, z: pz - fwdZ * 1.35 },
          lookFrom: { x: -9.2, y: 1.05, z: -2.36 },
          lookTo: { x: -9.2, y: 0.45, z: -2.36 },
          camRollFrom: 0.48,
          camRollTo: 1.08,
          blurFrom: 11,
          blurTo: 16,
          eyelidFrom: 0.52,
          eyelidTo: 1.0,
          forceHotDoorGlow: true,
          tremble: 0.14,
          chokeExposure: 0.96,
          dangerPulse: 0.55,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.1,
          endSec: 12.8,
          visualMode: 'case_replay',
          clockLabel: '教官专项剖析 · 手背试温防轰燃',
          headline: '开任何紧闭的门之前，先用手背碰一下门把手和门的上部——烫手就绝不开门！',
          factTag: '用手背而不是手心：遇烫会本能缩回、不易烫伤抓握的手掌；门烫就改道或关门待援',
          camFrom: { x: -5.2, y: 1.48, z: 0.45 },
          camTo: { x: -9.2, y: 1.28, z: -0.9 },
          lookFrom: { x: -9.2, y: 1.18, z: -2.36 },
          lookTo: { x: -9.2, y: 1.12, z: -2.36 },
          forceHotDoorGlow: true,
          tremble: 0.04,
          chokeExposure: 0.06,
          dangerPulse: 0.25,
        },
      ],
    };
  }

  // =========================================================================
  // BE 03 · 泼水扑救带电电瓶火 · 220V 高压电弧频闪击穿（青白电弧频闪 + 高压电击音效 + 专属电气灭火讲解）
  // =========================================================================
  if (!metrics.survived && metrics.waterShocked > 0) {
    return {
      id: 'outro_fail_electric',
      kind: 'outro_fail',
      endingCode: 'BE 03',
      fxTheme: 'electric',
      badge: 'BE 03 · 湿水触电结局',
      title: '220V 强电弧顺水柱击穿——带电火源严禁泼水！',
      durationSec: 13.8,
      voiceClip: 'ending_be03_electric',
      voiceMode: 'direct',
      voiceAtSec: 3.6,
      beats: [
        {
          startSec: 0,
          endSec: 2.0,
          visualMode: 'case_replay',
          clockLabel: '220V 导电击穿 · 强电弧爆闪痉挛',
          headline: '一盆自来水泼向带电违规飞线电瓶瞬间导电爆闪！220V 电流与锂电蒸汽将你狠狠震倒！',
          factTag: '青白电弧撕裂视野，全身肌肉瞬间痉挛失衡向后栽倒…',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px - 0.85, y: 0.72, z: pz + 0.45 },
          lookFrom: { x: 16.2, y: 0.65, z: -0.1 },
          lookTo: { x: 16.2, y: 0.55, z: -0.1 },
          camRollFrom: 0,
          camRollTo: -0.52,
          blurFrom: 2.5,
          blurTo: 11.5,
          eyelidFrom: 0.08,
          eyelidTo: 0.6,
          tremble: 0.85,
          chokeExposure: 0.72,
          dangerPulse: 0.92,
          sfx: 'water_shock',
          sparkPos: { x: 15.6, y: 0.72, z: -0.1 },
        },
        {
          startSec: 2.0,
          endSec: 4.1,
          visualMode: 'case_replay',
          clockLabel: '电击昏厥 · 意识中断',
          headline: '你重重摔倒在积水与火星交错的走廊瓷砖上，耳畔只剩电流滋滋声逐渐沉入黑暗…',
          factTag: '真实火灾警示：带电电器与电动车锂电池起火严禁用水浇，易触发触电与爆燃双杀',
          camFrom: { x: px - 0.85, y: 0.72, z: pz + 0.45 },
          camTo: { x: px - 1.05, y: 0.22, z: pz + 0.55 },
          lookFrom: { x: 16.2, y: 0.55, z: -0.1 },
          lookTo: { x: 16.2, y: 0.35, z: -0.1 },
          camRollFrom: -0.52,
          camRollTo: -1.04,
          blurFrom: 11.5,
          blurTo: 16,
          eyelidFrom: 0.6,
          eyelidTo: 1.0,
          chokeExposure: 0.96,
          dangerPulse: 0.35,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.1,
          endSec: 13.8,
          visualMode: 'case_replay',
          clockLabel: '教官专项剖析 · 先断电再处置',
          headline: '正确处置：火还小时先拉「⚡配电总闸」断电，再用灭火器对准火焰根部；火势变大就立即撤离、报警。',
          factTag: '应急管理部：电器起火先切断电源，不可直接泼水；断电后锂电池可大量用水降温，火大不要恋战',
          camFrom: { x: 10.2, y: 1.48, z: -0.3 },
          camTo: { x: 7.0, y: 1.25, z: 0.35 },
          lookFrom: { x: 10.4, y: 1.42, z: -2.28 },
          lookTo: { x: 6.2, y: 0.85, z: -2.15 },
          chokeExposure: 0.06,
          tremble: 0.03,
        },
      ],
    };
  }

  // =========================================================================
  // BE 04 · 火场误乘电梯 · 断电困梯与烟囱效应倒灌（全楼断电骤暗红闪 + 电梯困梯轰鸣 + 专属防烟楼梯讲解）
  // =========================================================================
  if (!metrics.survived && metrics.elevatorTrapped > 0) {
    return {
      id: 'outro_fail_elevator',
      kind: 'outro_fail',
      endingCode: 'BE 04',
      fxTheme: 'elevator',
      badge: 'BE 04 · 烟囱困梯结局',
      title: '全楼跳闸断电困梯 + 竖井烟囱毒烟 30 秒灌满',
      durationSec: 14.2,
      voiceClip: 'ending_be04_elevator',
      voiceMode: 'direct',
      voiceAtSec: 3.7,
      beats: [
        {
          startSec: 0,
          endSec: 2.2,
          visualMode: 'case_replay',
          clockLabel: '断电骤黑 · 电梯井毒烟倾泻倒灌',
          headline: '踏近电梯门瞬间全楼跳闸漆黑！电梯井化身垂直烟囱，浓稠毒烟从门缝疯狂倾泻压顶！',
          factTag: '应急红灯微弱闪烁，视野在数秒内被窒息黑烟吞没，双腿发软瘫倒…',
          camFrom: { x: 0, y: 1.52, z: -0.45 },
          camTo: { x: 0, y: 0.82, z: -1.48 },
          lookFrom: { x: 0, y: 1.35, z: -2.4 },
          lookTo: { x: 0, y: 1.05, z: -2.4 },
          camRollFrom: 0,
          camRollTo: 0.34,
          blurFrom: 2.0,
          blurTo: 10.5,
          eyelidFrom: 0.14,
          eyelidTo: 0.58,
          smokeYFrom: 1.65,
          smokeYTo: 0.95,
          forcePowerOut: true,
          chokeExposure: 0.85,
          dangerPulse: 0.78,
          tremble: 0.36,
          sfx: 'elevator',
        },
        {
          startSec: 2.2,
          endSec: 4.2,
          visualMode: 'case_replay',
          clockLabel: '困梯窒息 · 意识沉入漆黑',
          headline: '你贴着冰冷的金属电梯门无力滑落，微弱心跳声逐渐消失在断电与毒烟中…',
          factTag: '真实消防数据：毒烟在电梯竖井内上升速度高达 3–5 m/s，火场乘梯九死一生',
          camFrom: { x: 0, y: 0.82, z: -1.48 },
          camTo: { x: 0.15, y: 0.22, z: -1.58 },
          lookFrom: { x: 0, y: 1.05, z: -2.4 },
          lookTo: { x: 0, y: 0.42, z: -2.4 },
          camRollFrom: 0.34,
          camRollTo: 0.98,
          blurFrom: 10.5,
          blurTo: 16,
          eyelidFrom: 0.58,
          eyelidTo: 1.0,
          forcePowerOut: true,
          chokeExposure: 0.96,
          dangerPulse: 0.35,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.2,
          endSec: 14.2,
          visualMode: 'case_replay',
          clockLabel: '教官专项剖析 · 弃电梯走防烟楼梯',
          headline: '哪怕电梯按键仍亮着也绝不乘坐！弯腰顺贴地荧光绿「安全出口」直奔防烟楼梯间！',
          factTag: '铁律记忆：防烟楼梯间有防火门隔烟与自然通风，是高层宿舍唯一可靠的垂直生命线',
          camFrom: { x: 0.2, y: 0.9, z: -0.5 },
          camTo: { x: 17.5, y: 0.82, z: -0.15 },
          lookFrom: { x: 25.4, y: 0.85, z: -0.1 },
          lookTo: { x: 26.2, y: 0.6, z: -0.1 },
          smokeYFrom: 1.32,
          smokeYTo: 1.32,
          chokeExposure: 0.08,
          tremble: 0.03,
        },
      ],
    };
  }

  // =========================================================================
  // BE 05 · 强冲未扑灭明火 · 500°C 热浪灼伤昏迷（炽红热浪边缘 + 爆燃音效 + 安全距干粉扫射讲解）
  // =========================================================================
  if (!metrics.survived && metrics.finalHealth <= 0 && metrics.finalOxygen > 0) {
    return {
      id: 'outro_fail_burn',
      kind: 'outro_fail',
      endingCode: 'BE 05',
      fxTheme: 'burn',
      badge: 'BE 05 · 热浪灼伤结局',
      title: '高温明火热辐射击倒——切勿抱侥幸硬冲火场！',
      durationSec: 13.6,
      voiceClip: 'ending_be05_burn',
      voiceMode: 'direct',
      voiceAtSec: 3.6,
      beats: [
        {
          startSec: 0,
          endSec: 2.0,
          visualMode: 'case_replay',
          clockLabel: '高温热浪扑面 · 呼吸道灼伤',
          headline: '未扑灭东走廊阻路电瓶明火强行贴墙硬闯，炙热火舌与高温辐射瞬间灼伤呼吸道！',
          factTag: '滚烫火星四溅，视野在炽红热浪中剧烈摇晃失焦…',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px - fwdX * 0.75, y: 0.7, z: pz - fwdZ * 0.75 },
          lookFrom: { x: 16.2, y: 0.92, z: -0.1 },
          lookTo: { x: 16.2, y: 0.65, z: -0.1 },
          camRollFrom: 0,
          camRollTo: 0.44,
          blurFrom: 2.0,
          blurTo: 11,
          eyelidFrom: 0.1,
          eyelidTo: 0.6,
          tremble: 0.62,
          chokeExposure: 0.74,
          dangerPulse: 0.96,
          sfx: 'ignition',
          sparkPos: { x: 16.2, y: 0.9, z: -0.1 },
        },
        {
          startSec: 2.0,
          endSec: 4.1,
          visualMode: 'case_replay',
          clockLabel: '热厥倒地 · 意识中断',
          headline: '你重重摔倒在跳动火光映照的走廊地面上，眼皮沉重闭合，意识坠入黑暗…',
          factTag: '真实消防准则：火源周边 1.5 米内空气可达数百摄氏度，吸入一口即致气道水肿',
          camFrom: { x: px - fwdX * 0.75, y: 0.7, z: pz - fwdZ * 0.75 },
          camTo: { x: px - fwdX * 0.95, y: 0.22, z: pz - fwdZ * 0.95 },
          lookFrom: { x: 16.2, y: 0.65, z: -0.1 },
          lookTo: { x: 16.2, y: 0.42, z: -0.1 },
          camRollFrom: 0.44,
          camRollTo: 1.04,
          blurFrom: 11,
          blurTo: 16,
          eyelidFrom: 0.6,
          eyelidTo: 1.0,
          chokeExposure: 0.95,
          dangerPulse: 0.48,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.1,
          endSec: 13.6,
          visualMode: 'case_replay',
          clockLabel: '教官专项剖析 · 小火可扑，大火快逃',
          headline: '火在可控范围内才扑救：断电后站在 2 米外对准火根喷射；火势变大，立即改道或退回房间关门待援。',
          factTag: '铁律记忆：小火快灭、大火快跑；若走廊已被大火封死，果断退回 402 湿巾封门待援',
          camFrom: { x: 6.2, y: 1.3, z: -0.8 },
          camTo: { x: 10.8, y: 1.15, z: -0.15 },
          lookFrom: { x: 6.2, y: 0.85, z: -2.15 },
          lookTo: { x: 16.2, y: 0.68, z: -0.1 },
          chokeExposure: 0.06,
          tremble: 0.03,
        },
      ],
    };
  }

  // =========================================================================
  // BE 01 · 浓烟一氧化碳缺氧昏迷倒地（冷灰管状黑视 + 2680Hz 耳鸣 + 1.62m→0.76m 低姿清净层对照教学！）
  // =========================================================================
  if (!metrics.survived) {
    return {
      id: 'outro_fail_smoke',
      kind: 'outro_fail',
      endingCode: 'BE 01',
      fxTheme: 'smoke',
      badge: 'BE 01 · 毒烟窒息结局',
      title: '耳鸣、黑视、双腿失力——火场一氧化碳昏迷前 4 秒',
      durationSec: 14.5,
      voiceClip: 'ending_be01_smoke',
      voiceMode: 'direct',
      voiceAtSec: 3.8,
      beats: [
        {
          startSec: 0,
          endSec: 2.2,
          visualMode: 'case_replay',
          clockLabel: '昏迷前 4 秒 · 缺氧眩晕耳鸣',
          headline: '高频耳鸣嗡响、胸口窒息、四周视野向瞳孔中心发黑收窄——剧毒浓烟正剥夺你的意识！',
          factTag: '真实生理体验：站立吸入 CO 与 HCN 毒烟数口后，先眩晕耳鸣与管状黑视，双腿瞬间发软',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px + fwdX * 0.45, y: Math.max(0.65, py - 0.58), z: pz + fwdZ * 0.45 },
          lookFrom: { x: lookAheadX, y: py - 0.1, z: lookAheadZ },
          lookTo: { x: lookAheadX, y: 0.65, z: lookAheadZ },
          camRollFrom: 0,
          camRollTo: 0.3,
          blurFrom: 1.5,
          blurTo: 9.5,
          eyelidFrom: 0.12,
          eyelidTo: 0.56,
          smokeYFrom: Math.min(1.45, state.smokeCeilingY),
          smokeYTo: 1.12,
          chokeExposure: 0.8,
          dangerPulse: 0.62,
          tremble: 0.34,
          sfx: 'faint_collapse',
        },
        {
          startSec: 2.2,
          endSec: 4.5,
          visualMode: 'case_replay',
          clockLabel: '失力侧倒 · 意识坠入黑暗',
          headline: '你重重摔倒在冰冷的走廊瓷砖上，绿色的安全出口近在咫尺，眼皮却沉重地彻底合上…',
          factTag: '国家消防救援局：火场浓烟含有毒气体，吸入一口往往就会丧失行动能力——弯腰低姿、湿毛巾捂口鼻',
          camFrom: { x: px + fwdX * 0.45, y: Math.max(0.65, py - 0.58), z: pz + fwdZ * 0.45 },
          camTo: { x: px + fwdX * 0.65, y: 0.22, z: pz + fwdZ * 0.65 },
          lookFrom: { x: lookAheadX, y: 0.65, z: lookAheadZ },
          lookTo: { x: 25.4, y: 0.42, z: -0.1 },
          camRollFrom: 0.3,
          camRollTo: 1.06,
          blurFrom: 9.5,
          blurTo: 16,
          eyelidFrom: 0.56,
          eyelidTo: 1.0,
          smokeYFrom: 1.12,
          smokeYTo: 1.1,
          chokeExposure: 0.96,
          dangerPulse: 0.25,
          tremble: 0.06,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.5,
          endSec: 14.5,
          visualMode: 'case_replay',
          clockLabel: '教官专项剖析 · 1.62m 死线 vs 0.76m 清净生路',
          headline: '镜头从站立毒烟层缓缓俯降至 0.76m——弯腰贴地并捂紧湿毛巾，前方安全出口瞬间清晰！',
          factTag: '铁律记忆：高温毒烟密度轻永远贴顶聚集，压低身姿走在清净层才能保住清醒走出火场',
          camFrom: { x: 4.0, y: 1.62, z: -0.1 },
          camTo: { x: 13.5, y: 0.76, z: -0.15 },
          lookFrom: { x: 25.4, y: 0.78, z: -0.1 },
          lookTo: { x: 25.4, y: 0.76, z: -0.1 },
          smokeYFrom: 1.18,
          smokeYTo: 1.18,
          chokeExposure: 0.08,
          tremble: 0.03,
        },
      ],
    };
  }

  // =========================================================================
  // HE 02 · 生还结局（封门待援）：402 关门封缝 + 报警 + 阳台示意，119 云梯救援
  // =========================================================================
  if (metrics.activeWinGoal === 'shelter_rescue') {
    return {
      id: 'outro_win_shelter',
      kind: 'outro_win',
      endingCode: 'HE 02',
      fxTheme: 'rescue_ladder',
      badge: 'HE 02 · 生还结局 · 封门待援',
      title: '关门封缝、报警、阳台示意——消防云梯抵达 402 阳台',
      durationSec: 13.2,
      voiceClip: 'ending_he02_ladder',
      voiceMode: 'megaphone',
      voiceAtSec: 1.8,
      beats: [
        {
          startSec: 0,
          endSec: 2.6,
          visualMode: 'case_replay',
          clockLabel: '04:12 · 402 严密封门 · 南阳台挥灯引梯',
          headline: '湿毛巾封住 402 门缝挡住烟气，阳台外红蓝警灯亮起，消防云梯车已到楼下。',
          factTag: '门外火大无法撤离时：关紧房门、湿物堵缝，到阳台或窗口呼救，夜间用手电示意（江苏消防等官方提示）',
          camFrom: { x: -0.6, y: 1.38, z: 5.4 },
          camTo: { x: 0.2, y: 1.56, z: 8.85 },
          lookFrom: { x: 0.0, y: 1.25, z: 9.8 },
          lookTo: { x: 1.6, y: -0.2, z: 16.5 },
          smokeYFrom: 2.35,
          smokeYTo: 2.35,
          forceRescueLights: true,
          sfx: 'siren',
        },
        {
          startSec: 2.6,
          endSec: 6.6,
          visualMode: 'case_replay',
          clockLabel: '04:15 · 镂空钢架液压云梯凌空接应',
          headline: '银色钢架液压云梯稳稳架上 402 阳台吊篮！消防员全程护送你与室友平稳降至安全地面！',
          factTag: '冷静决策赢得黄金救援窗口：远离走廊毒烟与回燃风险，安全完成高空缓降',
          camFrom: { x: -5.4, y: 2.35, z: 13.8 },
          camTo: { x: -4.8, y: -0.25, z: 19.2 },
          lookFrom: { x: 0.8, y: 0.85, z: 12.8 },
          lookTo: { x: 1.2, y: -0.35, z: 16.2 },
          forceRescueLights: true,
          chokeExposure: 0,
          sfx: 'win_chime',
        },
        {
          startSec: 6.6,
          endSec: 13.2,
          visualMode: 'case_replay',
          clockLabel: '04:18 · 4 号宿舍楼外全员零伤亡会合',
          headline: '双脚踏上楼下广场，消防员与室友平安会合。路被封住时，留在关好门的房间等待救援同样是正确答案。',
          factTag: `牢记「小火快跑、浓烟关门」，被困时到阳台呼救，切勿跳楼`,
          camFrom: { x: -4.8, y: -0.25, z: 22.8 },
          camTo: { x: 4.8, y: 1.55, z: 23.8 },
          lookFrom: { x: 0.6, y: 0.85, z: 13.4 },
          lookTo: { x: 0.4, y: 1.75, z: 12.0 },
          forceRescueLights: true,
          chokeExposure: 0,
        },
      ],
    };
  }

  // =========================================================================
  // HE 01 · 生还结局（及时撤离）：冲破 1F 推杆安全门 · 楼下广场消防车接应
  // =========================================================================
  const exitRight = state.player.x >= 0;
  return {
    id: 'outro_win_escape',
    kind: 'outro_win',
    endingCode: 'HE 01',
    fxTheme: 'rescue_escape',
    badge: 'HE 01 · 生还结局 · 及时撤离',
    title: '冲破 1F 推杆安全门，夜空下重型消防车已在广场接应！',
    durationSec: 12.6,
    voiceClip: 'ending_he01_escape',
    voiceMode: 'megaphone',
    voiceAtSec: 2.0,
    beats: [
      {
        startSec: 0,
        endSec: 2.4,
        visualMode: 'case_replay',
        clockLabel: '4F → 1F · 冲破推杆安全门',
        headline: metrics.roommateWoken
          ? '带着室友一路沿 3D 防烟混凝土楼梯奔至 1F，奋力撞开绿色推杆逃生门冲入夜风！'
          : '顺贴地绿灯沿 3D 防烟混凝土楼梯一口气冲至 1F，奋力撞开推杆安全门冲向室外！',
        factTag: '消防规范要点：防烟楼梯间严禁堆放杂物，1F 推杆安全门一撞即开直通广场',
        camFrom: { x: exitRight ? 27.3 : -27.3, y: -0.25, z: -0.1 },
        camTo: { x: exitRight ? 31.9 : -31.9, y: -1.55, z: -0.1 },
        lookFrom: { x: exitRight ? 32.45 : -32.45, y: -1.35, z: -0.1 },
        lookTo: { x: exitRight ? 32.45 : -32.45, y: -1.35, z: -0.1 },
        smokeYFrom: 1.85,
        smokeYTo: 1.85,
        chokeExposure: 0.04,
        sfx: 'siren',
      },
      {
        startSec: 2.4,
        endSec: 6.4,
        visualMode: 'case_replay',
        clockLabel: '校园广场 · 消防云梯车红蓝警灯接应',
        headline: metrics.firesExtinguished > 0
          ? '趁火小断电扑灭、全程低姿撤离！消防车已到 4 号楼外，消防员挥手迎接。'
          : '新鲜夜风扑面而来！消防员在 4 号宿舍楼外广场接应，你避开了全部火场陷阱。',
        factTag: metrics.roommateWoken
          ? '你第一时间叫醒的 402 室友已随你在楼下安全警戒线外平安会合！'
          : '小提示：下次演练别忘了顺手摇醒下铺室友，一同带离火场！',
        camFrom: { x: -5.8, y: -0.75, z: 23.0 },
        camTo: { x: 1.8, y: 0.35, z: 24.0 },
        lookFrom: { x: 0.6, y: 0.45, z: 14.2 },
        lookTo: { x: 0.6, y: 1.05, z: 13.0 },
        forceRescueLights: true,
        chokeExposure: 0,
        sfx: 'win_chime',
      },
      {
        startSec: 6.4,
        endSec: 12.6,
        visualMode: 'case_replay',
        clockLabel: '全员平安脱险 · 教科书级火场自救',
        headline: `全程仅耗时 ${metrics.elapsedSec} 秒安全撤出 4 号宿舍楼！规范评分 ${metrics.survivalScore}/100`,
        factTag: metrics.called119
          ? '生还要点：先报警 · 叫醒同伴 · 试门把手 · 低姿避烟 · 不坐电梯 · 走防烟楼梯'
          : '下次别忘了：发现火情第一时间拨打 119，讲清楼栋、楼层、房号',
        camFrom: { x: 1.8, y: 0.35, z: 24.0 },
        camTo: { x: 6.8, y: 2.45, z: 22.8 },
        lookFrom: { x: 0.6, y: 1.05, z: 13.0 },
        lookTo: { x: 0.2, y: 1.8, z: 12.2 },
        forceRescueLights: true,
        chokeExposure: 0,
      },
    ],
  };
}


export type EndingId =
  | 'outro_win_escape'
  | 'outro_win_shelter'
  | 'outro_fail_smoke'
  | 'outro_fail_backdraft'
  | 'outro_fail_electric'
  | 'outro_fail_elevator'
  | 'outro_fail_burn';

export interface EndingCatalogItem {
  id: EndingId;
  code: string;
  category: 'win' | 'fail';
  tag: string;
  title: string;
  triggerHint: string;
  durationLabel: string;
}

/**
 * 全部 7 个可分支达成的 3D 实景结局（2 个生还结局 + 5 个致命警示结局；不含必看开场导入）
 */
export const ENDING_CATALOG: readonly EndingCatalogItem[] = [
  {
    id: 'outro_win_escape',
    code: 'HE 01',
    category: 'win',
    tag: '生还结局 · 及时撤离',
    title: '冲破 1F 推杆门 · 楼下广场消防车接应',
    triggerHint: '报警、叫醒室友、试门把手；趁火小断电扑灭（或从畅通的楼梯）低姿撤到 1F',
    durationLabel: '12.6s',
  },
  {
    id: 'outro_win_shelter',
    code: 'HE 02',
    category: 'win',
    tag: '生还结局 · 封门待援',
    title: '402 关门封缝 · 阳台示意等到 119 云梯',
    triggerHint: '路被封死时退回 402：关门、湿毛巾封门缝、报警，到阳台挥手电示意位置',
    durationLabel: '13.2s',
  },
  {
    id: 'outro_fail_smoke',
    code: 'BE 01',
    category: 'fail',
    tag: '毒烟窒息结局',
    title: '浓烟一氧化碳缺氧昏迷倒地（耳鸣·黑视·侧倾闭眼）',
    triggerHint: '进入浓烟走廊后站立或疾跑不弯腰，血氧归零触发真实昏迷动画',
    durationLabel: '14.5s',
  },
  {
    id: 'outro_fail_backdraft',
    code: 'BE 02',
    category: 'fail',
    tag: '盲门轰燃结局',
    title: '没试门就推开发烫的 404 起火门 · 火焰扑面',
    triggerHint: '走到西走廊北墙「404 起火寝室门」，没试门把手直接推门',
    durationLabel: '12.8s',
  },
  {
    id: 'outro_fail_electric',
    code: 'BE 03',
    category: 'fail',
    tag: '湿水触电结局',
    title: '泼水扑救带电电瓶火 · 220V 强电弧击穿昏迷',
    triggerHint: '未拉北墙配电总闸前，直接端起走廊蓝色接水盆泼向电瓶火',
    durationLabel: '13.8s',
  },
  {
    id: 'outro_fail_elevator',
    code: 'BE 04',
    category: 'fail',
    tag: '烟囱困梯结局',
    title: '火场误乘电梯 · 断电困梯与烟囱毒烟倒灌',
    triggerHint: '走出 402 房门后直接尝试乘坐走廊北墙正中的电梯',
    durationLabel: '14.2s',
  },
  {
    id: 'outro_fail_burn',
    code: 'BE 05',
    category: 'fail',
    tag: '热浪灼伤结局',
    title: '强冲未扑灭明火 · 高温热浪灼伤倒地昏迷',
    triggerHint: '在火势还没扑灭时，直接硬闯东走廊燃烧的电瓶车',
    durationLabel: '13.6s',
  },
];

export const ENDING_ID_SET: ReadonlySet<string> = new Set(ENDING_CATALOG.map((e) => e.id));

/** 根据演练最终指标解析对应的结局档案项（用于勘验档案页展示已解锁结局徽章） */
export function resolveEndingItem(metrics: EscapeMetrics): EndingCatalogItem {
  let id: EndingId;
  if (!metrics.survived && metrics.backdraftTriggered > 0) id = 'outro_fail_backdraft';
  else if (!metrics.survived && metrics.waterShocked > 0) id = 'outro_fail_electric';
  else if (!metrics.survived && metrics.elevatorTrapped > 0) id = 'outro_fail_elevator';
  else if (!metrics.survived && metrics.finalHealth <= 0 && metrics.finalOxygen > 0) id = 'outro_fail_burn';
  else if (!metrics.survived) id = 'outro_fail_smoke';
  else if (metrics.activeWinGoal === 'shelter_rescue') id = 'outro_win_shelter';
  else id = 'outro_win_escape';
  return ENDING_CATALOG.find((e) => e.id === id) ?? ENDING_CATALOG[0];
}

/**
 * 供「火场 7 大结局图鉴」按结局 ID 直接在真实 Three.js WebGL 引擎中即时演算放映任意结局（供玩家复盘与评委速览！）
 */
export function buildPreviewCinematic(
  endingId: EndingId,
  baseState: SimState
): { state: SimState; sequence: CinematicSequence } {
  const state: SimState = {
    ...baseState,
    finished: true,
    roommateWoken: true,
    player: { ...baseState.player },
    doors: baseState.doors.map((d) => ({ ...d })),
  };

  const baseMetrics: EscapeMetrics = {
    scenarioId: 'corridor_escape',
    seed: baseState.seed,
    activeWinGoal: 'reach_exit',
    mysteryVariant: null,
    survived: false,
    failReason: null,
    elapsedSec: 52.4,
    remainingSec: 127.6,
    survivalScore: 95,
    finalOxygen: 82,
    finalHealth: 100,
    crouchRatioPct: 92,
    usedWetTowel: true,
    roommateWoken: true,
    neighborWarned: true,
    breakerCut: true,
    waterShocked: 0,
    closedDoorBehind: true,
    doorsTestedCount: 2,
    hotDoorsAvoided: 1,
    backdraftTriggered: 0,
    elevatorTrapped: 0,
    alarmPulled: true,
    firesExtinguished: 1,
    doorSealed: false,
    called119: true,
    call119Quality: 'precise',
    call119AtSec: 12.4,
    futileFirefight: false,
    fireOutOfControl: false,
    checkpointRetries: 0,
    roommatePersuadedCount: 0,
    roommateTasksCompleted: 0,
    goodDecisions: 7,
    fatalMistakes: 0,
  };

  if (endingId === 'outro_win_escape') {
    state.survived = true;
    state.player.x = 31.6;
    return {
      state,
      sequence: getOutroCaseCinematic(state, { ...baseMetrics, survived: true, activeWinGoal: 'reach_exit' }),
    };
  }
  if (endingId === 'outro_win_shelter') {
    state.survived = true;
    state.called119 = true;
    state.balconyWindowOpen = true;
    state.activeWinGoal = 'shelter_rescue';
    if (state.doors[0]) state.doors[0].sealedWithWetTowel = true;
    return {
      state,
      sequence: getOutroCaseCinematic(state, {
        ...baseMetrics,
        survived: true,
        activeWinGoal: 'shelter_rescue',
        doorSealed: true,
        called119: true,
      }),
    };
  }
  if (endingId === 'outro_fail_backdraft') {
    state.player = { ...state.player, x: -9.2, z: -1.0, yaw: 0, eyeY: 1.55 };
    return {
      state,
      sequence: getOutroCaseCinematic(state, {
        ...baseMetrics,
        survived: false,
        backdraftTriggered: 1,
        finalHealth: 0,
      }),
    };
  }
  if (endingId === 'outro_fail_electric') {
    state.player = { ...state.player, x: 10.8, z: 0.5, yaw: -Math.PI / 2, eyeY: 1.55 };
    return {
      state,
      sequence: getOutroCaseCinematic(state, {
        ...baseMetrics,
        survived: false,
        waterShocked: 1,
        finalHealth: 0,
      }),
    };
  }
  if (endingId === 'outro_fail_elevator') {
    state.player = { ...state.player, x: 0, z: -1.0, yaw: 0, eyeY: 1.55 };
    return {
      state,
      sequence: getOutroCaseCinematic(state, {
        ...baseMetrics,
        survived: false,
        elevatorTrapped: 1,
        finalOxygen: 0,
      }),
    };
  }
  if (endingId === 'outro_fail_burn') {
    state.player = { ...state.player, x: 14.0, z: -0.1, yaw: -Math.PI / 2, eyeY: 1.45 };
    return {
      state,
      sequence: getOutroCaseCinematic(state, {
        ...baseMetrics,
        survived: false,
        finalHealth: 0,
        finalOxygen: 78,
      }),
    };
  }

  // outro_fail_smoke
  state.player = { ...state.player, x: 3.4, z: -0.1, yaw: -Math.PI / 2, eyeY: 1.62 };
  state.smokeCeilingY = 1.28;
  return {
    state,
    sequence: getOutroCaseCinematic(state, {
      ...baseMetrics,
      survived: false,
      finalOxygen: 0,
      finalHealth: 100,
    }),
  };
}
