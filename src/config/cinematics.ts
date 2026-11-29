import { VoiceAcousticMode, VoiceClipId } from '../audio/soundEngine';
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
  | 'cctv_static'
  | 'phone_vibrate'
  | 'alarm'
  | 'outage'
  | 'cough'
  | 'backdraft'
  | 'elevator'
  | 'faint_collapse'
  | 'faint_blackout'
  | 'siren'
  | 'win_chime';

export type CinematicVisualMode = 'cctv' | 'wakeup_phone' | 'case_replay';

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
 * 4 大剧本全沉浸第一人称开场（CCTV 高位监控目击起火断讯 → 凌晨枕边手机微信炸屏 + 歪躺模糊睁眼 + 翻身下床零剪辑接管！）
 */
export function getIntroCinematic(scenarioId: ScenarioId): CinematicSequence {
  if (scenarioId === 'corridor_escape') {
    return {
      id: 'intro_corridor_escape',
      kind: 'intro',
      badge: 'CAM-04F-EAST',
      title: '4号宿舍楼 4F 凌晨实景',
      durationSec: 11.4,
      phoneClock: '02:14',
      phoneDate: '11月29日 星期日',
      voiceClip: 'pa_corridor',
      voiceMode: 'intercom',
      voiceAtSec: 5.1,
      phoneMessages: [
        {
          atSec: 4.4,
          sender: '405-阿凯',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '凯',
          avatarBg: '#2563EB',
          text: '卧槽！！外面谁电瓶飞线充电爆火花了！！烧起来了！！',
        },
        {
          atSec: 5.7,
          sender: '4号楼宿管阿姨',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '管',
          avatarBg: '#DC2626',
          text: '@所有人 4楼东走廊着火了！别坐电梯！拉总闸灭火或湿毛巾弯腰快撤！',
          urgent: true,
        },
        {
          atSec: 7.1,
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
          endSec: 2.3,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  02:11:04',
          cameraLabel: 'CAM-04F-E · 东走廊监控',
          headline: '',
          factTag: '',
          camFrom: { x: 4.8, y: 2.58, z: -1.75 },
          camTo: { x: 5.4, y: 2.52, z: -1.6 },
          lookFrom: { x: 9.2, y: 0.45, z: -0.1 },
          lookTo: { x: 9.2, y: 0.75, z: -0.1 },
          fireScaleFrom: 0.08,
          fireScaleTo: 0.72,
          smokeYFrom: 2.95,
          smokeYTo: 2.68,
          tremble: 0.04,
          sfx: 'spark',
          sparkPos: { x: 9.2, y: 0.55, z: -0.1 },
        },
        {
          startSec: 2.3,
          endSec: 4.1,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  02:13:26',
          cameraLabel: 'CAM-04F-E · 信号受热干扰',
          headline: '',
          factTag: '',
          camFrom: { x: 5.4, y: 2.52, z: -1.6 },
          camTo: { x: 6.2, y: 2.42, z: -1.35 },
          lookFrom: { x: 9.2, y: 0.75, z: -0.1 },
          lookTo: { x: 9.2, y: 1.25, z: -0.1 },
          fireScaleFrom: 0.72,
          fireScaleTo: 1.0,
          smokeYFrom: 2.68,
          smokeYTo: 2.32,
          tremble: 0.16,
          chokeExposure: 0.25,
          staticNoise: 0.75,
          sfx: 'ignition',
          sparkPos: { x: 9.2, y: 0.8, z: -0.1 },
        },
        {
          startSec: 4.1,
          endSec: 5.2,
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
          tremble: 0.28,
          chokeExposure: 0.18,
          dangerPulse: 0.25,
          sfx: 'cctv_static',
        },
        {
          startSec: 5.2,
          endSec: 8.8,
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
          tremble: 0.18,
          chokeExposure: 0.1,
          dangerPulse: 0.2,
          sfx: 'cough',
        },
        {
          startSec: 8.8,
          endSec: 11.4,
          visualMode: 'wakeup_phone',
          clockLabel: '02:15',
          headline: '抓起手机翻身下床！叫醒下铺室友，180 秒倒计时开始！',
          factTag: '',
          camFrom: { x: -0.65, y: 1.18, z: 6.95 },
          camTo: { x: 0, y: 1.62, z: 7.2 },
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
      badge: 'CAM-04F-STAIR',
      title: '东侧防烟楼梯间火情实景',
      durationSec: 11.4,
      phoneClock: '03:39',
      phoneDate: '11月29日 星期日',
      voiceClip: 'pa_hot_door',
      voiceMode: 'intercom',
      voiceAtSec: 5.1,
      phoneMessages: [
        {
          atSec: 4.4,
          sender: '406-老周',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '周',
          avatarBg: '#DC2626',
          text: '千万别开东侧楼梯门！！门把烫死人了，里面全是火！！',
          urgent: true,
        },
        {
          atSec: 5.8,
          sender: '4号楼宿管阿姨',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '管',
          avatarBg: '#B91C1C',
          text: '@所有人 走廊马上跳闸断电！开手机手电弯腰往西侧防烟楼梯撤！！',
        },
        {
          atSec: 7.1,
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
          endSec: 2.2,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  03:36:18',
          cameraLabel: 'CAM-04F-E · 东楼梯口监控',
          headline: '',
          factTag: '',
          camFrom: { x: 10.4, y: 2.55, z: -1.7 },
          camTo: { x: 11.6, y: 2.48, z: -1.45 },
          lookFrom: { x: 15.2, y: 1.1, z: -0.1 },
          lookTo: { x: 15.2, y: 1.05, z: -0.1 },
          fireScaleFrom: 0.4,
          fireScaleTo: 1.0,
          smokeYFrom: 2.55,
          smokeYTo: 2.15,
          forceHotDoorGlow: true,
          tremble: 0.08,
          sfx: 'ignition',
          sparkPos: { x: 12.6, y: 0.7, z: 0.9 },
        },
        {
          startSec: 2.2,
          endSec: 4.0,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  03:38:42',
          cameraLabel: 'CAM-04F-E · 配电跳闸断讯',
          headline: '',
          factTag: '',
          camFrom: { x: 11.6, y: 2.48, z: -1.45 },
          camTo: { x: 12.2, y: 2.4, z: -1.2 },
          lookFrom: { x: 15.2, y: 1.05, z: -0.1 },
          lookTo: { x: 12.6, y: 0.85, z: 0.9 },
          smokeYFrom: 2.15,
          smokeYTo: 2.05,
          forcePowerOut: true,
          forceHotDoorGlow: true,
          staticNoise: 0.85,
          tremble: 0.22,
          sfx: 'outage',
          sparkPos: { x: 0, y: 2.6, z: -0.1 },
        },
        {
          startSec: 4.0,
          endSec: 5.2,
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
          tremble: 0.3,
          chokeExposure: 0.2,
          dangerPulse: 0.3,
          sfx: 'cctv_static',
        },
        {
          startSec: 5.2,
          endSec: 8.8,
          visualMode: 'wakeup_phone',
          clockLabel: '03:39',
          headline: '东侧楼梯门已被烈火引燃至 92°C！推门前务必先测温！',
          factTag: '',
          camFrom: { x: -0.95, y: 0.98, z: 6.85 },
          camTo: { x: -0.55, y: 1.24, z: 7.0 },
          lookFrom: { x: 0, y: 1.15, z: 2.2 },
          lookTo: { x: 0, y: 1.35, z: 2.2 },
          camRollFrom: 0.2,
          camRollTo: 0.1,
          blurFrom: 3,
          blurTo: 0.4,
          tremble: 0.2,
          sfx: 'cough',
        },
        {
          startSec: 8.8,
          endSec: 11.4,
          visualMode: 'wakeup_phone',
          clockLabel: '03:40',
          headline: '翻身下床！保持冷静，测温避险突围西侧防烟楼梯！',
          factTag: '',
          camFrom: { x: -0.55, y: 1.24, z: 7.0 },
          camTo: { x: 0, y: 1.62, z: 7.2 },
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
      badge: 'CAM-04F-MID',
      title: '402 门外走廊爆燃封门实景',
      durationSec: 11.4,
      phoneClock: '04:09',
      phoneDate: '11月29日 星期日',
      voiceClip: 'pa_shelter',
      voiceMode: 'intercom',
      voiceAtSec: 5.1,
      phoneMessages: [
        {
          atSec: 4.4,
          sender: '405-阿凯',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '凯',
          avatarBg: '#DC2626',
          text: '402 门口整个烧起来了！！火海封死走廊了！！千万别出来！！',
          urgent: true,
        },
        {
          atSec: 5.8,
          sender: '4号楼宿管阿姨',
          groupName: '4号楼4层互助群 (68)',
          avatarText: '管',
          avatarBg: '#B91C1C',
          text: '@402 先用手背摸门温！滚烫绝不开门！湿毛巾堵死门缝去阳台打 119！',
        },
        {
          atSec: 7.2,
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
          endSec: 2.3,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  04:06:15',
          cameraLabel: 'CAM-04F-C · 402门外监控',
          headline: '',
          factTag: '',
          camFrom: { x: -4.4, y: 2.52, z: -1.7 },
          camTo: { x: -3.2, y: 2.46, z: -1.45 },
          lookFrom: { x: 0, y: 0.9, z: 0.6 },
          lookTo: { x: 0, y: 1.1, z: 2.0 },
          fireScaleFrom: 0.35,
          fireScaleTo: 1.0,
          smokeYFrom: 2.55,
          smokeYTo: 2.25,
          forceHotDoorGlow: true,
          tremble: 0.14,
          dangerPulse: 0.3,
          sfx: 'ignition',
          sparkPos: { x: 0, y: 0.9, z: -0.2 },
        },
        {
          startSec: 2.3,
          endSec: 4.1,
          visualMode: 'cctv',
          clockLabel: '2026-11-29  04:08:50',
          cameraLabel: 'CAM-04F-C · 高温过载断讯',
          headline: '',
          factTag: '',
          camFrom: { x: -3.2, y: 2.46, z: -1.45 },
          camTo: { x: -2.5, y: 2.35, z: -1.1 },
          lookFrom: { x: 0, y: 1.1, z: 2.0 },
          lookTo: { x: 0, y: 1.25, z: 2.2 },
          smokeYFrom: 2.25,
          smokeYTo: 2.05,
          forceHotDoorGlow: true,
          staticNoise: 0.85,
          dangerPulse: 0.45,
          tremble: 0.25,
          sfx: 'cctv_static',
        },
        {
          startSec: 4.1,
          endSec: 5.3,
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
          tremble: 0.32,
          dangerPulse: 0.38,
          sfx: 'cough',
        },
        {
          startSec: 5.3,
          endSec: 8.8,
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
          tremble: 0.2,
          dangerPulse: 0.3,
        },
        {
          startSec: 8.8,
          endSec: 11.4,
          visualMode: 'wakeup_phone',
          clockLabel: '04:10',
          headline: '翻身下床！先按 T 测门温确认险情，冷静封门退守阳台！',
          factTag: '',
          camFrom: { x: -0.55, y: 1.25, z: 7.0 },
          camTo: { x: 0, y: 1.62, z: 7.2 },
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
    badge: 'CAM-04F · SIGNAL LOST',
    title: '凌晨未知突发火警（盲演）',
    durationSec: 10.6,
    phoneClock: '02:47',
    phoneDate: '11月29日 星期日',
    voiceClip: 'pa_mystery',
    voiceMode: 'intercom',
    voiceAtSec: 3.4,
    phoneMessages: [
      {
        atSec: 2.3,
        sender: '4号楼宿管阿姨',
        groupName: '4号楼4层互助群 (68)',
        avatarText: '管',
        avatarBg: '#DC2626',
        text: '@所有人 4楼突发火警！楼道监控全断了！大家快自查门温！',
        urgent: true,
      },
      {
        atSec: 3.8,
        sender: '405-阿凯',
        groupName: '4号楼4层互助群 (68)',
        avatarText: '凯',
        avatarBg: '#7C3AED',
        text: '外面全是黑烟根本看不清哪儿起火了！402 千万先试门温再决定跑不跑！',
      },
      {
        atSec: 5.4,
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
        endSec: 1.8,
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
        startSec: 1.8,
        endSec: 3.6,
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
        tremble: 0.32,
        chokeExposure: 0.2,
        dangerPulse: 0.32,
        sfx: 'cough',
      },
      {
        startSec: 3.6,
        endSec: 7.8,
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
        tremble: 0.18,
        sfx: 'alarm',
      },
      {
        startSec: 7.8,
        endSec: 10.6,
        visualMode: 'wakeup_phone',
        clockLabel: '02:47',
        headline: '抓起手机翻身下床！一切靠你亲手试门温判断生死！',
        factTag: '',
        camFrom: { x: -0.45, y: 1.32, z: 7.05 },
        camTo: { x: 0, y: 1.62, z: 7.2 },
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

  if (!metrics.survived && metrics.backdraftTriggered > 0) {
    return {
      id: 'outro_fail_backdraft',
      kind: 'outro_fail',
      badge: '第一视角昏迷警示 CG · 盲推火门轰燃',
      title: '600°C 轰燃火浪瞬间掀翻——意识坠入黑暗',
      durationSec: 8.4,
      voiceClip: 'fail_debrief_warn',
      voiceMode: 'direct',
      voiceAtSec: 4.4,
      beats: [
        {
          startSec: 0,
          endSec: 2.1,
          visualMode: 'case_replay',
          clockLabel: '0.5 秒轰燃冲击 · 耳鸣失衡',
          headline: '未试门温一把拉开滚烫火门——富燃烟气遇冷空气瞬间爆燃，烈焰迎面扑来！',
          factTag: '剧烈耳鸣与灼热冲击瞬间击垮平衡感，双腿发软向后倒去…',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px - fwdX * 0.85, y: 0.82, z: pz - fwdZ * 0.85 },
          lookFrom: { x: lookAheadX, y: 1.25, z: lookAheadZ },
          lookTo: { x: lookAheadX, y: 0.95, z: lookAheadZ },
          camRollFrom: 0,
          camRollTo: 0.42,
          blurFrom: 1.5,
          blurTo: 10,
          eyelidFrom: 0.08,
          eyelidTo: 0.55,
          forceHotDoorGlow: true,
          tremble: 0.65,
          chokeExposure: 0.72,
          dangerPulse: 0.95,
          sfx: 'backdraft',
          sparkPos: { x: px + fwdX * 1.1, y: 1.25, z: pz + fwdZ * 1.1 },
        },
        {
          startSec: 2.1,
          endSec: 4.3,
          visualMode: 'case_replay',
          clockLabel: '昏迷倒地 · 视线发黑',
          headline: '你重重摔倒在滚烫的走廊瓷砖上，耳鸣渐远，眼皮不受控制地彻底闭合…',
          factTag: '真实教训：多起楼道亡人火灾中，遇险者盲推高温门在 0.5 秒内瞬间倒地',
          camFrom: { x: px - fwdX * 0.85, y: 0.82, z: pz - fwdZ * 0.85 },
          camTo: { x: px - fwdX * 1.1, y: 0.22, z: pz - fwdZ * 1.1 },
          lookFrom: { x: lookAheadX, y: 0.95, z: lookAheadZ },
          lookTo: { x: lookAheadX, y: 0.35, z: lookAheadZ },
          camRollFrom: 0.42,
          camRollTo: 1.05,
          blurFrom: 10,
          blurTo: 16,
          eyelidFrom: 0.55,
          eyelidTo: 1.0,
          forceHotDoorGlow: true,
          tremble: 0.12,
          chokeExposure: 0.96,
          dangerPulse: 0.45,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.3,
          endSec: 8.4,
          visualMode: 'case_replay',
          clockLabel: '保命铁律 · 手背试温',
          headline: '推任何紧闭房门前，务必先用手背轻触门把与门板——烫手绝不开门！',
          factTag: '牢记：手背试温可防灼伤痉挛，门烫立刻远离改道或封门待援',
          camFrom: { x: -3.4, y: 1.38, z: -0.2 },
          camTo: { x: -5.5, y: 1.32, z: -0.95 },
          lookFrom: { x: -5.5, y: 1.2, z: -2.36 },
          lookTo: { x: -5.5, y: 1.2, z: -2.36 },
          forceHotDoorGlow: true,
          tremble: 0.06,
          dangerPulse: 0.25,
        },
      ],
    };
  }

  if (!metrics.survived && metrics.waterShocked > 0) {
    return {
      id: 'outro_fail_electric',
      kind: 'outro_fail',
      badge: '第一视角昏迷警示 CG · 泼水灭带电火触电',
      title: '220V 导电电弧瞬间击穿——切勿泼水扑救带电火源！',
      durationSec: 8.2,
      voiceClip: 'fail_debrief_warn',
      voiceMode: 'direct',
      voiceAtSec: 4.4,
      beats: [
        {
          startSec: 0,
          endSec: 2.2,
          visualMode: 'case_replay',
          clockLabel: '强电弧触电 · 痉挛失衡',
          headline: '水柱泼向带电飞线电瓶瞬间导电爆闪！剧烈电击与高温蒸汽将你震倒！',
          factTag: '耳鸣剧响、视野发白发黑，全身麻木失控栽向地面…',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px - 0.7, y: 0.72, z: pz + 0.35 },
          lookFrom: { x: 9.2, y: 0.65, z: -0.1 },
          lookTo: { x: 9.2, y: 0.55, z: -0.1 },
          camRollFrom: 0,
          camRollTo: -0.45,
          blurFrom: 2,
          blurTo: 11,
          eyelidFrom: 0.1,
          eyelidTo: 0.62,
          tremble: 0.6,
          chokeExposure: 0.78,
          dangerPulse: 0.9,
          sfx: 'faint_collapse',
          sparkPos: { x: 9.2, y: 0.65, z: -0.1 },
        },
        {
          startSec: 2.2,
          endSec: 4.3,
          visualMode: 'case_replay',
          clockLabel: '昏迷倒地 · 意识中断',
          headline: '脸颊贴在冰冷瓷砖上，耳畔只剩火苗噼啪与逐渐消散的心跳声…',
          factTag: '真实消防教训：带电电器或锂电池起火泼水会引发触电与爆燃双杀',
          camFrom: { x: px - 0.7, y: 0.72, z: pz + 0.35 },
          camTo: { x: px - 0.9, y: 0.22, z: pz + 0.45 },
          lookFrom: { x: 9.2, y: 0.55, z: -0.1 },
          lookTo: { x: 9.2, y: 0.35, z: -0.1 },
          camRollFrom: -0.45,
          camRollTo: -1.02,
          blurFrom: 11,
          blurTo: 16,
          eyelidFrom: 0.62,
          eyelidTo: 1.0,
          chokeExposure: 0.96,
          dangerPulse: 0.4,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.3,
          endSec: 8.2,
          visualMode: 'case_replay',
          clockLabel: '保命铁律 · 先拉总闸再用干粉',
          headline: '遇违规充电电瓶起火：先拉北墙「⚡配电总闸」断电，再持干粉灭火器扫射根部！',
          factTag: '即将生成本次《4F 宿舍火场演练勘验档案》与轨迹复盘',
          camFrom: { x: 3.4, y: 1.35, z: -0.1 },
          camTo: { x: 6.1, y: 1.35, z: -0.6 },
          lookFrom: { x: 6.3, y: 1.45, z: -2.25 },
          lookTo: { x: 4.6, y: 0.95, z: -2.15 },
          chokeExposure: 0.08,
        },
      ],
    };
  }

  if (!metrics.survived && metrics.elevatorTrapped > 0) {
    return {
      id: 'outro_fail_elevator',
      kind: 'outro_fail',
      badge: '第一视角昏迷警示 CG · 电梯井烟囱效应',
      title: '断电困梯 + 浓烟倒灌——30 秒坠入缺氧昏迷',
      durationSec: 8.4,
      voiceClip: 'fail_debrief_warn',
      voiceMode: 'direct',
      voiceAtSec: 4.4,
      beats: [
        {
          startSec: 0,
          endSec: 2.2,
          visualMode: 'case_replay',
          clockLabel: '困梯窒息 · 眩晕耳鸣',
          headline: '全楼跳闸瞬间轿厢骤停，电梯井烟囱效应疯狂倒灌滚滚毒烟！',
          factTag: '视线急剧收窄发黑，胸口剧痛无法呼吸，双腿发软瘫倒…',
          camFrom: { x: 0, y: 1.5, z: -0.5 },
          camTo: { x: 0, y: 0.85, z: -1.45 },
          lookFrom: { x: 0, y: 1.3, z: -2.4 },
          lookTo: { x: 0, y: 1.0, z: -2.4 },
          camRollFrom: 0,
          camRollTo: 0.34,
          blurFrom: 2,
          blurTo: 10,
          eyelidFrom: 0.12,
          eyelidTo: 0.58,
          smokeYFrom: 1.65,
          smokeYTo: 1.05,
          forcePowerOut: true,
          chokeExposure: 0.82,
          dangerPulse: 0.72,
          tremble: 0.32,
          sfx: 'faint_collapse',
        },
        {
          startSec: 2.2,
          endSec: 4.4,
          visualMode: 'case_replay',
          clockLabel: '昏迷倒地 · 意识沉入黑暗',
          headline: '你在漆黑电梯口无力倒下，微弱心跳声逐渐消失在毒烟与黑暗中…',
          factTag: '真实消防数据：烟气在竖井中垂直上升达 3–5 m/s，火场绝不乘电梯！',
          camFrom: { x: 0, y: 0.85, z: -1.45 },
          camTo: { x: 0.15, y: 0.22, z: -1.55 },
          lookFrom: { x: 0, y: 1.0, z: -2.4 },
          lookTo: { x: 0, y: 0.4, z: -2.4 },
          camRollFrom: 0.34,
          camRollTo: 0.98,
          blurFrom: 10,
          blurTo: 16,
          eyelidFrom: 0.58,
          eyelidTo: 1.0,
          forcePowerOut: true,
          chokeExposure: 0.96,
          dangerPulse: 0.35,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.4,
          endSec: 8.4,
          visualMode: 'case_replay',
          clockLabel: '保命铁律 · 走防烟楼梯',
          headline: '哪怕电梯仍亮着灯也绝不按下！弯腰顺贴地荧光绿「安全出口」走疏散楼梯！',
          factTag: '即将生成本次《4F 宿舍火场演练勘验档案》与轨迹复盘',
          camFrom: { x: 0, y: 0.82, z: -0.4 },
          camTo: { x: 6.5, y: 0.78, z: -0.2 },
          lookFrom: { x: 14.8, y: 0.85, z: -0.1 },
          lookTo: { x: 14.8, y: 0.85, z: -0.1 },
          smokeYFrom: 1.25,
          smokeYTo: 1.25,
          chokeExposure: 0.1,
        },
      ],
    };
  }

  if (!metrics.survived && metrics.finalHealth <= 0 && metrics.finalOxygen > 0) {
    return {
      id: 'outro_fail_burn',
      kind: 'outro_fail',
      badge: '第一视角昏迷警示 CG · 强闯明火灼伤',
      title: '明火热辐射高达 500°C——切勿在未灭火前强行硬冲！',
      durationSec: 8.2,
      voiceClip: 'fail_debrief_warn',
      voiceMode: 'direct',
      voiceAtSec: 4.4,
      beats: [
        {
          startSec: 0,
          endSec: 2.1,
          visualMode: 'case_replay',
          clockLabel: '烈焰灼伤 · 热浪击倒',
          headline: '未扑灭阻路电瓶明火强行贴墙硬闯，炙热火浪瞬间灼伤呼吸道与双腿！',
          factTag: '剧烈灼痛与高温晕眩袭来，视野发红发黑失去平衡…',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px - fwdX * 0.65, y: 0.72, z: pz - fwdZ * 0.65 },
          lookFrom: { x: 9.2, y: 0.9, z: -0.1 },
          lookTo: { x: 9.2, y: 0.65, z: -0.1 },
          camRollFrom: 0,
          camRollTo: 0.42,
          blurFrom: 2,
          blurTo: 11,
          eyelidFrom: 0.12,
          eyelidTo: 0.62,
          tremble: 0.55,
          chokeExposure: 0.76,
          dangerPulse: 0.95,
          sfx: 'faint_collapse',
          sparkPos: { x: 9.2, y: 0.85, z: -0.1 },
        },
        {
          startSec: 2.1,
          endSec: 4.3,
          visualMode: 'case_replay',
          clockLabel: '昏迷倒地 · 意识中断',
          headline: '你重重摔倒在明火前的瓷砖上，眼皮沉重闭合，意识坠入黑暗…',
          factTag: '真实消防准则：初期明火封路时，先断总闸并用干粉压制根部或退守待援',
          camFrom: { x: px - fwdX * 0.65, y: 0.72, z: pz - fwdZ * 0.65 },
          camTo: { x: px - fwdX * 0.85, y: 0.22, z: pz - fwdZ * 0.85 },
          lookFrom: { x: 9.2, y: 0.65, z: -0.1 },
          lookTo: { x: 9.2, y: 0.4, z: -0.1 },
          camRollFrom: 0.42,
          camRollTo: 1.04,
          blurFrom: 11,
          blurTo: 16,
          eyelidFrom: 0.62,
          eyelidTo: 1.0,
          chokeExposure: 0.95,
          dangerPulse: 0.45,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.3,
          endSec: 8.2,
          visualMode: 'case_replay',
          clockLabel: '保命对照 · 先断电再干粉压灭',
          headline: '先拉北墙配电总闸，再取干粉灭火器对准火焰根部持续扫射，2 秒即可打通通道！',
          factTag: '即将生成本次《4F 宿舍火场演练勘验档案》',
          camFrom: { x: 3.6, y: 1.25, z: -0.1 },
          camTo: { x: 6.2, y: 1.2, z: -0.25 },
          lookFrom: { x: 9.2, y: 0.75, z: -0.1 },
          lookTo: { x: 9.2, y: 0.75, z: -0.1 },
          chokeExposure: 0.08,
        },
      ],
    };
  }

  if (!metrics.survived) {
    return {
      id: 'outro_fail_smoke',
      kind: 'outro_fail',
      badge: '第一视角真实昏迷 CG · 浓烟缺氧倒地',
      title: '耳鸣、发黑、双腿失力——真实火场一氧化碳昏迷前 4 秒',
      durationSec: 8.6,
      voiceClip: 'fail_debrief_warn',
      voiceMode: 'direct',
      voiceAtSec: 4.5,
      beats: [
        {
          startSec: 0,
          endSec: 2.1,
          visualMode: 'case_replay',
          clockLabel: '昏迷前 4 秒 · 缺氧眩晕耳鸣',
          headline: '耳鸣嗡响、胸口窒息、四周视野向中心发黑收窄——一氧化碳正剥夺你的意识！',
          factTag: '真实生理反应：吸入过量 CO 后先出现眩晕耳鸣与管状黑视，双腿瞬间发软',
          camFrom: { x: px, y: py, z: pz },
          camTo: { x: px + fwdX * 0.45, y: Math.max(0.65, py - 0.55), z: pz + fwdZ * 0.45 },
          lookFrom: { x: lookAheadX, y: py - 0.1, z: lookAheadZ },
          lookTo: { x: lookAheadX, y: 0.65, z: lookAheadZ },
          camRollFrom: 0,
          camRollTo: 0.28,
          blurFrom: 1.5,
          blurTo: 9.5,
          eyelidFrom: 0.12,
          eyelidTo: 0.54,
          smokeYFrom: Math.min(1.45, state.smokeCeilingY),
          smokeYTo: 1.15,
          chokeExposure: 0.78,
          dangerPulse: 0.62,
          tremble: 0.34,
          sfx: 'faint_collapse',
        },
        {
          startSec: 2.1,
          endSec: 4.4,
          visualMode: 'case_replay',
          clockLabel: '失力倒地 · 意识坠入黑暗',
          headline: '你重重摔倒在走廊瓷砖上，绿色的安全出口近在咫尺，眼皮却沉重地彻底合上…',
          factTag: '真实消防数据：全国建筑火灾 80% 以上遇难者死于浓烟缺氧昏迷而非直接烧伤',
          camFrom: { x: px + fwdX * 0.45, y: Math.max(0.65, py - 0.55), z: pz + fwdZ * 0.45 },
          camTo: { x: px + fwdX * 0.6, y: 0.22, z: pz + fwdZ * 0.6 },
          lookFrom: { x: lookAheadX, y: 0.65, z: lookAheadZ },
          lookTo: { x: 14.8, y: 0.42, z: -0.1 },
          camRollFrom: 0.28,
          camRollTo: 1.06,
          blurFrom: 9.5,
          blurTo: 16,
          eyelidFrom: 0.54,
          eyelidTo: 1.0,
          smokeYFrom: 1.15,
          smokeYTo: 1.12,
          chokeExposure: 0.96,
          dangerPulse: 0.25,
          tremble: 0.06,
          sfx: 'faint_blackout',
        },
        {
          startSec: 4.4,
          endSec: 8.6,
          visualMode: 'case_replay',
          clockLabel: '保命对照 · 弯腰 0.78m 清净生路',
          headline: '弯腰低姿贴地并捂湿毛巾——毒烟吸入骤降，贴地绿色安全出口瞬间清晰！',
          factTag: '即将生成本次《4F 宿舍火场演练勘验档案》，对比红绿轨迹看清站立吸烟失误点',
          camFrom: { x: 1.5, y: 1.52, z: -0.1 },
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

  if (metrics.activeWinGoal === 'shelter_rescue') {
    return {
      id: 'outro_win_shelter',
      kind: 'outro_win',
      badge: '室外实景大结局 · 119 消防云梯获救',
      title: '冷静封门固守阳台，消防云梯精准抵达 402！',
      durationSec: 8.4,
      voiceClip: 'firefighter_ladder',
      voiceMode: 'megaphone',
      voiceAtSec: 1.8,
      beats: [
        {
          startSec: 0,
          endSec: 2.4,
          visualMode: 'case_replay',
          clockLabel: '04:12 · 402 阳台挥灯接应',
          headline: '紧闭 402 房门并用湿布严密封死门缝后，窗外红蓝警灯由远及近，重型消防云梯车已抵达楼下！',
          factTag: '真实消防战例：无法强闯火海时，湿布堵缝 + 阳台挥灯求救是最高生还率方案',
          camFrom: { x: 0, y: 1.35, z: 6.2 },
          camTo: { x: 0, y: 1.62, z: 9.4 },
          lookFrom: { x: 1.2, y: 0.2, z: 16.5 },
          lookTo: { x: 2.0, y: -0.4, z: 17.4 },
          smokeYFrom: 2.35,
          smokeYTo: 2.35,
          forceRescueLights: true,
          sfx: 'siren',
        },
        {
          startSec: 2.4,
          endSec: 5.6,
          visualMode: 'case_replay',
          clockLabel: '04:15 · 搭乘液压云梯缓降',
          headline: '消防员展开银色钢架云梯直抵 402 窗台，护送你与室友沿云梯平稳降至安全地面！',
          factTag: '请保持冷静紧握云梯护栏，已完全脱离 4F 浓烟危险区',
          camFrom: { x: 0.15, y: 1.85, z: 10.6 },
          camTo: { x: 0.85, y: -0.55, z: 15.6 },
          lookFrom: { x: 2.2, y: -0.6, z: 17.4 },
          lookTo: { x: -1.2, y: -1.0, z: 14.6 },
          forceRescueLights: true,
          chokeExposure: 0,
          sfx: 'win_chime',
        },
        {
          startSec: 5.6,
          endSec: 8.4,
          visualMode: 'case_replay',
          clockLabel: '04:17 · 校园广场全员脱险',
          headline: '双脚踏上夜空下的校园广场，红砖 4 号楼外全员零伤亡安全会合！',
          factTag: `本次规范分 ${metrics.survivalScore}/100 · 即将展开你的纸质勘验档案`,
          camFrom: { x: -4.2, y: -0.5, z: 22.8 },
          camTo: { x: 4.2, y: 1.4, z: 23.6 },
          lookFrom: { x: 0.4, y: 1.2, z: 12.6 },
          lookTo: { x: 0.4, y: 1.8, z: 12.2 },
          forceRescueLights: true,
          chokeExposure: 0,
        },
      ],
    };
  }

  const exitRight = state.player.x >= 0;
  return {
    id: 'outro_win_escape',
    kind: 'outro_win',
    badge: '室外实景大结局 · 全员平安脱险',
    title: '冲出 1F 推杆安全门，夜空下消防车已在广场接应！',
    durationSec: 8.4,
    voiceClip: 'firefighter_win',
    voiceMode: 'megaphone',
    voiceAtSec: 2.3,
    beats: [
      {
        startSec: 0,
        endSec: 2.3,
        visualMode: 'case_replay',
        clockLabel: '4F → 1F · 冲出推杆逃生门',
        headline: metrics.roommateWoken
          ? '带着室友一路沿 3D 防烟混凝土楼梯奔至 1F，奋力推开绿色推杆逃生门！'
          : '顺贴地绿灯沿 3D 防烟混凝土楼梯一口气冲至 1F，奋力撞开推杆安全门！',
        factTag: '真实消防规范：防烟楼梯间严禁堆杂物，推杆门一撞即开直通室外安全区',
        camFrom: { x: exitRight ? 16.5 : -16.5, y: -0.25, z: -0.1 },
        camTo: { x: exitRight ? 21.1 : -21.1, y: -1.55, z: -0.1 },
        lookFrom: { x: exitRight ? 21.65 : -21.65, y: -1.35, z: -0.1 },
        lookTo: { x: exitRight ? 21.65 : -21.65, y: -1.35, z: -0.1 },
        smokeYFrom: 1.85,
        smokeYTo: 1.85,
        chokeExposure: 0.04,
        sfx: 'siren',
      },
      {
        startSec: 2.3,
        endSec: 5.5,
        visualMode: 'case_replay',
        clockLabel: '室外广场 · 消防车红蓝警灯接应',
        headline: metrics.firesExtinguished > 0
          ? '扑灭初期火源并全层规范撤离！夜空下重型消防云梯车已到位展开水带扑救！'
          : '新鲜夜风扑面而来！消防员在 4 号宿舍楼外挥手接应，成功避开全部火场杀手！',
        factTag: metrics.roommateWoken
          ? '你第一时间叫醒的 402 室友已随你在楼下安全会合！'
          : '下次演练记得顺手摇醒下铺熟睡室友，挽救同伴生命！',
        camFrom: { x: -5.6, y: -0.7, z: 23.4 },
        camTo: { x: 1.6, y: 0.4, z: 24.0 },
        lookFrom: { x: 0.8, y: 0.6, z: 13.8 },
        lookTo: { x: 0.6, y: 1.1, z: 13.0 },
        forceRescueLights: true,
        chokeExposure: 0,
        sfx: 'win_chime',
      },
      {
        startSec: 5.5,
        endSec: 8.4,
        visualMode: 'case_replay',
        clockLabel: '演练圆满完成 · 生成勘验档案',
        headline: `全程仅耗时 ${metrics.elapsedSec} 秒平安撤至室外安全区！规范评估得分 ${metrics.survivalScore}/100`,
        factTag: '即将展开本次《4F 宿舍火场演练勘验档案》与实测路线平面图',
        camFrom: { x: 1.6, y: 0.4, z: 24.0 },
        camTo: { x: 6.6, y: 2.3, z: 22.8 },
        lookFrom: { x: 0.6, y: 1.1, z: 13.0 },
        lookTo: { x: 0.2, y: 1.8, z: 12.2 },
        forceRescueLights: true,
        chokeExposure: 0,
      },
    ],
  };
}


export type SpecialCgId =
  | 'intro_corridor_escape'
  | 'outro_win_escape'
  | 'outro_win_shelter'
  | 'outro_fail_smoke'
  | 'outro_fail_elevator'
  | 'outro_fail_backdraft'
  | 'outro_fail_electric'
  | 'outro_fail_burn';

export interface SpecialCgCatalogItem {
  id: SpecialCgId;
  category: 'intro' | 'win' | 'fail';
  tag: string;
  title: string;
  triggerHint: string;
  durationLabel: string;
}

export const SPECIAL_CG_CATALOG: readonly SpecialCgCatalogItem[] = [
  {
    id: 'intro_corridor_escape',
    category: 'intro',
    tag: '开场实景',
    title: '02:14 走廊监控爆燃 + 微信群炸屏惊醒',
    triggerHint: '点击「开始演练」必看开场（前 5.2s 防误跳科普）',
    durationLabel: '11.4s',
  },
  {
    id: 'outro_win_escape',
    category: 'win',
    tag: '主线结局',
    title: '冲破 1F 推杆门 · 夜空消防云梯车广场接应',
    triggerHint: '拉总闸干粉灭火，沿东侧 3D 防烟楼梯冲破 1F 推杆安全门',
    durationLabel: '8.4s',
  },
  {
    id: 'outro_win_shelter',
    category: 'win',
    tag: '隐藏结局',
    title: '402 阳台固守待援 · 搭乘液压云梯缓降获救',
    triggerHint: '浸湿毛巾 + 紧闭 402 房门 → 去南阳台开窗呼救 119 并挥手引梯',
    durationLabel: '8.4s',
  },
  {
    id: 'outro_fail_smoke',
    category: 'fail',
    tag: '真实昏迷 CG',
    title: '浓烟一氧化碳缺氧倒地（耳鸣·黑视·侧倾闭眼）',
    triggerHint: '进入浓烟走廊后站立/疾跑不弯腰，血氧归零触发',
    durationLabel: '8.6s',
  },
  {
    id: 'outro_fail_backdraft',
    category: 'fail',
    tag: '轰燃警示 CG',
    title: '盲推 94°C 404 起火门 · 600°C 轰燃掀翻昏迷',
    triggerHint: '走到西走廊北墙「404 起火寝室门」，未手背试温直接推门',
    durationLabel: '8.4s',
  },
  {
    id: 'outro_fail_electric',
    category: 'fail',
    tag: '触电警示 CG',
    title: '泼水扑救带电电瓶火 · 220V 强电弧击穿昏迷',
    triggerHint: '未拉北墙配电总闸前，直接端起走廊蓝色接水盆泼火',
    durationLabel: '8.2s',
  },
  {
    id: 'outro_fail_elevator',
    category: 'fail',
    tag: '电梯陷阱 CG',
    title: '火场误乘电梯 · 断电困梯与烟囱毒烟倒灌',
    triggerHint: '走出 402 房门后直接尝试乘坐走廊北墙正中的电梯',
    durationLabel: '8.4s',
  },
  {
    id: 'outro_fail_burn',
    category: 'fail',
    tag: '烈火灼伤 CG',
    title: '强冲未扑灭明火 · 500°C 热浪灼伤倒地昏迷',
    triggerHint: '未用干粉灭火器灭火直接硬闯东走廊电瓶明火',
    durationLabel: '8.2s',
  },
];

/**
 * 供「3D CG 实景放映室」按 ID 直接在真实 Three.js WebGL 引擎中即时演算播放任意一段 CG（供玩家复盘与评委速览！）
 */
export function buildPreviewCinematic(
  cgId: SpecialCgId,
  baseState: SimState
): { state: SimState; sequence: CinematicSequence } {
  if (cgId === 'intro_corridor_escape') {
    return { state: baseState, sequence: getIntroCinematic('corridor_escape') };
  }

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
    called119: false,
    goodDecisions: 7,
    fatalMistakes: 0,
  };

  if (cgId === 'outro_win_escape') {
    state.survived = true;
    state.player.x = 20.8;
    return {
      state,
      sequence: getOutroCaseCinematic(state, { ...baseMetrics, survived: true, activeWinGoal: 'reach_exit' }),
    };
  }
  if (cgId === 'outro_win_shelter') {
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
  if (cgId === 'outro_fail_backdraft') {
    state.player = { ...state.player, x: -5.5, z: -1.0, yaw: 0, eyeY: 1.55 };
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
  if (cgId === 'outro_fail_electric') {
    state.player = { ...state.player, x: 6.1, z: 0.5, yaw: -Math.PI / 2, eyeY: 1.55 };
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
  if (cgId === 'outro_fail_elevator') {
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
  if (cgId === 'outro_fail_burn') {
    state.player = { ...state.player, x: 7.4, z: -0.1, yaw: -Math.PI / 2, eyeY: 1.45 };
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
