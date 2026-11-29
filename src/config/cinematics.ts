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
  /** 可选中文应急语音广播文本 */
  paVoiceText?: string;
  paVoiceAtSec?: number;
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
      paVoiceText: '紧急通知，四号楼四层走廊发生火情，请立即湿毛巾弯腰撤离，严禁乘坐电梯！',
      paVoiceAtSec: 5.1,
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
      paVoiceText: '注意，四层东侧楼梯间已起火，线路即将断电，请务必手背测门温，改走西侧楼梯！',
      paVoiceAtSec: 5.1,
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
      paVoiceText: '紧急警示，四零二门外火势猛烈，切勿盲目推门硬冲，请湿布封堵门缝退守阳台拨打一一九！',
      paVoiceAtSec: 5.1,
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
    paVoiceText: '紧急火警，四号宿舍楼四层突发火情，请先测试房门温度再决定撤离或固守待援！',
    paVoiceAtSec: 3.4,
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
 * 演练结束后的 6 秒真实校园火灾案例 3D 对照复盘动画（成功与失败均有对应真实案例！）
 */
export function getOutroCaseCinematic(state: SimState, metrics: EscapeMetrics): CinematicSequence {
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
          visualMode: 'case_replay',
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
          visualMode: 'case_replay',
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
          visualMode: 'case_replay',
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
          visualMode: 'case_replay',
          clockLabel: '保命铁律 · 走防烟楼梯',
          headline: '哪怕电梯仍亮着灯也绝不按下！顺贴地荧光绿「安全出口」走疏散楼梯！',
          factTag: '即将生成本次《4F 宿舍火场演练勘验档案》与轨迹复盘',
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
          visualMode: 'case_replay',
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
          visualMode: 'case_replay',
          clockLabel: '弯腰 0.78m · 清净生路',
          headline: '按 C 弯腰低姿贴地并捂湿毛巾——毒烟吸入骤降 75%，贴地绿灯瞬间清晰！',
          factTag: '即将生成本次《4F 宿舍火场演练勘验档案》，对比轨迹即可看清失误点',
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

  if (metrics.activeWinGoal === 'shelter_rescue') {
    return {
      id: 'outro_win_shelter',
      kind: 'outro_win',
      badge: '真实高校成功案例对照 · 固守待援',
      title: '你的冷静抉择，重现了高校宿舍“零伤亡获救教科书”',
      durationSec: 6.0,
      beats: [
        {
          startSec: 0,
          endSec: 3.0,
          visualMode: 'case_replay',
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
          visualMode: 'case_replay',
          clockLabel: '成功复盘 · 119 云梯定位',
          headline: '在南阳台上风口拨打 119 报清门牌并挥灯引梯，12 分钟全员平安获救！',
          factTag: `本次规范分 ${metrics.survivalScore}/100 · 即将生成纸质轨迹勘验档案`,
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

  const exitRight = state.player.x >= 0;
  return {
    id: 'outro_win_escape',
    kind: 'outro_win',
    badge: '真实高校成功案例对照 · 规范疏散',
    title: '你的逃生路线，重现了高校宿舍“2 分钟全层零伤亡脱险”',
    durationSec: 6.0,
    beats: [
      {
        startSec: 0,
        endSec: 3.0,
        visualMode: 'case_replay',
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
        visualMode: 'case_replay',
        clockLabel: '成功复盘 · 跨入防烟楼梯',
        headline:
          metrics.firesExtinguished > 0
            ? '先断总闸或用干粉压灭阻路电瓶火，为整层同学抢出宝贵通道！'
            : '安全踏入绿色疏散楼梯间，即将打开你的 4F 真实轨迹勘验档案！',
        factTag: `本次耗时 ${metrics.elapsedSec}s · 规范分 ${metrics.survivalScore}/100 · 即将生成轨迹档案`,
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
