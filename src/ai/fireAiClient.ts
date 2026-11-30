import type { VoiceClipId } from '../audio/soundEngine';
import type {
  CompanionTask,
  FullEscapeReport,
  RoommateCrisisType,
  SimState,
} from '../sim/types';

export interface Dispatch119Fields {
  building: boolean;
  floor: boolean;
  room: boolean;
  hazard: boolean;
  people: boolean;
  phone: boolean;
}

export interface Dispatch119Reply {
  source: 'llm' | 'fallback';
  latencyMs: number;
  reply: string;
  fields: Dispatch119Fields;
  sufficient: boolean;
  quality: 'precise' | 'vague';
}

export interface RoommateReply {
  source: 'llm' | 'fallback';
  latencyMs: number;
  reply: string;
  persuaded: boolean;
  action: CompanionTask;
  actionLabel: string;
}

export type RoommateBarkTrigger =
  | 'wake'
  | 'smoke_standing'
  | 'elevator_near'
  | 'water_electric_near'
  | 'fire_out_of_control'
  | 'hot_door'
  | 'low_o2_critical'
  | 'retry_memory'
  | 'corridor_panic';

export type VoiceRole = 'roommate' | 'dispatcher_119' | 'instructor' | 'neighbor';
export type RoommateStance = 'wrong_myth' | 'right_instinct';

export interface RoommateBarkReply {
  source: 'llm' | 'fallback';
  latencyMs: number;
  bark: string;
  stance: RoommateStance;
  audioBase64?: string;
  /** 离线/503 降级时与 bark 逐字对应的本地神经语音片段 ID，保证任何环境下都不哑巴且绝不图文错位 */
  fallbackClipId?: VoiceClipId;
}

export interface DebriefReply {
  source: 'llm' | 'fallback';
  latencyMs: number;
  reply: string;
}

export const ROOMMATE_ACTION_LABELS: Record<CompanionTask, string> = {
  follow: '低姿紧跟你撤离',
  wet_towel: '冲去洗手台浸湿毛巾',
  cut_breaker: '去北墙拉断配电总闸',
  pull_alarm: '去按走廊手动火警按钮',
  warn_403: '去敲 403 门提醒邻居',
  seal_door: '回 402 关紧房门封门缝',
  open_balcony: '去南阳台开窗挥手电示意',
  stay_safe: '原地低姿戒备待命',
};

const API_URL = '/api/fire-ai';

/** 本地极速兜底提取 119 六要素（离线/静态托管/超时零报错接管） */
export function extract119FieldsLocally(
  text: string,
  prev: Partial<Dispatch119Fields> = {}
): Dispatch119Fields {
  const s = text.replace(/\s+/g, '');
  return {
    building: Boolean(prev.building || /4号|四号|宿舍楼|寝室楼|学生公寓/.test(s)),
    floor: Boolean(prev.floor || /4层|四层|4楼|四楼|4F|4f/.test(s)),
    room: Boolean(prev.room || /402|四零二|402室|402寝/.test(s)),
    hazard: Boolean(prev.hazard || /电瓶|电动|火|着火|起火|浓烟|冒烟|烧/.test(s)),
    people: Boolean(prev.people || /人|室友|被困|俩|两|2个|两个|没人|有人/.test(s)),
    phone: Boolean(prev.phone || /1\d{3,}|电话|手机|号码|联系/.test(s)),
  };
}

function fallbackDispatch119(
  text: string,
  prev: Partial<Dispatch119Fields> = {}
): Dispatch119Reply {
  const fields = extract119FieldsLocally(text, prev);
  const count = Object.values(fields).filter(Boolean).length;
  const sufficient = fields.building && (fields.floor || fields.room) && fields.hazard && count >= 4;

  const missing: string[] = [];
  if (!fields.building) missing.push('几号楼');
  if (!fields.floor && !fields.room) missing.push('几层几号房');
  if (!fields.hazard) missing.push('什么起火');
  if (!fields.people) missing.push('几人被困');

  const reply = sufficient
    ? '收到！4 号宿舍楼 4 层 402 位置明确，云梯车已出动，保持低姿或封门待援！'
    : `收到，请马上补充：${missing.slice(0, 3).join('、')}！`;

  return {
    source: 'fallback',
    latencyMs: 0,
    reply,
    fields,
    sufficient,
    quality: sufficient ? 'precise' : 'vague',
  };
}

/** 本地规则兜底解析 AI 舍友劝阻与分工指令 */
export function fallbackRoommateEval(
  text: string,
  crisis: RoommateCrisisType | null,
  world: { dormDoorHot?: boolean; breakerCut?: boolean; dormDoorSealed?: boolean }
): RoommateReply {
  const s = text.replace(/\s+/g, '');

  const inferAction = (): CompanionTask => {
    if (/电闸|总闸|拉闸|配电|拉断|去断电|先断电/.test(s)) return 'cut_breaker';
    if (/毛巾|洗手台|湿巾|沾水/.test(s)) return 'wet_towel';
    if (/封门|堵缝|堵门|关门|回屋|退回/.test(s)) return 'seal_door';
    if (/阳台|开窗|窗户|手电|呼救|云梯/.test(s)) return 'open_balcony';
    if (/403|隔壁|邻居|敲门/.test(s)) return 'warn_403';
    if (/报警器|手动报警|火警按钮|警铃/.test(s)) return 'pull_alarm';
    if (/原地|别动|待着|等我/.test(s)) return 'stay_safe';
    return 'follow';
  };

  let action = inferAction();

  if (crisis) {
    let persuaded = false;
    if (crisis === 'elevator') {
      persuaded = /断电|停电|卡|困|烟囱|灌烟|浓烟|有毒|窒息|楼梯|安全出口/.test(s);
    } else if (crisis === 'water_electric') {
      persuaded = /触电|导电|带电|电死|断电|拉闸|总闸|干粉|灭火器|火大|快撤|撤离|别泼/.test(s);
    } else if (crisis === 'jump_balcony') {
      persuaded = /摔|死|太高|四楼|4楼|封门|堵缝|门缝|119|云梯|救援|待援|别跳|不能跳/.test(s);
    }

    if (!persuaded) {
      const pushback: Record<RoommateCrisisType, string> = {
        elevator: '可烟这么大，坐电梯 10 秒就到 1 楼啊，为什么不能坐？！',
        water_electric: '灭火器还得开箱呢，用水泼不更快吗？为什么不能泼？！',
        jump_balcony: '门外都烧红了出不去啊！不顺床单爬下去咱们怎么办？！',
      };
      return {
        source: 'fallback',
        latencyMs: 0,
        reply: pushback[crisis],
        persuaded: false,
        action: 'stay_safe',
        actionLabel: ROOMMATE_ACTION_LABELS.stay_safe,
      };
    }

    if (action === 'follow') {
      if (crisis === 'jump_balcony') action = world.dormDoorSealed ? 'open_balcony' : 'seal_door';
      else if (crisis === 'water_electric' && !world.breakerCut) action = 'cut_breaker';
    }
    if (world.dormDoorHot && (action === 'cut_breaker' || action === 'pull_alarm' || action === 'warn_403')) {
      action = world.dormDoorSealed ? 'open_balcony' : 'seal_door';
    }
    return {
      source: 'fallback',
      latencyMs: 0,
      reply: `对！你说得对，刚才太慌了！我立刻${ROOMMATE_ACTION_LABELS[action]}！`,
      persuaded: true,
      action,
      actionLabel: ROOMMATE_ACTION_LABELS[action],
    };
  }

  if (world.dormDoorHot && (action === 'cut_breaker' || action === 'pull_alarm' || action === 'warn_403')) {
    action = world.dormDoorSealed ? 'open_balcony' : 'seal_door';
    return {
      source: 'fallback',
      latencyMs: 0,
      reply: `402 门外烫手出不去！我先${ROOMMATE_ACTION_LABELS[action]}！`,
      persuaded: true,
      action,
      actionLabel: ROOMMATE_ACTION_LABELS[action],
    };
  }

  return {
    source: 'fallback',
    latencyMs: 0,
    reply: `收到！我马上${ROOMMATE_ACTION_LABELS[action]}，你注意低姿！`,
    persuaded: true,
    action,
    actionLabel: ROOMMATE_ACTION_LABELS[action],
  };
}

function buildWorldPayload(state: SimState) {
  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  return {
    inDorm: state.player.z > 2.2,
    hasWetTowel: state.player.hasWetTowel,
    breakerCut: state.breakerCut,
    alarmPulled: state.decisions.some((d) => d.id === 'manual_alarm'),
    neighborWarned: state.neighborWarned,
    dormDoorHot: Boolean(dormDoor?.tested && dormDoor.isHot),
    dormDoorSealed: Boolean(dormDoor?.sealedWithWetTowel),
    balconyOpen: state.balconyWindowOpen,
    called119: state.called119,
    fireOutOfControl: state.fires.some((f) => f.outOfControl && f.intensity > 0.12),
    oxygen: Math.round(state.player.oxygen),
    crouching: state.player.crouching,
  };
}

async function postFireAi<T>(
  payload: unknown,
  timeoutMs = 4500,
  externalSignal?: AbortSignal
): Promise<T | null> {
  if (externalSignal?.aborted) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function askAi119(
  message: string,
  knownFields: Partial<Dispatch119Fields>,
  history: Array<{ role: 'user' | 'assistant'; text: string }>
): Promise<Dispatch119Reply> {
  const localFields = extract119FieldsLocally(message, knownFields);
  const res = await postFireAi<Dispatch119Reply>(
    {
      mode: 'dispatch_119',
      message,
      knownFields: localFields,
      history,
    },
    4500
  );
  if (res && typeof res.reply === 'string' && res.fields) {
    const merged: Dispatch119Fields = {
      building: Boolean(res.fields.building || localFields.building),
      floor: Boolean(res.fields.floor || localFields.floor),
      room: Boolean(res.fields.room || localFields.room),
      hazard: Boolean(res.fields.hazard || localFields.hazard),
      people: Boolean(res.fields.people || localFields.people),
      phone: Boolean(res.fields.phone || localFields.phone),
    };
    const count = Object.values(merged).filter(Boolean).length;
    const sufficient = merged.building && (merged.floor || merged.room) && merged.hazard && count >= 4;
    return {
      source: 'llm',
      latencyMs: res.latencyMs ?? 0,
      reply: res.reply,
      fields: merged,
      sufficient,
      quality: sufficient ? 'precise' : 'vague',
    };
  }
  return fallbackDispatch119(message, knownFields);
}

export async function askAiRoommate(
  message: string,
  state: SimState,
  crisis: RoommateCrisisType | null,
  history: Array<{ role: 'user' | 'assistant'; text: string }>
): Promise<RoommateReply> {
  const world = buildWorldPayload(state);
  const res = await postFireAi<RoommateReply>(
    {
      mode: 'roommate',
      message,
      crisis,
      world,
      history,
    },
    4500
  );
  if (res && typeof res.reply === 'string' && res.action) {
    return {
      source: 'llm',
      latencyMs: res.latencyMs ?? 0,
      reply: res.reply,
      persuaded: Boolean(res.persuaded),
      action: res.action,
      actionLabel: res.actionLabel || ROOMMATE_ACTION_LABELS[res.action] || '低姿紧跟你撤离',
    };
  }
  return fallbackRoommateEval(message, crisis, world);
}

/** 本地预录室友神经配音与逐字匹配台词（仅当 /api/fire-ai 不可用/503 离线降级时接管，确保不哑巴且 100% 图文一致） */
const LOCAL_ROOMMATE_CLIP_TEXT: Readonly<Record<
  | 'roommate_wake'
  | 'roommate_wake_ready'
  | 'roommate_wake_hot'
  | 'roommate_crouch'
  | 'roommate_corridor_notowel'
  | 'roommate_breaker'
  | 'roommate_low_o2_warn'
  | 'roommate_low_o2_critical'
  | 'roommate_stairwell',
  string
>> = {
  roommate_wake: '咳咳！卧槽！真着火了吗？烟味好冲！谢了哥们，我马上起来跟你走，快先去洗手台浸湿毛巾，摸一下门烫不烫！',
  roommate_wake_ready: '你已经浸湿毛巾了！太稳了！快用手背试一下 402 门温，咱们马上撤！',
  roommate_wake_hot: '门外已经烧红了吗？！千万别开门硬冲，赶紧拿湿毛巾封死门缝，去阳台打 119！',
  roommate_crouch: '咳咳！上面全是黑烟，快弯腰压低身子贴地走！',
  roommate_corridor_notowel: '已经出走廊了，咱们没带湿毛巾，千万弯腰压低身子贴墙走！',
  roommate_breaker: '等等！那是正在飞线充电的电瓶火！千万别端旁边那盆水泼，会触电的！先去北墙拉掉配电总闸，再用干粉灭火器！',
  roommate_low_o2_warn: '咳咳！烟太毒了，血氧掉得好快！赶紧弯腰贴地走，千万别大口猛跑喘气！',
  roommate_low_o2_critical: '坚持住！我头都开始发晕了！快顺着贴地绿色安全出口灯冲出去喘口气！',
  roommate_stairwell: '进防烟楼梯间了！拉紧扶手，一口气冲到一楼推杆安全门！',
};

function pickLocalFallbackRoommateClip(
  trigger: RoommateBarkTrigger,
  state: SimState,
  world: ReturnType<typeof buildWorldPayload>
): keyof typeof LOCAL_ROOMMATE_CLIP_TEXT {
  if (state.enteredStairwell) return 'roommate_stairwell';
  if (trigger === 'wake') {
    if (world.dormDoorHot) return 'roommate_wake_hot';
    if (world.hasWetTowel) return 'roommate_wake_ready';
    return 'roommate_wake';
  }
  if (trigger === 'hot_door') return 'roommate_wake_hot';
  if (trigger === 'water_electric_near') return 'roommate_breaker';
  if (trigger === 'low_o2_critical') return 'roommate_low_o2_critical';
  if (trigger === 'smoke_standing') return 'roommate_crouch';
  if (trigger === 'corridor_panic' && !world.hasWetTowel && !world.inDorm) {
    return 'roommate_corridor_notowel';
  }
  if (world.dormDoorHot) return 'roommate_wake_hot';
  if (world.oxygen <= 38) return 'roommate_low_o2_critical';
  return 'roommate_low_o2_warn';
}

const ttsMemoryCache = new Map<string, string>();

const ROLE_DEFAULT_VOICE: Record<VoiceRole, 'Ryan' | 'Ethan' | 'Vivian' | 'Elias' | 'Dylan'> = {
  roommate: 'Ryan',
  dispatcher_119: 'Vivian',
  instructor: 'Elias',
  neighbor: 'Dylan',
};

export async function requestAiTts(
  text: string,
  role: VoiceRole = 'dispatcher_119'
): Promise<string | null> {
  const clean = text.trim().slice(0, 140);
  if (!clean) return null;
  const voice = ROLE_DEFAULT_VOICE[role];
  const cacheKey = `${role}:${voice}:${clean}`;
  const cached = ttsMemoryCache.get(cacheKey);
  if (cached) return cached;

  const res = await postFireAi<{ audioBase64?: string }>(
    { mode: 'tts', message: clean, role, voice },
    9000
  );
  if (res?.audioBase64) {
    if (ttsMemoryCache.size > 30) ttsMemoryCache.clear();
    ttsMemoryCache.set(cacheKey, res.audioBase64);
    return res.audioBase64;
  }
  return null;
}

export async function askAiRoommateBark(
  trigger: RoommateBarkTrigger,
  state: SimState,
  wantAudio = true,
  suggestionBias?: RoommateStance,
  signal?: AbortSignal
): Promise<RoommateBarkReply> {
  const world = buildWorldPayload(state);
  const lastLesson = state.retryLessons[state.retryLessons.length - 1] ?? '';
  const fallbackStance: RoommateStance =
    suggestionBias ??
    (trigger === 'elevator_near' || trigger === 'water_electric_near' ? 'wrong_myth' : 'right_instinct');
  const res = await postFireAi<RoommateBarkReply>(
    {
      mode: 'roommate_bark',
      message: trigger === 'retry_memory' && lastLesson ? `刚才因为${lastLesson}回溯重来` : trigger,
      barkTrigger: trigger,
      suggestionBias,
      retryLessons: state.retryLessons,
      wantAudio,
      world,
    },
    wantAudio ? 5800 : 3600,
    signal
  );
  if (res && typeof res.bark === 'string' && res.bark.trim()) {
    return {
      source: 'llm',
      latencyMs: res.latencyMs ?? 0,
      bark: res.bark.trim(),
      stance: res.stance ?? fallbackStance,
      audioBase64: res.audioBase64,
    };
  }
  const clipId = pickLocalFallbackRoommateClip(trigger, state, world);
  return {
    source: 'fallback',
    latencyMs: 0,
    bark: LOCAL_ROOMMATE_CLIP_TEXT[clipId],
    stance: 'right_instinct',
    fallbackClipId: clipId,
  };
}

export async function askAiDebrief(
  question: string,
  report: FullEscapeReport
): Promise<DebriefReply> {
  const m = report.metrics;
  const res = await postFireAi<DebriefReply>(
    {
      mode: 'debrief',
      message: question,
      reportSummary: {
        survived: m.survived,
        elapsedSec: m.elapsedSec,
        survivalScore: m.survivalScore,
        crouchRatioPct: m.crouchRatioPct,
        called119: m.called119,
        call119Quality: m.call119Quality,
        roommateWoken: m.roommateWoken,
        failReason: m.failReason,
        missedPoints: report.missedPoints,
        goodTitles: report.decisions.filter((d) => d.good).map((d) => d.title).slice(0, 6),
        badTitles: report.decisions.filter((d) => !d.good).map((d) => d.title).slice(0, 4),
      },
    },
    6500
  );
  if (res && typeof res.reply === 'string') {
    return {
      source: 'llm',
      latencyMs: res.latencyMs ?? 0,
      reply: res.reply,
    };
  }
  return {
    source: 'fallback',
    latencyMs: 0,
    reply:
      '离线复盘提示：核心原则是「先拨 119 报清楼栋楼层房号、开门前用手背试门把手、浓烟低姿不坐电梯、小火可控再扑救，火大或无退路就紧闭房门湿布封缝、到有外窗处挥手电等云梯，切勿跳楼或躲无窗卫生间」。',
  };
}

/** 浏览器原生中文语音转文字（免费零延迟，支持 Chrome / Edge；不支持时自动静默降级） */
export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startChineseSpeech(
  onResult: (transcript: string, isFinal: boolean) => void,
  onEnd: () => void
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
      stop: () => void;
    };
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return null;

  try {
    const rec = new Ctor();
    rec.lang = 'zh-CN';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      let full = '';
      let isFinal = false;
      for (let i = 0; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r && r[0]) {
          full += r[0].transcript;
          if (r.isFinal) isFinal = true;
        }
      }
      if (full.trim()) onResult(full.trim(), isFinal);
    };
    rec.onerror = () => onEnd();
    rec.onend = () => onEnd();
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // 已停止
      }
    };
  } catch {
    onEnd();
    return null;
  }
}
