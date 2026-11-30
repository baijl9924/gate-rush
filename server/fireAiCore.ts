/**
 * 服务端 AI 核心（零前端密钥暴露）：
 * - 统一采用阿里云百炼 `qwen-flash` + `enable_thinking: false` + 极简 JSON Schema（实测热响应 ~350ms）
 * - 三大能力：
 *   1. `dispatch_119`：AI 119 实战接警员（实时提取六要素、缺项紧迫追问）
 *   2. `roommate`：AI 慌乱 402 舍友（危机劝阻“以教代学” + Function Calling 式 3D 协作分工指令）
 *   3. `debrief`：AI 消防教官复盘（锚定应急管理部/国家消防救援局口径，结合本局真实遥测答疑）
 */

export type RoommateAction =
  | 'follow'
  | 'wet_towel'
  | 'cut_breaker'
  | 'pull_alarm'
  | 'warn_403'
  | 'seal_door'
  | 'open_balcony'
  | 'stay_safe';

export type RoommateCrisisType = 'elevator' | 'water_electric' | 'jump_balcony';

export interface Dispatch119Fields {
  building: boolean;
  floor: boolean;
  room: boolean;
  hazard: boolean;
  people: boolean;
  phone: boolean;
}

export interface FireAiEnv {
  apiKey?: string;
  model?: string;
  baseUrl?: string;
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
export type VoiceTimbre = 'Ryan' | 'Ethan' | 'Vivian' | 'Elias' | 'Dylan' | 'Cherry';
export type RoommateStance = 'wrong_myth' | 'right_instinct';

export interface FireAiRequest {
  mode: 'dispatch_119' | 'roommate' | 'roommate_bark' | 'debrief' | 'tts';
  message: string;
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
  /** 119 已有字段（多轮累计不丢失） */
  knownFields?: Partial<Dispatch119Fields>;
  /** AI 舍友当前危机类型（null 表示日常分工指挥） */
  crisis?: RoommateCrisisType | null;
  /** 非阻塞 AI 舍友实时喊话触发器 */
  barkTrigger?: RoommateBarkTrigger;
  /** 普通大学生舍友本轮建议倾向：错误直觉 vs 朴素正确直觉（对错参半，拒绝全知外挂！） */
  suggestionBias?: RoommateStance;
  /** 玩家此前按 R 回溯前犯过的错误（用于 AI 舍友“记住上次死法”吐槽！） */
  retryLessons?: string[];
  /** 是否一并返回真人语音（静音时可传 false 省流量与延迟） */
  wantAudio?: boolean;
  /** TTS 声线选择（Ethan=慌乱室友林远，Vivian=干练119接警员，Elias=严厉消防教官，Dylan=403求救同学） */
  voice?: VoiceTimbre;
  /** 角色情绪演播档位（用于 Qwen3-Omni-Flash 驱动截然不同的急切/威严/干练语气，绝不平淡！） */
  role?: VoiceRole;
  /** 3D 场景实时状态摘要 */
  world?: {
    inDorm?: boolean;
    hasWetTowel?: boolean;
    breakerCut?: boolean;
    alarmPulled?: boolean;
    neighborWarned?: boolean;
    dormDoorHot?: boolean;
    dormDoorSealed?: boolean;
    balconyOpen?: boolean;
    called119?: boolean;
    fireOutOfControl?: boolean;
    oxygen?: number;
    crouching?: boolean;
  };
  /** 结算复盘用遥测摘要 */
  reportSummary?: {
    survived: boolean;
    elapsedSec: number;
    survivalScore: number;
    crouchRatioPct: number;
    called119: boolean;
    call119Quality: string | null;
    roommateWoken: boolean;
    failReason: string | null;
    missedPoints: string[];
    goodTitles: string[];
    badTitles: string[];
  };
}

export interface Dispatch119AiResult {
  mode: 'dispatch_119';
  source: 'llm';
  latencyMs: number;
  reply: string;
  fields: Dispatch119Fields;
  sufficient: boolean;
  quality: 'precise' | 'vague';
}

export interface RoommateAiResult {
  mode: 'roommate';
  source: 'llm';
  latencyMs: number;
  reply: string;
  persuaded: boolean;
  action: RoommateAction;
  actionLabel: string;
}

export interface DebriefAiResult {
  mode: 'debrief';
  source: 'llm';
  latencyMs: number;
  reply: string;
}

export interface RoommateBarkAiResult {
  mode: 'roommate_bark';
  source: 'llm';
  latencyMs: number;
  bark: string;
  /** 标明林远本句是普通学生的错误直觉还是朴素正确直觉（供 HUD 提示“自行甄别/按V劝阻”） */
  stance: RoommateStance;
  /** qwen3-omni-flash 端到端同步生成的 24kHz WAV Base64（开箱直出急切真人男声！） */
  audioBase64?: string;
}

export interface TtsAiResult {
  mode: 'tts';
  source: 'llm';
  latencyMs: number;
  audioBase64: string;
}

export type FireAiResult =
  | Dispatch119AiResult
  | RoommateAiResult
  | RoommateBarkAiResult
  | DebriefAiResult
  | TtsAiResult;

const VALID_ACTIONS: readonly RoommateAction[] = [
  'follow',
  'wet_towel',
  'cut_breaker',
  'pull_alarm',
  'warn_403',
  'seal_door',
  'open_balcony',
  'stay_safe',
];

export const ACTION_LABELS: Record<RoommateAction, string> = {
  follow: '低姿紧跟你撤离',
  wet_towel: '冲去洗手台浸湿毛巾',
  cut_breaker: '去北墙拉断配电总闸',
  pull_alarm: '去按走廊手动火警按钮',
  warn_403: '去敲 403 门提醒邻居',
  seal_door: '回 402 关紧房门封门缝',
  open_balcony: '去南阳台开窗挥手电示意',
  stay_safe: '原地低姿戒备待命',
};

function sanitizeText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function normalizeAction(raw: unknown, fallback: RoommateAction = 'follow'): RoommateAction {
  if (typeof raw === 'string' && (VALID_ACTIONS as readonly string[]).includes(raw)) {
    return raw as RoommateAction;
  }
  return fallback;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1)) as Record<string, unknown>;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callQwenJson(
  env: FireAiEnv,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number,
  timeoutMs = 5500
): Promise<{ json: Record<string, unknown>; latencyMs: number }> {
  const apiKey = env.apiKey?.trim();
  if (!apiKey) {
    throw new Error('MISSING_API_KEY');
  }
  const baseUrl = (env.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/$/, '');
  const model = env.model || 'qwen-flash';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        enable_thinking: false,
        temperature: 0.2,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });

    const latencyMs = Date.now() - t0;
    if (!res.ok) {
      throw new Error(`UPSTREAM_${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? '';
    const parsed = extractJsonObject(content);
    if (!parsed) {
      throw new Error('INVALID_JSON');
    }
    return { json: parsed, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

/** 纯 Web 标准字节工具（零 Node Buffer 依赖，同时兼容 Qoder Sites Edge 与 Node 运行时） */
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(bin);
}

/** 为 qwen3-omni-flash 返回的 24kHz 16-bit 单声道 PCM 封装标准 44 字节 RIFF/WAVE 头 */
function wrapPcm24kToWav(pcmChunks: Uint8Array[]): Uint8Array {
  let dataLen = 0;
  for (const c of pcmChunks) dataLen += c.length;
  const wav = new Uint8Array(44 + dataLen);
  const view = new DataView(wav.buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) wav[off + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, 24000, true); // 24kHz
  view.setUint32(28, 24000 * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataLen, true);
  let offset = 44;
  for (const c of pcmChunks) {
    wav.set(c, offset);
    offset += c.length;
  }
  return wav;
}

const ROLE_VOICE_CONFIG: Record<
  VoiceRole,
  { voice: VoiceTimbre; actPrompt: string }
> = {
  roommate: {
    voice: 'Ryan',
    actPrompt:
      '你是凌晨宿舍着火现场极度惊恐失措的普通大二男生林远，正边跑边声嘶力竭大喊逃命！必须用语速极快、音调拔高紧绷、上气不接下气、充满真实惊慌与生死紧迫感的大喊语气严格逐字演播这句台词，绝对不能平淡冷静！',
  },
  dispatcher_119: {
    voice: 'Vivian',
    actPrompt:
      '你是深夜119消防指挥中心资深女接警员，正在接听突发火警紧急电话！必须用极度干练果断、语速紧凑急迫、字字铿锵带救援压迫感的专业调度女声严格逐字演播这句台词，绝对不能温柔平淡！',
  },
  instructor: {
    voice: 'Elias',
    actPrompt:
      '你是资深高校消防演练总教官，正在严肃点评学员刚结束的火场表现！必须用沉稳威严、中气十足、抑扬顿挫、重音敲响警钟的严厉男教官语气严格逐字演播这句台词，绝对不能平淡念稿！',
  },
  neighbor: {
    voice: 'Dylan',
    actPrompt:
      '你是被浓烟困在403宿舍门后拼命拍门呼救的男大学生！必须用惊恐发颤、急切喊救命的喘息语气严格逐字演播这句台词，绝对不能平淡！',
  },
};

/** 单次调用 qwen3-omni-flash 同时产出 AI 台词 + 强情绪真人声线 WAV（支持多角色音色与演播情绪！） */
async function callQwenOmniVoice(
  env: FireAiEnv,
  systemPrompt: string,
  userPrompt: string,
  voice: VoiceTimbre = 'Ryan',
  timeoutMs = 5500,
  maxTokens = 96
): Promise<{ text: string; audioBase64?: string; latencyMs: number }> {
  const apiKey = env.apiKey?.trim();
  if (!apiKey) throw new Error('MISSING_API_KEY');
  const baseUrl = (env.baseUrl || 'https://dashscope.aliyuncs.com/compatible-mode/v1').replace(/\/$/, '');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'qwen3-omni-flash',
        modalities: ['text', 'audio'],
        audio: { voice, format: 'wav' },
        stream: true,
        max_tokens: maxTokens,
        temperature: 0.45,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) throw new Error(`OMNI_${res.status}`);
    const sseText = await res.text();
    let textContent = '';
    let audioTranscript = '';
    const pcmChunks: Uint8Array[] = [];
    for (const line of sseText.split('\n')) {
      if (!line.startsWith('data: ') || line.includes('[DONE]')) continue;
      try {
        const obj = JSON.parse(line.slice(6)) as {
          choices?: Array<{ delta?: { content?: string; audio?: { data?: string; transcript?: string } } }>;
        };
        const d = obj.choices?.[0]?.delta;
        if (d?.content) textContent += d.content;
        if (d?.audio?.transcript) audioTranscript += d.audio.transcript;
        if (d?.audio?.data) pcmChunks.push(base64ToBytes(d.audio.data));
      } catch {
        // 忽略分片解析尾行
      }
    }
    const latencyMs = Date.now() - t0;
    // 严格分离 audio.transcript 与 content，杜绝拼接重复或图文不一致！
    const rawText = audioTranscript.trim() || textContent.trim();
    const cleaned = sanitizeText(rawText.replace(/^["“”'‘’]+|["“”'‘’]+$/g, ''), 140);
    if (!cleaned) throw new Error('OMNI_EMPTY_TEXT');
    const audioBase64 = pcmChunks.length > 0 ? bytesToBase64(wrapPcm24kToWav(pcmChunks)) : undefined;
    return { text: cleaned, audioBase64, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

/** 服务端代理调用 qwen3-tts-flash 合成多角色音色语音（作为 Omni 情感演播超时的极速降级通道） */
async function callQwenTts(
  env: FireAiEnv,
  text: string,
  voice: VoiceTimbre = 'Vivian',
  timeoutMs = 5500
): Promise<{ audioBase64: string; latencyMs: number }> {
  const apiKey = env.apiKey?.trim();
  if (!apiKey) throw new Error('MISSING_API_KEY');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(
      'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation',
      {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'qwen3-tts-flash',
          input: { text: sanitizeText(text, 140), voice, language_type: 'Chinese' },
        }),
      }
    );
    if (!res.ok) throw new Error(`TTS_${res.status}`);
    const data = (await res.json()) as { output?: { audio?: { url?: string } } };
    const url = data.output?.audio?.url;
    if (!url) throw new Error('TTS_NO_URL');
    const audioRes = await fetch(url, { signal: controller.signal });
    if (!audioRes.ok) throw new Error(`TTS_AUDIO_${audioRes.status}`);
    const ab = await audioRes.arrayBuffer();
    const audioBase64 = bytesToBase64(new Uint8Array(ab));
    return { audioBase64, latencyMs: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

function buildHistorySnippet(history?: Array<{ role: 'user' | 'assistant'; text: string }>): string {
  if (!Array.isArray(history) || history.length === 0) return '';
  return history
    .slice(-4)
    .map((h) => `${h.role === 'user' ? '玩家' : '你'}:${sanitizeText(h.text, 80)}`)
    .join('\n');
}

export async function handleFireAiRequest(
  req: FireAiRequest,
  env: FireAiEnv
): Promise<FireAiResult> {
  const msg = sanitizeText(req.message, 220);
  if (!msg) {
    throw new Error('EMPTY_MESSAGE');
  }

  if (req.mode === 'dispatch_119') {
    const known = req.knownFields ?? {};
    const hist = buildHistorySnippet(req.history);
    const sys = [
      '你是中国119火警指挥中心资深女接警员，语气极度干练、语速急促、果断有压迫感（多用短句与感叹号，绝不温和拖沓）。',
      '分析玩家所有话语中是否包含六要素(bool)：building(几号楼/宿舍楼)、floor(几层/几楼)、room(房号/寝室号)、hazard(起火物/着火冒烟情况)、people(人数/有无被困)、phone(联系电话)。',
      '严禁替玩家说出其尚未提及的楼栋、楼层或房号！',
      '规则：已有true的字段保持true；缺楼栋或楼层/房号或火情时，用<=24字极短急促口令追问缺失项；若building且(floor或room)且hazard已明确且总计>=4项，立刻回复已派最近消防站出动并大声叮嘱低姿或封门保命。',
      '只输出JSON：{"reply":"<=26字紧凑干练中文","building":bool,"floor":bool,"room":bool,"hazard":bool,"people":bool,"phone":bool}',
    ].join('');

    const userPrompt = `已有要素:${JSON.stringify(known)}\n${hist ? `前文:\n${hist}\n` : ''}本次报警:${msg}`;
    const { json, latencyMs } = await callQwenJson(env, sys, userPrompt, 120);

    const fields: Dispatch119Fields = {
      building: Boolean(known.building || json.building),
      floor: Boolean(known.floor || json.floor),
      room: Boolean(known.room || json.room),
      hazard: Boolean(known.hazard || json.hazard),
      people: Boolean(known.people || json.people),
      phone: Boolean(known.phone || json.phone),
    };
    const count = Object.values(fields).filter(Boolean).length;
    const sufficient = fields.building && (fields.floor || fields.room) && fields.hazard && count >= 4;
    const reply =
      sanitizeText(json.reply, 60) ||
      (sufficient
        ? '收到！4号楼4层402位置明确，消防云梯车已出动，保持低姿或封门待援！'
        : '收到！请马上报清几号楼几层几号房、什么起火、几人被困！');

    return {
      mode: 'dispatch_119',
      source: 'llm',
      latencyMs,
      reply,
      fields,
      sufficient,
      quality: sufficient ? 'precise' : 'vague',
    };
  }

  if (req.mode === 'roommate') {
    const w = req.world ?? {};
    const hist = buildHistorySnippet(req.history);
    const crisisDesc: Record<RoommateCrisisType, string> = {
      elevator:
        '你极度慌张，想冲去坐电梯快速下楼。只有玩家说出至少1个正确原因（会断电困梯/电梯井像烟囱灌毒烟/必须走疏散楼梯）时 persuaded=true；只说“别去/听我的”但没解释原因时 persuaded=false 并急促反问一句。',
      water_electric:
        '你极度慌张，想端走廊蓝盆水直接泼带电电瓶车起火。只有玩家说出正确原因（带电泼水会触电/先拉总闸断电/用干粉灭火器/火大就撤）时 persuaded=true；没说原因时 persuaded=false 并反问一句。',
      jump_balcony:
        '你被门外浓烟吓坏，想从4楼阳台系床单爬下或跳下去。只有玩家说出正确原因（4楼跳下致命/关门湿毛巾封缝/打119在阳台挥手电等云梯）时 persuaded=true；没说原因时 persuaded=false 并反问一句。',
    };

    const sys = [
      '你是高校402宿舍下铺普通大二男室友「林远」，不是消防专家！凌晨火场惊醒极度惊慌急躁，喘着粗气大声说话，回复<=28字、多用感叹号体现紧迫情绪，绝不能平淡！',
      req.crisis
        ? `当前危机（你正固执于普通人的危险直觉）：${crisisDesc[req.crisis]} 一旦玩家讲清正确原因，惊呼恍然大悟（如“卧槽差点害死咱俩！”）并立刻改做安全action。`
        : '当前模式：你极度紧张发懵但听玩家指挥，根据玩家喊话从8个安全动作中选最匹配的1个action：follow(低姿跟玩家走), wet_towel(去402洗手台湿毛巾), cut_breaker(去北墙拉配电总闸), pull_alarm(去按走廊手动报警器), warn_403(敲403门提醒邻居), seal_door(回402关门封门缝), open_balcony(去402阳台开窗呼救), stay_safe(原地低姿戒备)。语气必须慌张急切（如“好我腿都在抖马上冲过去！”），若玩家让你做致命危险动作（如门烫还开门、未断电泼水），吓得大喊不敢并选安全action。',
      '只输出JSON：{"reply":"<=30字急切口语中文","persuaded":bool,"action":"上述8选1"}',
    ].join('');

    const userPrompt = `场景:${JSON.stringify({
      inDorm: w.inDorm,
      hasWetTowel: w.hasWetTowel,
      breakerCut: w.breakerCut,
      alarmPulled: w.alarmPulled,
      neighborWarned: w.neighborWarned,
      dormDoorHot: w.dormDoorHot,
      dormDoorSealed: w.dormDoorSealed,
      balconyOpen: w.balconyOpen,
      fireOutOfControl: w.fireOutOfControl,
    })}\n${hist ? `前文:\n${hist}\n` : ''}玩家对你喊:${msg}`;

    const { json, latencyMs } = await callQwenJson(env, sys, userPrompt, 110);
    const persuaded = req.crisis ? Boolean(json.persuaded) : true;
    const defaultAction: RoommateAction =
      req.crisis === 'jump_balcony'
        ? 'seal_door'
        : req.crisis === 'water_electric' && !w.breakerCut
          ? 'cut_breaker'
          : 'follow';
    let action = normalizeAction(json.action, defaultAction);
    // 安全硬约束：402门发烫时绝不让室友出走廊去执行走廊任务
    if (w.dormDoorHot && (action === 'cut_breaker' || action === 'pull_alarm' || action === 'warn_403')) {
      action = w.dormDoorSealed ? 'open_balcony' : 'seal_door';
    }
    const reply =
      sanitizeText(json.reply, 68) ||
      (persuaded ? `明白了！我马上${ACTION_LABELS[action]}！` : '可烟这么大，为什么不能那样做啊？快告诉我！');

    return {
      mode: 'roommate',
      source: 'llm',
      latencyMs,
      reply,
      persuaded,
      action,
      actionLabel: ACTION_LABELS[action],
    };
  }

  if (req.mode === 'tts') {
    const role: VoiceRole =
      req.role ?? (req.voice === 'Ryan' || req.voice === 'Ethan' ? 'roommate' : 'dispatcher_119');
    const cfg = ROLE_VOICE_CONFIG[role] ?? ROLE_VOICE_CONFIG.dispatcher_119;
    const voice: VoiceTimbre = req.voice ?? cfg.voice;
    // 优先使用 Qwen3-Omni-Flash 情感演播模式，让慌乱室友(Ryan)/119接警员(Vivian)/严厉教官(Elias)拥有截然不同且绝不平淡的真实语气！
    try {
      const omni = await callQwenOmniVoice(
        env,
        cfg.actPrompt,
        `请严格逐字大声演播下面这句台词，一字不增不减，语速紧凑绝不拖沓：${sanitizeText(msg, 120)}`,
        voice,
        4800,
        120
      );
      if (omni.audioBase64) {
        return {
          mode: 'tts',
          source: 'llm',
          latencyMs: omni.latencyMs,
          audioBase64: omni.audioBase64,
        };
      }
    } catch {
      // 超时或波动时降级为 qwen3-tts-flash
    }
    const ttsFallbackVoice: VoiceTimbre = voice === 'Ryan' ? 'Ethan' : voice;
    const { audioBase64, latencyMs } = await callQwenTts(env, msg, ttsFallbackVoice);
    return {
      mode: 'tts',
      source: 'llm',
      latencyMs,
      audioBase64,
    };
  }

  if (req.mode === 'roommate_bark') {
    const w = req.world ?? {};
    const trigger = req.barkTrigger ?? 'corridor_panic';
    const lastMistake =
      Array.isArray(req.retryLessons) && req.retryLessons.length > 0
        ? sanitizeText(req.retryLessons[req.retryLessons.length - 1], 40)
        : '';

    // 普通大学生室友对错参半：既会慌乱提出典型误区馊主意，也会冒出朴素靠谱直觉，绝不变成全知外挂！
    const stance: RoommateStance =
      req.suggestionBias ??
      (trigger === 'elevator_near' || trigger === 'water_electric_near'
        ? 'wrong_myth'
        : trigger === 'retry_memory' || trigger === 'fire_out_of_control' || trigger === 'low_o2_critical'
          ? 'right_instinct'
          : 'wrong_myth');

    const wakeRightHint = w.hasWetTowel
      ? '刚被摇醒闻到浓烟，看见你已经拿好湿毛巾了！惊慌大喊快摸摸402门烫不烫、快打119！（千万别再喊去湿毛巾！）'
      : '刚被摇醒闻到刺鼻浓烟吓坏了！惊慌大喊着火了好呛、快去洗手台浸湿毛巾先打119！';

    const wrongMythHints: Record<RoommateBarkTrigger, string> = {
      wake: '刚被摇醒吓懵了，急切喊着等等别急着跑、你想顺手回书桌拿笔记本电脑和硬盘，或者想直接猛推402门看看外面烧哪儿了！（千万不要自己改口纠正！）',
      smoke_standing: '走廊浓烟呛人你嫌弯腰爬太慢要憋死了，急切催玩家别蹲着磨蹭了，屏口气站起来一口气冲过去！（千万不要自己改口叫蹲下！）',
      elevator_near: '路过电梯口你慌了神，觉得楼梯绕太远太慢，急切怂恿玩家赶紧按电梯十秒就冲到一楼了！（千万不要自己改口说电梯危险！）',
      water_electric_near: '看到带电电瓶车着火和走廊蓝水盆，你没常识，急切喊着快帮我端这盆水直接泼灭电瓶火不就完了！（千万不要自己提触电或拉电闸！）',
      fire_out_of_control: '火已经烧很大了你还上头不甘心，急切喊着别撤、拿灭火器再凑近猛喷几下硬冲过去！（千万不要自己改口！）',
      hot_door: '门烫得要命你彻底吓慌了，急切提议把床单绑窗框上从四楼阳台爬下去，或者咬牙强行拉开烫门冲出去！（千万不要自己改口！）',
      low_o2_critical: '严重缺氧头晕眼花喘不过气，急得乱喊快憋口气站起来猛冲出去！（千万不要自己改口！）',
      retry_memory: `刚才差点因为「${lastMistake || '上次失误'}」出事你还是慌，嘴硬急喊这回干脆硬冲试试！`,
      corridor_panic: '走廊断电漆黑你彻底慌神，脱口而出一个普通学生常见的危险馊主意（如想坐电梯/想回去拿电脑/想站起来屏气猛冲），急切催玩家照做！（绝不自己纠正！）',
    };

    const rightInstinctHints: Record<RoommateBarkTrigger, string> = {
      wake: wakeRightHint,
      smoke_standing: '被浓烟呛得直咳，急切大喊上面全是黑烟快蹲下去贴着地面走！',
      elevator_near: '看到电梯口突然想起辅导员说过火灾不能坐电梯，急切大喊千万别按电梯快往安全楼梯冲！',
      water_electric_near: '看到电瓶车在冒蓝火花，吓得急喊这玩意儿通着电吧先别拿水泼，赶紧找电闸或绕路！',
      fire_out_of_control: '看到火舌窜到天花板吓破了胆，急切大喊这火根本灭不了了别硬扛快往回撤！',
      hot_door: '摸到门把手滚烫吓得倒吸凉气，急切大喊门烫死了千万别开，赶紧塞湿毛巾堵门缝去阳台喊救命！',
      low_o2_critical: '浓烟呛得头晕眼花快窒息了，声嘶力竭大喊快缺氧撑不住了、压低身子紧跟绿灯冲出去！',
      retry_memory: `刚才因为「${lastMistake || '上次失误'}」差点没命，心有余悸急切喊这把全听你的千万别再踩坑！`,
      corridor_panic: '停电浓烟里喘着粗气，急切喊一个普通人能想到的靠谱主意（比如快打119报4号楼402、听见403拍门快喊一声、或者跟着地脚绿灯跑）！',
    };

    const hintText = stance === 'wrong_myth' ? wrongMythHints[trigger] : rightInstinctHints[trigger];

    const userPrompt = `状态:${JSON.stringify({
      o2: w.oxygen,
      crouching: w.crouching,
      called119: w.called119,
      hasWetTowel: w.hasWetTowel,
      breakerCut: w.breakerCut,
      fireOutOfControl: w.fireOutOfControl,
    })}|触发:${msg}`;

    // 未静音时优先走 qwen3-omni-flash（Ryan 声线）：单次调用同步产出极度急切慌张的台词 + 声嘶力竭急喊男声 WAV！
    if (req.wantAudio !== false) {
      try {
        const omniSys = [
          '你是凌晨宿舍着火极度惊恐的普通大二男生林远，正边跑边声嘶力竭大喊逃命！',
          '声音与语气要求：语速必须极快、音调拔高紧绷、上气不接下气、充满真实惊慌和紧迫感，用感叹号短句喊出来，绝对不能平淡冷静！',
          `当前瞬间任务：${hintText}`,
          '只大喊出1句10到18个汉字的短促口语（用感叹号断句，如“卧槽着火了！快跑啊！别愣着！”，绝不加引号、前缀或动作描写）。',
        ].join('');
        const omni = await callQwenOmniVoice(env, omniSys, userPrompt, 'Ryan', 5400, 96);
        return {
          mode: 'roommate_bark',
          source: 'llm',
          latencyMs: omni.latencyMs,
          bark: omni.text.slice(0, 44),
          stance,
          audioBase64: omni.audioBase64,
        };
      } catch {
        // 降级为极速纯文本 qwen-flash
      }
    }

    const sys = [
      '你是402宿舍普通大二男室友「林远」，不是消防专家！凌晨火场边跑边喘气急切大喊，多用感叹号体现极度紧迫慌乱。',
      `当前瞬间任务：${hintText}`,
      '严格12到22个汉字，不加引号不加前缀。只输出JSON：{"bark":"12~22字急切中文"}',
    ].join('');

    const { json, latencyMs } = await callQwenJson(env, sys, userPrompt, 65, 3800);
    const bark =
      sanitizeText(json.bark, 42) ||
      (stance === 'wrong_myth'
        ? '别绕楼梯了太远了！！咱直接坐电梯冲下去吧！！'
        : '咳咳烟越来越黑了！！快蹲下去压低身子走！！');
    return {
      mode: 'roommate_bark',
      source: 'llm',
      latencyMs,
      bark,
      stance,
    };
  }

  // mode === 'debrief'
  const r = req.reportSummary;
  const sys = [
    '你是专业高校消防演练教官，语气干练务实，回复<=135字。',
    '严格遵循国家消防救援局与应急管理部口径：1先拨119讲清楼栋楼层房号火情人数；2开门前手背试门把手（定性烫/不烫，不虚构摄氏度）；3浓烟低姿弯腰，湿毛巾只能滤部分颗粒不能滤一氧化碳；4严禁乘电梯；5带电先断电严禁泼水，锂电池火大立即撤离不恋战；6小火快跑浓烟关门，无法撤离则关门封缝在有外窗处示意待援，切勿躲无窗卫生间或跳楼。',
    '结合本局真实演练数据回答玩家问题，不夸大不编造。只输出JSON：{"reply":"<=140字中文"}',
  ].join('');

  const userPrompt = `本局数据:${JSON.stringify(r ?? {})}\n玩家提问:${msg}`;
  const { json, latencyMs } = await callQwenJson(env, sys, userPrompt, 220, 6500);
  const reply =
    sanitizeText(json.reply, 260) ||
    '记住四条保命铁律：先拨 119 报清位置、开门前试门把手、浓烟低姿不坐电梯、小火快跑浓烟关门封缝待援。';

  return {
    mode: 'debrief',
    source: 'llm',
    latencyMs,
    reply,
  };
}
