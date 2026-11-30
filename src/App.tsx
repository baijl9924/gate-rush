import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { askAiRoommateBark, RoommateBarkTrigger, RoommateStance } from './ai/fireAiClient';
import { soundEngine } from './audio/soundEngine';
import { CgGalleryModal } from './components/CgGalleryModal';
import { CinematicOverlay } from './components/CinematicOverlay';
import { DeathCard } from './components/DeathCard';
import { GameHud } from './components/GameHud';
import { HomeIntroVideo } from './components/HomeIntroVideo';
import { PhoneCallModal } from './components/PhoneCallModal';
import { RoommateAiModal } from './components/RoommateAiModal';
import { StartScreen } from './components/StartScreen';
import {
  buildPreviewCinematic,
  CinematicSequence,
  CinematicSfxCue,
  ENDING_ID_SET,
  EndingId,
  getIntroCinematic,
  getOutroCaseCinematic,
  SampledCinematicFrame,
  sampleCinematicFrame,
} from './config/cinematics';
import { FIXED_DT, KEY_TURN_SPEED } from './config/constants';
import { ScenarioId } from './config/scenarios';
import { ThreeEscapeRenderer } from './render/threeRenderer';
import { createInitialState, EMPTY_INPUT, step } from './sim/engine';
import { buildFullReport } from './sim/metrics';
import {
  clampTurnRadians,
  HOVER_LOOK_MAX_STEP_PX,
  HOVER_LOOK_SPIKE_PX,
  POINTER_LOCK_MAX_STEP_PX,
  POINTER_LOCK_SPIKE_PX,
  sanitizeMouseDelta,
} from './sim/mouseLook';
import {
  Call119Quality,
  CompanionTask,
  EscapeInput,
  FullEscapeReport,
  RoommateCrisisType,
  SimState,
} from './sim/types';

const ReportModal = React.lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);

type ScreenMode = 'home' | 'intro' | 'playing' | 'outro' | 'report';

const INTRO_SCIENCE_LOCK_SEC = 1.6;
const ENDINGS_STORAGE_KEY = 'smoke_escape_unlocked_endings_v1';
const REDUCE_MOTION_KEY = 'smoke_escape_reduce_motion_v1';
/** 死亡过场播放到第几秒时定格并弹出「一句话教训 + 从犯错前重试」 */
const DEATH_CARD_AT_SEC = 2.8;
/** 每隔多少秒（模拟时间）自动保存一个回溯点 */
const CHECKPOINT_INTERVAL_SEC = 4;

interface DeathCardState {
  title: string;
  lesson: string;
  checkpointSec: number | null;
}

function readFlag(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeFlag(key: string, value: boolean): void {
  try {
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // 忽略隐私模式存储限制
  }
}

/** 选回溯点：致命错误（或倒下）前至少 2.5 秒、且血氧/体力都还充足的最近一个快照 */
function pickCheckpoint(checkpoints: readonly SimState[], final: SimState): SimState | null {
  if (checkpoints.length === 0) return null;
  const fatal = [...final.decisions].reverse().find((d) => d.fatal);
  const tMistake = fatal ? fatal.timeSec : final.elapsedSec;
  for (let i = checkpoints.length - 1; i >= 0; i--) {
    const cp = checkpoints[i];
    if (cp.elapsedSec <= tMistake - 2.5 && cp.player.oxygen >= 45 && cp.player.health >= 45 && !cp.finished) {
      return cp;
    }
  }
  return checkpoints[0];
}

function buildDeathLesson(final: SimState): { title: string; lesson: string } {
  const fatal = [...final.decisions].reverse().find((d) => d.fatal);
  if (fatal) return { title: fatal.title.replace(/^致命(失误|误区)：/, ''), lesson: fatal.detail };
  if (final.decisions.some((d) => d.id === 'futile_firefight')) {
    return {
      title: '火势失控后仍在扑救',
      lesson: '一具灭火器只够扑灭初起小火。火大了要立即改道撤离，或退回房间关门封缝、报警待援。',
    };
  }
  if (final.player.oxygen <= 0) {
    return {
      title: '在浓烟中缺氧倒下',
      lesson: final.player.crouching
        ? '低姿也挡不住越来越浓的烟。路被封住时别在走廊耗着：退回房间关门封缝，报警后到阳台待援。'
        : '站着吸烟几口就会失去行动能力。进走廊前先弯腰低姿（C），用湿毛巾捂住口鼻。',
    };
  }
  if (final.player.health <= 0) {
    return { title: '离明火太近被灼伤', lesson: '不要硬闯火焰。火小可以断电后扑救，火大就改道或退回房间。' };
  }
  return { title: final.failReason ?? '演练失败', lesson: '先报警、低姿避烟，路被封住就关门待援。' };
}

function loadUnlockedEndings(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ENDINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string' && ENDING_ID_SET.has(x))
      : [];
  } catch {
    return [];
  }
}

function generateMysterySeed(): number {
  return ((Date.now() & 0x7fffffff) ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ThreeEscapeRenderer | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('home');
  const [selectedScenario, setSelectedScenario] = useState<ScenarioId>('corridor_escape');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceRate, setVoiceRate] = useState(1.0);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(
    () =>
      readFlag(REDUCE_MOTION_KEY) ||
      (typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches))
  );
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [roommateAiOpen, setRoommateAiOpen] = useState(false);
  const [roommateCrisis, setRoommateCrisis] = useState<RoommateCrisisType | null>(null);
  const [aiRoommateBark, setAiRoommateBark] = useState<{
    text: string;
    meta: string;
    stance: RoommateStance;
  } | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [deathCard, setDeathCard] = useState<DeathCardState | null>(null);
  // 随机火情演练初始即直接开放，无需先通一局解锁
  const [drillUnlocked, setDrillUnlocked] = useState(true);
  const [judgeMode, setJudgeMode] = useState(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('judge') === '1'
  );
  const [texturePct, setTexturePct] = useState(0);
  const [hudState, setHudState] = useState<SimState>(() => createInitialState('corridor_escape'));
  const [report, setReport] = useState<FullEscapeReport | null>(null);

  // 当前播放中的 3D 电影开场/结局序列与实时采样帧 + 7 大结局图鉴状态
  const [activeCinematic, setActiveCinematic] = useState<CinematicSequence | null>(null);
  const [cinematicFrame, setCinematicFrame] = useState<SampledCinematicFrame | null>(null);
  const [endingGalleryOpen, setEndingGalleryOpen] = useState(false);
  const [isGalleryPreview, setIsGalleryPreview] = useState(false);
  const [unlockedEndings, setUnlockedEndings] = useState<string[]>(() => loadUnlockedEndings());
  const [homeIntroOpen, setHomeIntroOpen] = useState(true);
  const [homeIntroUnmuted, setHomeIntroUnmuted] = useState(true);
  const [homeRevealing, setHomeRevealing] = useState(false);

  const simRef = useRef<SimState>(hudState);
  const screenRef = useRef<ScreenMode>(screen);
  const homeIntroOpenRef = useRef<boolean>(homeIntroOpen);
  const homeRevealingRef = useRef<boolean>(homeRevealing);
  const homeIntroTimeRef = useRef<number>(0);
  const homeIntroAudioOnRef = useRef<boolean>(true);
  const pausedRef = useRef<boolean>(paused);
  const selectedRef = useRef<ScenarioId>(selectedScenario);
  const seenIntrosRef = useRef<Set<ScenarioId>>(new Set());
  const cgPreviewReturnRef = useRef<'home' | 'report' | null>(null);
  const cinematicSeqRef = useRef<CinematicSequence | null>(null);
  const cinematicElapsedRef = useRef(0);
  const cinematicLastBeatRef = useRef(-1);
  const cinematicLastMsgCountRef = useRef(0);
  const cinematicPaSpokenRef = useRef(false);
  const outroSeqRef = useRef<CinematicSequence | null>(null);
  const phoneOpenRef = useRef(false);
  const roommateOpenRef = useRef(false);
  const lastBarkAtRef = useRef(0);
  const barkInflightRef = useRef(false);
  const barkCountRef = useRef(0);
  const barkSeqRef = useRef(0);
  const barkAbortRef = useRef<AbortController | null>(null);
  const barkTimerRef = useRef<number | null>(null);
  const checkpointsRef = useRef<SimState[]>([]);
  const deathCardArmedRef = useRef(false);
  const deathCardVisibleRef = useRef(false);
  const finalStateRef = useRef<SimState | null>(null);

  screenRef.current = screen;
  homeIntroOpenRef.current = homeIntroOpen;
  homeRevealingRef.current = homeRevealing;
  pausedRef.current = paused;
  selectedRef.current = selectedScenario;
  phoneOpenRef.current = phoneOpen;
  roommateOpenRef.current = roommateAiOpen;

  const keysRef = useRef({
    w: false,
    s: false,
    a: false,
    d: false,
    q: false,
    e: false,
    shift: false,
    spray: false,
  });
  const touchMoveRef = useRef({ forward: 0, strafe: 0 });
  const touchSprayRef = useRef(false);
  const pulseRef = useRef({
    crouch: false,
    interact: false,
    testDoor: false,
    flashlight: false,
    yawDelta: 0,
    pitchDelta: 0,
    call119: null as Call119Quality | null,
    roommateOrder: null as {
      action: CompanionTask;
      persuadedCrisis?: RoommateCrisisType | null;
      replyText?: string | null;
    } | null,
  });
  const dragRef = useRef({ active: false, pointerType: '', startX: 0, startY: 0, lastX: 0, lastY: 0, moved: false });
  const hoverLookRef = useRef({ hasLast: false, lastX: 0, lastY: 0, edgeTurn: 0 });
  const lockGraceUntilRef = useRef(0);
  const lastLockReqRef = useRef(0);
  const wasLockedRef = useRef(false);
  const intentionalUnlockRef = useRef(false);

  const requestGamePointerLock = useCallback(() => {
    const el = mountRef.current;
    if (!el || typeof document === 'undefined' || document.pointerLockElement === el) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;
    const now = performance.now();
    if (now - lastLockReqRef.current < 400) return;
    lastLockReqRef.current = now;
    try {
      const req = el.requestPointerLock as unknown as (
        opts?: { unadjustedMovement?: boolean }
      ) => Promise<void> | void;
      const res = req?.call(el, { unadjustedMovement: true });
      if (res && typeof (res as Promise<void>).catch === 'function') {
        (res as Promise<void>).catch(() => {
          try {
            const fallback = el.requestPointerLock?.() as unknown as Promise<void> | undefined;
            fallback?.catch?.(() => {});
          } catch {
            // 降级为免点击直控视角
          }
        });
      }
    } catch {
      try {
        el.requestPointerLock?.();
      } catch {
        // 受限环境自动由无点击悬停视角接管
      }
    }
  }, []);

  const releasePointerLock = useCallback(() => {
    intentionalUnlockRef.current = true;
    hoverLookRef.current.hasLast = false;
    hoverLookRef.current.edgeTurn = 0;
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // 忽略受限环境退出锁失败
      }
    }
  }, []);

  const markEndingUnlocked = useCallback((id: string) => {
    if (!ENDING_ID_SET.has(id)) return;
    setUnlockedEndings((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        window.localStorage.setItem(ENDINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // 忽略隐私模式存储限制
      }
      return next;
    });
  }, []);

  const cancelRoommateBark = useCallback((clearSubtitle = true) => {
    barkSeqRef.current += 1;
    if (barkAbortRef.current) {
      barkAbortRef.current.abort();
      barkAbortRef.current = null;
    }
    barkInflightRef.current = false;
    if (barkTimerRef.current) {
      window.clearTimeout(barkTimerRef.current);
      barkTimerRef.current = null;
    }
    if (clearSubtitle) {
      setAiRoommateBark(null);
    }
  }, []);

  // ---- 掏手机拨打 119（任何时刻可用，选择报警内容期间演练暂停） ----
  const openPhoneRef = useRef<() => void>(() => {});
  const openPhone = useCallback(() => {
    if (screenRef.current !== 'playing' || pausedRef.current) return;
    if (simRef.current.called119 || simRef.current.finished || phoneOpenRef.current || roommateOpenRef.current) return;
    cancelRoommateBark(true);
    soundEngine.stopVoice();
    releasePointerLock();
    phoneOpenRef.current = true;
    setPhoneOpen(true);
  }, [cancelRoommateBark, releasePointerLock]);
  openPhoneRef.current = openPhone;

  const closePhone = useCallback(
    (quality: Call119Quality | null) => {
      if (quality) pulseRef.current.call119 = quality;
      phoneOpenRef.current = false;
      setPhoneOpen(false);
      hoverLookRef.current.hasLast = false;
    },
    []
  );

  // ---- AI 舍友右侧抽屉分工/劝阻指挥（仅玩家主动按 V / 点按钮呼出，自动带入当前室友误区危机供“以教代学”！） ----
  const openRoommateAi = useCallback(
    (crisis: RoommateCrisisType | null = null) => {
      if (screenRef.current !== 'playing' || pausedRef.current) return;
      if (!simRef.current.companion.active || simRef.current.finished || phoneOpenRef.current || roommateOpenRef.current) {
        return;
      }
      cancelRoommateBark(true);
      soundEngine.stopVoice();
      releasePointerLock();
      roommateOpenRef.current = true;
      setRoommateCrisis(crisis ?? simRef.current.activeRoommateCrisis ?? null);
      setRoommateAiOpen(true);
    },
    [cancelRoommateBark, releasePointerLock]
  );

  const closeRoommateAi = useCallback(
    (
      order: {
        action: CompanionTask;
        persuadedCrisis?: RoommateCrisisType | null;
        replyText?: string | null;
      } | null
    ) => {
      if (order) pulseRef.current.roommateOrder = order;
      roommateOpenRef.current = false;
      setRoommateAiOpen(false);
      setRoommateCrisis(null);
      hoverLookRef.current.hasLast = false;
    },
    []
  );

  // ---- 舍友唯一语音通道（Qwen3-Omni-Flash Ryan 急迫男声，严格图文同帧同步、过期请求自动中止，零旧静态语音重复！） ----
  const fireRoommateBarkRef = useRef<
    (trigger: RoommateBarkTrigger, st: SimState, force?: boolean, bias?: RoommateStance) => void
  >(() => {});
  const fireRoommateBark = useCallback(
    (trigger: RoommateBarkTrigger, st: SimState, force = false, bias?: RoommateStance) => {
      if (
        !st.companion.active ||
        st.finished ||
        phoneOpenRef.current ||
        roommateOpenRef.current
      ) {
        return;
      }
      const now = performance.now();
      if (barkInflightRef.current) {
        if (!force) return;
        // 高优生死节点立刻中止旧在途请求，确保声音与字幕永远跟随最新险情！
        barkAbortRef.current?.abort();
        barkAbortRef.current = null;
      }
      if (!force && now - lastBarkAtRef.current < 13500) return;

      lastBarkAtRef.current = now;
      barkInflightRef.current = true;
      const seq = ++barkSeqRef.current;
      const ac = new AbortController();
      barkAbortRef.current = ac;

      // 普通大学生：危机节点默认抛出错误直觉；缺氧/烫门/叫醒默认偏实用或交替产出“错误馊主意”与“朴素靠谱直觉”
      const resolvedBias: RoommateStance =
        bias ??
        (trigger === 'elevator_near' || trigger === 'water_electric_near'
          ? 'wrong_myth'
          : trigger === 'retry_memory' || trigger === 'low_o2_critical' || trigger === 'wake'
            ? 'right_instinct'
            : barkCountRef.current % 2 === 0
              ? 'wrong_myth'
              : 'right_instinct');
      barkCountRef.current += 1;

      const wantAudio = !soundEngine.isMuted();
      void askAiRoommateBark(trigger, st, wantAudio, resolvedBias, ac.signal)
        .then((res) => {
          if (
            seq !== barkSeqRef.current ||
            ac.signal.aborted ||
            screenRef.current !== 'playing' ||
            simRef.current.finished ||
            phoneOpenRef.current ||
            roommateOpenRef.current
          ) {
            return;
          }
          const payload = {
            text: res.bark,
            meta: res.audioBase64
              ? `AI语音 ${res.latencyMs}ms`
              : res.source === 'llm'
                ? `AI ${res.latencyMs}ms`
                : res.fallbackClipId
                  ? '本地语音'
                  : '本地兜底',
            stance: res.stance,
          };

          const scheduleHide = (delayMs: number) => {
            if (barkTimerRef.current) window.clearTimeout(barkTimerRef.current);
            barkTimerRef.current = window.setTimeout(() => {
              if (seq === barkSeqRef.current) setAiRoommateBark(null);
            }, delayMs);
          };

          let shown = false;
          const callbacks = {
            onStart: (durationSec: number) => {
              if (seq !== barkSeqRef.current) return;
              shown = true;
              setAiRoommateBark(payload);
              scheduleHide(Math.max(4000, Math.min(9000, Math.round(durationSec * 1000) + 1400)));
            },
            onEnd: () => {
              if (seq !== barkSeqRef.current) return;
              if (!shown) {
                shown = true;
                setAiRoommateBark(payload);
                scheduleHide(4600);
              } else {
                scheduleHide(1100);
              }
            },
          };

          if (res.audioBase64 && !soundEngine.isMuted()) {
            // 字幕与音频解码起播精准锁步，播完 1.1s 后自动退场，绝不图文错位！
            soundEngine.playDynamicWavBase64(res.audioBase64, 'urgent_roommate', 1.0, true, 1.12, callbacks);
          } else if (res.fallbackClipId && !soundEngine.isMuted()) {
            // 离线/503 降级时改播逐字对应的本地神经语音，保证任何环境下都不哑巴且图文 100% 一致
            soundEngine.playVoice(res.fallbackClipId, 'urgent_roommate', 1.0, true, 1.14, callbacks);
          } else {
            setAiRoommateBark(payload);
            scheduleHide(4600);
          }
        })
        .finally(() => {
          if (seq === barkSeqRef.current) {
            barkInflightRef.current = false;
            barkAbortRef.current = null;
          }
        });
    },
    []
  );
  fireRoommateBarkRef.current = fireRoommateBark;

  const beginCinematic = useCallback(
    (seq: CinematicSequence, targetMode: 'intro' | 'outro', recordUnlock = true) => {
      cancelRoommateBark(true);
      soundEngine.stopVoice();
      if (recordUnlock && targetMode === 'outro') {
        markEndingUnlocked(seq.id);
      }
      cinematicSeqRef.current = seq;
      cinematicElapsedRef.current = 0;
      cinematicLastBeatRef.current = -1;
      cinematicLastMsgCountRef.current = 0;
      cinematicPaSpokenRef.current = false;
      // 实战死亡结局：播 2.8 秒关键镜头后定格，弹出一句话教训 + 从犯错前重试
      deathCardArmedRef.current = recordUnlock && targetMode === 'outro' && seq.kind === 'outro_fail';
      deathCardVisibleRef.current = false;
      setDeathCard(null);
      const firstFrame = sampleCinematicFrame(seq, 0);
      setActiveCinematic(seq);
      setCinematicFrame(firstFrame);
      rendererRef.current?.triggerTransitionWarp(0.72);
      setScreen(targetMode);
      const b0 = seq.beats[0];
      if (b0) {
        cinematicLastBeatRef.current = 0;
        rendererRef.current?.triggerCinematicCue(b0.sfx, b0.sparkPos);
        dispatchCinematicSound(b0.sfx);
      }
    },
    [cancelRoommateBark, markEndingUnlocked]
  );

  const skipCinematic = useCallback(() => {
    soundEngine.stopVoice();
    deathCardArmedRef.current = false;
    deathCardVisibleRef.current = false;
    setDeathCard(null);
    const previewReturn = cgPreviewReturnRef.current;
    if (previewReturn) {
      cgPreviewReturnRef.current = null;
      setIsGalleryPreview(false);
      cinematicSeqRef.current = null;
      setActiveCinematic(null);
      setCinematicFrame(null);
      setScreen(previewReturn);
      setEndingGalleryOpen(true);
      return;
    }
    const mode = screenRef.current;
    if (mode === 'intro') {
      cinematicSeqRef.current = null;
      setActiveCinematic(null);
      setCinematicFrame(null);
      hoverLookRef.current.hasLast = false;
      hoverLookRef.current.edgeTurn = 0;
      rendererRef.current?.triggerTransitionWarp(0.62);
      setScreen('playing');
    } else if (mode === 'outro') {
      cinematicSeqRef.current = null;
      setActiveCinematic(null);
      setCinematicFrame(null);
      setScreen('report');
    }
  }, [requestGamePointerLock]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let r: ThreeEscapeRenderer;
    try {
      r = new ThreeEscapeRenderer(
        el,
        (pct) => setTexturePct(pct),
        () => setWebglError('浏览器 WebGL 渲染上下文中断，请刷新页面或开启硬件加速后重试。')
      );
    } catch {
      setWebglError('当前浏览器环境未启用 WebGL 3D 渲染（建议使用最新版 Chrome / Edge 并开启硬件加速）。');
      return;
    }
    r.setReduceMotion(reduceMotion);
    rendererRef.current = r;

    let rafId = 0;
    let lastTime = performance.now();
    let accum = 0;
    let hudSyncAccum = 0;

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const curScreen = screenRef.current;
      const isPaused = pausedRef.current;

      if (curScreen === 'intro' || curScreen === 'outro') {
        const seq = cinematicSeqRef.current;
        if (seq) {
          // 死亡关键镜头定格：到点后停止推进过场并弹出教训卡
          if (deathCardArmedRef.current && cinematicElapsedRef.current >= DEATH_CARD_AT_SEC) {
            deathCardArmedRef.current = false;
            deathCardVisibleRef.current = true;
            const final = finalStateRef.current;
            if (final) {
              const cp = pickCheckpoint(checkpointsRef.current, final);
              const { title, lesson } = buildDeathLesson(final);
              setDeathCard({ title, lesson, checkpointSec: cp ? cp.elapsedSec : null });
            }
          }
          if (!deathCardVisibleRef.current) {
            cinematicElapsedRef.current += rawDt;
          }
          const frame = sampleCinematicFrame(seq, cinematicElapsedRef.current);

          if (frame.beatIndex !== cinematicLastBeatRef.current) {
            const prevBeat =
              cinematicLastBeatRef.current >= 0 ? seq.beats[cinematicLastBeatRef.current] : null;
            cinematicLastBeatRef.current = frame.beatIndex;
            if (prevBeat && prevBeat.visualMode !== frame.visualMode) {
              r.triggerTransitionWarp(0.55);
            }
            r.triggerCinematicCue(frame.beat.sfx, frame.beat.sparkPos);
            dispatchCinematicSound(frame.beat.sfx);
          }

          // 凌晨枕边手机微信群消息逐条弹出时，同步触发贴床震动与微信提示音！
          if (seq.phoneMessages && seq.phoneMessages.length > 0) {
            const visibleCount = seq.phoneMessages.filter((m) => frame.elapsedSec >= m.atSec).length;
            if (visibleCount > cinematicLastMsgCountRef.current) {
              cinematicLastMsgCountRef.current = visibleCount;
              if (visibleCount === 1) soundEngine.playPhoneVibrate();
              else soundEngine.playWechatPing();
            }
          }

          // 触发真实神经网络情感中文角色配音 + 物理空间声学滤镜（每场播一次，静音/跳过自动中止）
          if (
            seq.voiceClip &&
            seq.voiceAtSec !== undefined &&
            !cinematicPaSpokenRef.current &&
            frame.elapsedSec >= seq.voiceAtSec
          ) {
            cinematicPaSpokenRef.current = true;
            soundEngine.playVoice(seq.voiceClip, seq.voiceMode ?? 'intercom', 0.96, true);
          }

          soundEngine.syncMusic(
            curScreen === 'intro'
              ? 'cinema_intro'
              : seq.kind === 'outro_win'
                ? 'outro_win'
                : 'outro_fail'
          );

          soundEngine.syncAmbience({
            active: true,
            alarmActive: curScreen === 'intro' && frame.visualMode === 'wakeup_phone',
            nearestFireDist: frame.fireScale > 0.2 ? 4.5 : 14,
            oxygen: curScreen === 'intro' && frame.eyelid > 0.15 ? 48 : 85,
            movingSpeed: 0,
            crouching: false,
            spraying: false,
            dt: rawDt,
          });

          r.render(simRef.current, rawDt, false, frame);

          hudSyncAccum += rawDt;
          if (hudSyncAccum >= 0.033) {
            hudSyncAccum = 0;
            setCinematicFrame(frame);
          }

          if (curScreen === 'intro' && cinematicElapsedRef.current >= INTRO_SCIENCE_LOCK_SEC) {
            seenIntrosRef.current.add(selectedRef.current);
          }

          if (cinematicElapsedRef.current >= seq.durationSec) {
            const previewReturn = cgPreviewReturnRef.current;
            if (previewReturn) {
              cgPreviewReturnRef.current = null;
              setIsGalleryPreview(false);
              cinematicSeqRef.current = null;
              setActiveCinematic(null);
              setCinematicFrame(null);
              setScreen(previewReturn);
              setEndingGalleryOpen(true);
              return;
            }
            if (curScreen === 'intro') {
              seenIntrosRef.current.add(selectedRef.current);
            }
            cinematicSeqRef.current = null;
            setActiveCinematic(null);
            setCinematicFrame(null);
            hoverLookRef.current.hasLast = false;
            hoverLookRef.current.edgeTurn = 0;
            setScreen(curScreen === 'intro' ? 'playing' : 'report');
          }
          return;
        }
      }

      if (curScreen === 'playing' && !isPaused && !phoneOpenRef.current && !roommateOpenRef.current) {
        const timeScale = r.feel.getTimeScale();
        accum += rawDt * timeScale;

        while (accum >= FIXED_DT && !simRef.current.finished) {
          accum -= FIXED_DT;
          // 每 4 秒自动保存一个回溯点（step 是纯函数，直接保存引用即可）
          const cps = checkpointsRef.current;
          const lastCp = cps[cps.length - 1];
          if (!lastCp || simRef.current.elapsedSec - lastCp.elapsedSec >= CHECKPOINT_INTERVAL_SEC) {
            cps.push(simRef.current);
          }
          const k = keysRef.current;
          const tm = touchMoveRef.current;
          const keyYaw = ((k.q ? 1 : 0) - (k.e ? 1 : 0)) * KEY_TURN_SPEED * FIXED_DT;

          const input: EscapeInput = {
            forward: tm.forward !== 0 ? tm.forward : (k.w ? 1 : 0) - (k.s ? 1 : 0),
            strafe: tm.strafe !== 0 ? tm.strafe : (k.d ? 1 : 0) - (k.a ? 1 : 0),
            turnYaw: clampTurnRadians(keyYaw + pulseRef.current.yawDelta),
            turnPitch: clampTurnRadians(pulseRef.current.pitchDelta, 0.22),
            sprintHeld: k.shift,
            crouchTogglePressed: pulseRef.current.crouch,
            interactPressed: pulseRef.current.interact,
            testDoorPressed: pulseRef.current.testDoor,
            flashlightTogglePressed: pulseRef.current.flashlight,
            sprayHeld: k.spray || touchSprayRef.current,
            call119: pulseRef.current.call119,
            roommateOrder: pulseRef.current.roommateOrder,
          };

          pulseRef.current.crouch = false;
          pulseRef.current.interact = false;
          pulseRef.current.testDoor = false;
          pulseRef.current.flashlight = false;
          pulseRef.current.yawDelta = 0;
          pulseRef.current.pitchDelta = 0;
          pulseRef.current.call119 = null;
          pulseRef.current.roommateOrder = null;

          const next = step(simRef.current, input, FIXED_DT);
          simRef.current = next;

          if (next.events.length > 0) {
            r.triggerEvents(next);
            dispatchEscapeSounds(next);
            if (next.events.some((ev) => ev.type === 'phone_prompt')) {
              cancelRoommateBark(true);
              openPhoneRef.current();
            }
            // 舍友语音已完全统一至实时 AI 急喊（Qwen3-Omni-Flash Ryan 单声线），全面淘汰旧静态 MP3 杜绝重音与错位！
            const crisisEv = next.events.find((ev) => ev.type === 'roommate_crisis_prompt');
            if (crisisEv && next.activeRoommateCrisis) {
              const barkTrig: RoommateBarkTrigger =
                next.activeRoommateCrisis === 'elevator'
                  ? 'elevator_near'
                  : next.activeRoommateCrisis === 'water_electric'
                    ? 'water_electric_near'
                    : 'hot_door';
              fireRoommateBarkRef.current(barkTrig, next, true, 'wrong_myth');
            } else if (next.companion.active) {
              if (next.events.some((ev) => ev.type === 'wake_roommate_hot')) {
                fireRoommateBarkRef.current('hot_door', next, true, 'right_instinct');
              } else if (
                next.events.some(
                  (ev) => ev.type === 'wake_roommate' || ev.type === 'wake_roommate_ready'
                )
              ) {
                fireRoommateBarkRef.current('wake', next, true, 'right_instinct');
              } else if (next.events.some((ev) => ev.type === 'fire_out_of_control')) {
                fireRoommateBarkRef.current('fire_out_of_control', next, true);
              } else if (next.events.some((ev) => ev.type === 'door_test_hot')) {
                fireRoommateBarkRef.current('hot_door', next, true);
              } else if (next.events.some((ev) => ev.type === 'roommate_stairwell_cue')) {
                fireRoommateBarkRef.current('corridor_panic', next, true, 'right_instinct');
              } else if (next.events.some((ev) => ev.type === 'roommate_low_o2_critical')) {
                fireRoommateBarkRef.current('low_o2_critical', next, true, 'right_instinct');
              } else if (next.events.some((ev) => ev.type === 'roommate_breaker_cue')) {
                fireRoommateBarkRef.current('water_electric_near', next, false, 'wrong_myth');
              } else if (next.events.some((ev) => ev.type === 'power_outage')) {
                fireRoommateBarkRef.current('corridor_panic', next, false);
              } else if (
                next.events.some((ev) => ev.type === 'roommate_crouch_cue') ||
                (next.events.some((ev) => ev.type === 'cough') && !next.player.crouching)
              ) {
                fireRoommateBarkRef.current('smoke_standing', next, false);
              }
            }
          }

          if (next.finished) {
            releasePointerLock();
            finalStateRef.current = next;
            if (next.survived) {
              setDrillUnlocked(true);
            }
            const finalReport = buildFullReport(next);
            const outroSeq = getOutroCaseCinematic(next, finalReport.metrics);
            outroSeqRef.current = outroSeq;
            setReport(finalReport);
            setHudState(next);
            beginCinematic(outroSeq, 'outro');
            break;
          }
        }

        const st = simRef.current;
        let nearestFire = 99;
        for (const f of st.fires) {
          if (f.intensity > 0.05) {
            nearestFire = Math.min(nearestFire, Math.hypot(f.x - st.player.x, f.z - st.player.z));
          }
        }
        const inDanger =
          st.player.oxygen < 58 || st.fires.some((f) => f.outOfControl && f.intensity > 0.25);
        soundEngine.syncMusic(st.finished ? 'off' : inDanger ? 'playing_danger' : 'playing');
        soundEngine.syncAmbience({
          active: !st.finished,
          alarmActive: st.alarmActive,
          nearestFireDist: nearestFire,
          oxygen: st.player.oxygen,
          movingSpeed: st.player.movingSpeed,
          crouching: st.player.crouching,
          spraying: st.player.spraying,
          dt: rawDt,
        });

        hudSyncAccum += rawDt;
        if (hudSyncAccum >= 0.1) {
          hudSyncAccum = 0;
          setHudState(simRef.current);
        }
      } else if (curScreen === 'playing' && !isPaused && (phoneOpenRef.current || roommateOpenRef.current)) {
        // 侧边 119 通话手机或 AI 舍友抽屉开启期间：不切静音！压低背景音乐与环境音，保留火场压迫感！
        const st = simRef.current;
        let nearestFire = 99;
        for (const f of st.fires) {
          if (f.intensity > 0.05) {
            nearestFire = Math.min(nearestFire, Math.hypot(f.x - st.player.x, f.z - st.player.z));
          }
        }
        soundEngine.syncMusic(st.finished ? 'off' : 'modal_duck');
        soundEngine.syncAmbience({
          active: !st.finished,
          alarmActive: st.alarmActive,
          nearestFireDist: nearestFire,
          oxygen: st.player.oxygen,
          movingSpeed: 0,
          crouching: st.player.crouching,
          spraying: false,
          dt: rawDt,
          volumeScale: 0.42,
        });
      } else if (
        curScreen === 'home' &&
        homeIntroOpenRef.current &&
        !homeRevealingRef.current &&
        homeIntroAudioOnRef.current
      ) {
        // 主页电影科普片头期间：全频紧迫影院配乐 + 真实燃烧火焰实景层（四幕渐近增强）
        const tIntro = homeIntroTimeRef.current;
        soundEngine.syncMusic('home_intro');
        soundEngine.syncAmbience({
          active: true,
          alarmActive: false,
          nearestFireDist: tIntro < 3.2 ? 7.8 : tIntro < 9.4 ? 5.6 : 4.2,
          oxygen: 90,
          movingSpeed: 0,
          crouching: false,
          spraying: false,
          dt: rawDt,
          volumeScale: 0.56,
        });
      } else if (curScreen === 'home' && !homeIntroOpenRef.current) {
        // 主页界面：温润低通悬疑底噪 + 隐约远景火苗噼啪，彻底告别进入主页后的死寂感！
        soundEngine.syncMusic('home_menu');
        soundEngine.syncAmbience({
          active: true,
          alarmActive: false,
          nearestFireDist: 8.5,
          oxygen: 100,
          movingSpeed: 0,
          crouching: false,
          spraying: false,
          dt: rawDt,
          volumeScale: 0.28,
        });
      } else {
        soundEngine.syncMusic('off');
        soundEngine.syncAmbience({
          active: false,
          alarmActive: false,
          nearestFireDist: 99,
          oxygen: 100,
          movingSpeed: 0,
          crouching: false,
          spraying: false,
          dt: rawDt,
        });
      }

      const visualDt =
        curScreen === 'playing' && !isPaused && (phoneOpenRef.current || roommateOpenRef.current)
          ? rawDt * 0.65
          : rawDt;
      const activeHomeIntroTime =
        curScreen === 'home' && homeIntroOpenRef.current && !homeRevealingRef.current
          ? homeIntroTimeRef.current
          : null;
      r.render(simRef.current, visualDt, curScreen === 'home', undefined, activeHomeIntroTime);
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      soundEngine.syncMusic('off');
      soundEngine.syncAmbience({
        active: false,
        alarmActive: false,
        nearestFireDist: 99,
        oxygen: 100,
        movingSpeed: 0,
        crouching: false,
        spraying: false,
        dt: 0,
      });
      r.dispose();
      rendererRef.current = null;
    };
  }, [beginCinematic, releasePointerLock]);

  useEffect(() => {
    rendererRef.current?.setReduceMotion(reduceMotion);
    writeFlag(REDUCE_MOTION_KEY, reduceMotion);
    document.documentElement.classList.toggle('reduce-motion', reduceMotion);
  }, [reduceMotion]);

  useEffect(() => {
    const onPointerLockChange = () => {
      const locked = Boolean(mountRef.current && document.pointerLockElement === mountRef.current);
      const wasLocked = wasLockedRef.current;
      wasLockedRef.current = locked;
      setPointerLocked(locked);
      hoverLookRef.current.hasLast = false;
      hoverLookRef.current.edgeTurn = 0;
      pulseRef.current.yawDelta = 0;
      pulseRef.current.pitchDelta = 0;

      if (locked) {
        // 锁定成功后的前 100ms 屏蔽 OS 光标回中跳变，彻底杜绝猛甩视角！
        lockGraceUntilRef.current = performance.now() + 100;
        intentionalUnlockRef.current = false;
        dragRef.current.active = false;
      } else if (
        wasLocked &&
        !intentionalUnlockRef.current &&
        screenRef.current === 'playing' &&
        !pausedRef.current &&
        !simRef.current.finished
      ) {
        // 标准 PC FPS 手感：锁视角状态下按 Esc 释放鼠标时同步进入暂停菜单！
        setPaused(true);
      }
      if (!locked) {
        intentionalUnlockRef.current = false;
      }
    };

    const onPointerMoveWindow = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (screenRef.current !== 'playing' || pausedRef.current || phoneOpenRef.current || roommateOpenRef.current) {
        hoverLookRef.current.hasLast = false;
        hoverLookRef.current.edgeTurn = 0;
        return;
      }

      // 已锁定原生 Pointer Lock：过滤 Chromium 光标回中暴冲尖峰，保证 360° 丝滑精准转向！
      // 未锁指针时不再悬停乱转（改由左键拖拽 + Q/E 转向），彻底解决去点 119 / AI舍友 / T / F 按钮时甩偏镜头的问题！
      if (mountRef.current && document.pointerLockElement === mountRef.current) {
        hoverLookRef.current.edgeTurn = 0;
        if (performance.now() < lockGraceUntilRef.current) return;
        const clean = sanitizeMouseDelta(
          e.movementX,
          e.movementY,
          POINTER_LOCK_SPIKE_PX,
          POINTER_LOCK_MAX_STEP_PX
        );
        if (clean.rejectedSpike) return;
        pulseRef.current.yawDelta -= clean.dx * 0.0024;
        pulseRef.current.pitchDelta -= clean.dy * 0.0021;
      }
    };

    const onMouseLeaveDoc = () => {
      hoverLookRef.current.hasLast = false;
      hoverLookRef.current.edgeTurn = 0;
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('pointermove', onPointerMoveWindow);
    document.addEventListener('mouseleave', onMouseLeaveDoc);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('pointermove', onPointerMoveWindow);
      document.removeEventListener('mouseleave', onMouseLeaveDoc);
    };
  }, []);

  const startScenario = useCallback(
    (id: ScenarioId) => {
      soundEngine.unlock();
      releasePointerLock();
      const seed = id === 'mystery_drill' ? generateMysterySeed() : undefined;
      const fresh = createInitialState(id, seed);
      simRef.current = fresh;
      checkpointsRef.current = [];
      finalStateRef.current = null;
      phoneOpenRef.current = false;
      roommateOpenRef.current = false;
      setPhoneOpen(false);
      setRoommateAiOpen(false);
      setRoommateCrisis(null);
      cancelRoommateBark(true);
      lastBarkAtRef.current = 0;
      rendererRef.current?.feel.reset();
      setSelectedScenario(id);
      setHudState(fresh);
      setReport(null);
      setPaused(false);
      // 每次进入演练都播放 12 秒一镜到底 3D 火灾蔓延 + 惊醒开场导入（随时可按 Space 跳过！）
      const introSeq = getIntroCinematic(id);
      beginCinematic(introSeq, 'intro');
      void EMPTY_INPUT;
    },
    [beginCinematic, cancelRoommateBark, releasePointerLock]
  );

  /** 从犯错前的回溯点继续演练（保留「本局回溯次数」与犯过的错误，用于复盘） */
  const retryFromCheckpoint = useCallback(() => {
    const final = finalStateRef.current;
    if (!final) return;
    const cp = pickCheckpoint(checkpointsRef.current, final);
    if (!cp) return;
    soundEngine.stopVoice();
    const { title } = buildDeathLesson(final);
    const restored: SimState = {
      ...cp,
      checkpointRetries: final.checkpointRetries + 1,
      retryLessons: [...final.retryLessons, title],
      events: [],
      toast: {
        id: cp.toastSeq + 1,
        text: `已回到第 ${Math.floor(cp.elapsedSec)} 秒`,
        subtext: `上次：${title}`,
        tone: 'cyan',
        ttl: 4,
      },
      toastSeq: cp.toastSeq + 1,
    };
    checkpointsRef.current = checkpointsRef.current.filter((c) => c.elapsedSec <= cp.elapsedSec);
    simRef.current = restored;
    finalStateRef.current = null;
    deathCardArmedRef.current = false;
    deathCardVisibleRef.current = false;
    setDeathCard(null);
    cinematicSeqRef.current = null;
    setActiveCinematic(null);
    setCinematicFrame(null);
    setReport(null);
    setPaused(false);
    rendererRef.current?.feel.reset();
    setHudState(restored);
    hoverLookRef.current.hasLast = false;
    setScreen('playing');
    // 玩家按 R 回溯重来时，若室友已清醒，AI 舍友会心有余悸地吐槽你刚才差点栽掉的那个坑！
    if (restored.companion.active) {
      fireRoommateBarkRef.current('retry_memory', restored, true);
    }
  }, []);

  /** 关掉教训卡，继续看完整个结局复盘 → 报告 */
  const continueAfterDeathCard = useCallback(() => {
    deathCardVisibleRef.current = false;
    setDeathCard(null);
  }, []);

  const handleReplayCaseAnimation = useCallback(() => {
    if (outroSeqRef.current) {
      soundEngine.unlock();
      cgPreviewReturnRef.current = null;
      setIsGalleryPreview(false);
      beginCinematic(outroSeqRef.current, 'outro', false);
    }
  }, [beginCinematic]);

  const handlePlayGalleryEnding = useCallback(
    (endingId: EndingId) => {
      soundEngine.unlock();
      releasePointerLock();
      const returnTo = screenRef.current === 'report' ? 'report' : 'home';
      cgPreviewReturnRef.current = returnTo;
      setIsGalleryPreview(true);
      setEndingGalleryOpen(false);
      const { state: previewState, sequence } = buildPreviewCinematic(
        endingId,
        createInitialState('corridor_escape')
      );
      simRef.current = previewState;
      rendererRef.current?.feel.reset();
      beginCinematic(sequence, 'outro', false);
    },
    [beginCinematic, cancelRoommateBark, releasePointerLock]
  );

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  const handleToggleVoiceRate = useCallback(() => {
    setVoiceRate((cur) => soundEngine.setVoiceRate(cur > 1.05 ? 1.0 : 1.2));
  }, []);

  const handleTogglePause = useCallback(() => {
    setPaused((p) => {
      if (!p) {
        releasePointerLock();
      } else if (screenRef.current === 'playing') {
        hoverLookRef.current.hasLast = false;
        hoverLookRef.current.edgeTurn = 0;
        requestGamePointerLock();
      }
      return !p;
    });
  }, [releasePointerLock, requestGamePointerLock]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const mode = screenRef.current;

      // 前期科普导入首次观看前 5.2s 不可跳过；解锁后仅按 Space / Enter 主动跳过（杜绝鼠标误点跳过！）
      if (mode === 'intro' && !e.repeat) {
        if (code === 'Space' || code === 'Enter') {
          e.preventDefault();
          const locked =
            !seenIntrosRef.current.has(selectedRef.current) &&
            cinematicElapsedRef.current < INTRO_SCIENCE_LOCK_SEC;
          if (locked) return;
          seenIntrosRef.current.add(selectedRef.current);
          skipCinematic();
          return;
        }
      }
      if (mode === 'outro' && !e.repeat) {
        // 死亡教训卡：R = 从犯错前重试；Enter / Space = 继续看完整复盘
        if (deathCardVisibleRef.current) {
          if (code === 'KeyR') {
            e.preventDefault();
            retryFromCheckpoint();
          } else if (code === 'Enter' || code === 'Space') {
            e.preventDefault();
            continueAfterDeathCard();
          }
          return;
        }
        if (code === 'Space' || code === 'Enter' || code === 'Escape') {
          e.preventDefault();
          if (cinematicElapsedRef.current < 1.1) return;
          skipCinematic();
          return;
        }
        if (code === 'KeyR' && !cgPreviewReturnRef.current && cinematicElapsedRef.current >= 1.2) {
          e.preventDefault();
          soundEngine.stopVoice();
          startScenario(selectedRef.current);
          return;
        }
      }

      // 拨打 119 或 AI 舍友弹窗打开时，键盘只交给弹窗输入框/快捷键
      if (phoneOpenRef.current || roommateOpenRef.current) return;

      if (code === 'KeyW' || code === 'ArrowUp') keysRef.current.w = true;
      if (code === 'KeyS' || code === 'ArrowDown') keysRef.current.s = true;
      if (code === 'KeyA' || code === 'ArrowLeft') keysRef.current.a = true;
      if (code === 'KeyD' || code === 'ArrowRight') keysRef.current.d = true;
      if (code === 'KeyQ') keysRef.current.q = true;
      if (code === 'KeyE') keysRef.current.e = true;
      if (code === 'ShiftLeft' || code === 'ShiftRight') keysRef.current.shift = true;
      if (code === 'Space') {
        if (mode === 'playing') e.preventDefault();
        keysRef.current.spray = true;
      }

      if (e.repeat) return;

      if (mode === 'playing') {
        if (code === 'KeyC' || code === 'ControlLeft') {
          pulseRef.current.crouch = true;
        } else if (code === 'KeyF') {
          pulseRef.current.interact = true;
        } else if (code === 'KeyT') {
          pulseRef.current.testDoor = true;
        } else if (code === 'KeyL') {
          pulseRef.current.flashlight = true;
        } else if (code === 'KeyG') {
          e.preventDefault();
          openPhone();
        } else if (code === 'KeyV') {
          e.preventDefault();
          openRoommateAi(null);
        } else if (code === 'KeyP') {
          handleTogglePause();
        } else if (code === 'Escape') {
          if (!document.pointerLockElement) {
            handleTogglePause();
          }
        }
      } else if (mode === 'home' && code === 'Enter' && !homeIntroOpenRef.current) {
        startScenario(selectedRef.current);
      }
      if (code === 'KeyM') handleToggleMute();
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') keysRef.current.w = false;
      if (code === 'KeyS' || code === 'ArrowDown') keysRef.current.s = false;
      if (code === 'KeyA' || code === 'ArrowLeft') keysRef.current.a = false;
      if (code === 'KeyD' || code === 'ArrowRight') keysRef.current.d = false;
      if (code === 'KeyQ') keysRef.current.q = false;
      if (code === 'KeyE') keysRef.current.e = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight') keysRef.current.shift = false;
      if (code === 'Space') keysRef.current.spray = false;
    };

    const onBlur = () => {
      keysRef.current = {
        w: false,
        s: false,
        a: false,
        d: false,
        q: false,
        e: false,
        shift: false,
        spray: false,
      };
      touchMoveRef.current = { forward: 0, strafe: 0 };
      touchSprayRef.current = false;
      hoverLookRef.current.hasLast = false;
      hoverLookRef.current.edgeTurn = 0;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    continueAfterDeathCard,
    handleToggleMute,
    handleTogglePause,
    openPhone,
    openRoommateAi,
    requestGamePointerLock,
    retryFromCheckpoint,
    skipCinematic,
    startScenario,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screen !== 'playing' || paused || phoneOpen || roommateAiOpen) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    dragRef.current = {
      active: true,
      pointerType: e.pointerType,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || screen !== 'playing' || paused || phoneOpen || roommateAiOpen) return;
    if (document.pointerLockElement === mountRef.current) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    if (Math.hypot(e.clientX - dragRef.current.startX, e.clientY - dragRef.current.startY) > 6) {
      dragRef.current.moved = true;
    }
    const clean = sanitizeMouseDelta(dx, dy, HOVER_LOOK_SPIKE_PX, HOVER_LOOK_MAX_STEP_PX);
    if (clean.rejectedSpike) return;
    const scaleYaw = e.pointerType === 'mouse' ? 0.0042 : 0.0052;
    const scalePitch = e.pointerType === 'mouse' ? 0.0034 : 0.0042;
    pulseRef.current.yawDelta -= clean.dx * scaleYaw;
    pulseRef.current.pitchDelta -= clean.dy * scalePitch;
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    if (d.active && d.pointerType === 'mouse' && !d.moved && screen === 'playing' && !paused && !phoneOpen && !roommateAiOpen) {
      requestGamePointerLock();
    }
    dragRef.current.active = false;
  };

  const handleBackHome = () => {
    releasePointerLock();
    cancelRoommateBark(true);
    soundEngine.stopVoice();
    cinematicSeqRef.current = null;
    deathCardArmedRef.current = false;
    deathCardVisibleRef.current = false;
    phoneOpenRef.current = false;
    roommateOpenRef.current = false;
    setDeathCard(null);
    setPhoneOpen(false);
    setRoommateAiOpen(false);
    setRoommateCrisis(null);
    setActiveCinematic(null);
    setCinematicFrame(null);
    simRef.current = createInitialState(selectedScenario);
    setPaused(false);
    setReport(null);
    setScreen('home');
  };

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#090d14] select-none">
      <div
        ref={mountRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`absolute inset-0 w-full h-full touch-none ${
          screen === 'playing'
            ? pointerLocked
              ? 'cursor-none'
              : 'cursor-crosshair'
            : 'cursor-default'
        }`}
      />

      {texturePct < 100 && (
        <div className="pointer-events-none fixed bottom-3 right-3 z-30 flex items-center gap-2 rounded-full bg-slate-950/80 border border-white/15 px-3 py-1.5 text-[11px] font-mono text-slate-300 backdrop-blur-md">
          <span>加载 3D 场景材质 {texturePct}%</span>
          <div className="w-16 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div className="h-full bg-emerald-400 transition-[width] duration-150" style={{ width: `${texturePct}%` }} />
          </div>
        </div>
      )}

      {screen === 'home' && (!homeIntroOpen || homeRevealing) && (
        <StartScreen
          unlockedEndingCount={unlockedEndings.length}
          drillUnlocked={drillUnlocked || judgeMode}
          reduceMotion={reduceMotion}
          onStart={() => {
            cgPreviewReturnRef.current = null;
            setIsGalleryPreview(false);
            startScenario('corridor_escape');
          }}
          onStartDrill={() => {
            cgPreviewReturnRef.current = null;
            setIsGalleryPreview(false);
            startScenario('mystery_drill');
          }}
          onOpenEndings={() => setEndingGalleryOpen(true)}
          onReplayHomeVideo={() => {
            soundEngine.unlock();
            homeIntroTimeRef.current = 0;
            homeRevealingRef.current = false;
            setHomeRevealing(false);
            setHomeIntroUnmuted(true);
            setHomeIntroOpen(true);
            rendererRef.current?.triggerTransitionWarp(0.45);
          }}
          onToggleReduceMotion={() => setReduceMotion((v) => !v)}
        />
      )}

      {screen === 'home' && homeIntroOpen && (
        <HomeIntroVideo
          timeRef={homeIntroTimeRef}
          initialUnmuted={homeIntroUnmuted}
          globalMuted={muted}
          reduceMotion={reduceMotion}
          onAudioChange={(enabled) => {
            homeIntroAudioOnRef.current = enabled;
          }}
          onActCut={() => {
            rendererRef.current?.triggerTransitionWarp(0.28);
          }}
          onBeginReveal={() => {
            homeRevealingRef.current = true;
            setHomeRevealing(true);
            rendererRef.current?.resetPreviewClock();
            rendererRef.current?.triggerTransitionWarp(0.26);
          }}
          onFinish={() => {
            homeRevealingRef.current = false;
            setHomeRevealing(false);
            setHomeIntroOpen(false);
          }}
        />
      )}

      {(screen === 'intro' || screen === 'outro') && activeCinematic && cinematicFrame && (
        <CinematicOverlay
          sequence={activeCinematic}
          frame={cinematicFrame}
          previewMode={isGalleryPreview}
          reduceMotion={reduceMotion}
          skipLockedSec={
            screen === 'intro' && !seenIntrosRef.current.has(selectedScenario)
              ? Math.max(0, Math.ceil(INTRO_SCIENCE_LOCK_SEC - cinematicFrame.elapsedSec))
              : 0
          }
          onSkip={skipCinematic}
          onQuickRetry={() => {
            cgPreviewReturnRef.current = null;
            setIsGalleryPreview(false);
            startScenario(selectedScenario);
          }}
        />
      )}

      {screen === 'outro' && deathCard && (
        <DeathCard
          title={deathCard.title}
          lesson={deathCard.lesson}
          checkpointSec={deathCard.checkpointSec}
          onRetryCheckpoint={retryFromCheckpoint}
          onRestart={() => {
            deathCardVisibleRef.current = false;
            setDeathCard(null);
            soundEngine.stopVoice();
            startScenario(selectedScenario);
          }}
          onContinue={continueAfterDeathCard}
        />
      )}

      {webglError && (
        <div className="fixed inset-0 z-50 bg-[#090d14] flex items-center justify-center p-6">
          <div className="max-w-md rounded-2xl border border-rose-500/50 bg-slate-950/95 p-6 text-center space-y-3 shadow-2xl">
            <h2 className="text-lg font-black text-rose-300">3D 渲染暂不可用</h2>
            <p className="text-sm text-slate-300 leading-relaxed">{webglError}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-hardware px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-black text-sm"
            >
              重新加载页面
            </button>
          </div>
        </div>
      )}

      {screen === 'playing' && phoneOpen && (
        <PhoneCallModal
          seed={hudState.seed + hudState.checkpointRetries}
          hazardUnknown={hudState.scenarioId === 'mystery_drill' && !hudState.leftDormRoom}
          onChoose={(q) => closePhone(q)}
          onClose={() => closePhone(null)}
        />
      )}

      {screen === 'playing' && roommateAiOpen && (
        <RoommateAiModal
          state={hudState}
          crisis={roommateCrisis}
          onConfirmOrder={(order) => closeRoommateAi(order)}
          onClose={() => closeRoommateAi(null)}
        />
      )}

      {screen === 'playing' && (
        <GameHud
          state={hudState}
          paused={paused}
          muted={muted}
          pointerLocked={pointerLocked}
          reduceMotion={reduceMotion}
          voiceRate={voiceRate}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onToggleReduceMotion={() => setReduceMotion((v) => !v)}
          onToggleVoiceRate={handleToggleVoiceRate}
          onRestart={() => startScenario(selectedScenario)}
          onBackHome={handleBackHome}
          onActionCrouch={() => {
            pulseRef.current.crouch = true;
          }}
          onActionFlashlight={() => {
            pulseRef.current.flashlight = true;
          }}
          onActionInteract={() => {
            pulseRef.current.interact = true;
          }}
          onActionTestDoor={() => {
            pulseRef.current.testDoor = true;
          }}
          onActionSpray={(held) => {
            touchSprayRef.current = held;
          }}
          onTouchMove={(forward, strafe) => {
            touchMoveRef.current = { forward, strafe };
          }}
          onOpenPhone={openPhone}
          onOpenRoommateAi={() => openRoommateAi(null)}
          aiRoommateBark={aiRoommateBark}
        />
      )}

      {screen === 'report' && report && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 bg-slate-950/85 flex items-center justify-center text-emerald-400 font-bold">
              正在生成《火场逃生实战体检单》…
            </div>
          }
        >
          <ReportModal
            report={report}
            unlockedEndingIds={unlockedEndings}
            drillUnlocked={drillUnlocked || judgeMode}
            onStartDrill={() => {
              cgPreviewReturnRef.current = null;
              setIsGalleryPreview(false);
              startScenario('mystery_drill');
            }}
            onReplay={() => {
              cgPreviewReturnRef.current = null;
              setIsGalleryPreview(false);
              startScenario(selectedScenario);
            }}
            onReplayCase={handleReplayCaseAnimation}
            onOpenEndings={() => setEndingGalleryOpen(true)}
            onBackHome={handleBackHome}
          />
        </Suspense>
      )}

      {endingGalleryOpen && (
        <CgGalleryModal
          unlockedIds={unlockedEndings}
          judgeMode={judgeMode}
          onToggleJudgeMode={() => setJudgeMode((v) => !v)}
          onPlayEnding={handlePlayGalleryEnding}
          onClose={() => setEndingGalleryOpen(false)}
        />
      )}
    </div>
  );
}

function dispatchCinematicSound(sfx?: CinematicSfxCue): void {
  if (!sfx) return;
  switch (sfx) {
    case 'cinema_boom':
      soundEngine.playCinemaBoom();
      break;
    case 'spark':
      soundEngine.playSparkZap();
      break;
    case 'ignition':
      soundEngine.playIgnitionWhoosh();
      break;
    case 'cctv_static':
      soundEngine.playCctvStatic();
      break;
    case 'phone_vibrate':
      soundEngine.playPhoneVibrate();
      break;
    case 'alarm':
      soundEngine.playAlarmPull();
      break;
    case 'outage':
      soundEngine.playPowerOutage();
      break;
    case 'cough':
      soundEngine.playCough();
      break;
    case 'backdraft':
      soundEngine.playBackdraft();
      break;
    case 'water_shock':
      soundEngine.playWaterShock();
      break;
    case 'elevator':
      soundEngine.playElevatorTrap();
      break;
    case 'faint_collapse':
      soundEngine.playFaintCollapse();
      break;
    case 'faint_blackout':
      soundEngine.playFaintBlackout();
      break;
    case 'siren':
      soundEngine.playRescueSiren();
      break;
    case 'win_chime':
      soundEngine.playWin();
      break;
    default:
      break;
  }
}

function dispatchEscapeSounds(state: SimState): void {
  for (const ev of state.events) {
    switch (ev.type) {
      case 'wet_towel':
        soundEngine.playWaterSplash();
        break;
      case 'wake_roommate':
      case 'wake_roommate_ready':
      case 'wake_roommate_hot':
        // 仅播拍醒动作音效；舍友说话全量交由实时 AI(Ryan) 单声线输出，杜绝旧静态语音重音/错位
        soundEngine.playWakeRoommate();
        break;
      case 'neighbor_plea':
        soundEngine.playNeighborHelpPlea();
        break;
      case 'roommate_corridor_notowel':
      case 'roommate_crouch_cue':
      case 'roommate_breaker_cue':
      case 'roommate_stairwell_cue':
      case 'roommate_low_o2_warn':
      case 'roommate_low_o2_critical':
        // 已彻底停用 8 条旧静态舍友 MP3，统一由 Qwen3-Omni-Flash(Ryan) 实时急喊接管
        break;
      case 'stairwell_enter':
        soundEngine.playDoorOpen();
        break;
      case 'neighbor_warned':
        soundEngine.playNeighborKnock();
        break;
      case 'breaker_cut':
        soundEngine.playBreakerPull();
        break;
      case 'water_shock':
        soundEngine.playWaterShock();
        break;
      case 'ceiling_warn':
        soundEngine.playCeilingWarn();
        break;
      case 'ceiling_fall':
        soundEngine.playCeilingCrash();
        break;
      case 'door_test_cool':
        soundEngine.playDoorTestCool();
        break;
      case 'door_test_hot':
        soundEngine.playDoorTestHot();
        break;
      case 'door_open':
        soundEngine.playDoorOpen();
        break;
      case 'door_close':
        soundEngine.playDoorClose();
        break;
      case 'door_blocked':
        soundEngine.playBlockedDoor();
        break;
      case 'door_seal':
        soundEngine.playDoorSeal();
        break;
      case 'backdraft':
        soundEngine.playBackdraft();
        break;
      case 'elevator_trap':
        soundEngine.playElevatorTrap();
        break;
      case 'alarm_pull':
        soundEngine.playAlarmPull();
        break;
      case 'cabinet_open':
        soundEngine.playCabinetOpen();
        break;
      case 'pickup_extinguisher':
        soundEngine.playPickup();
        break;
      case 'fire_extinguished':
        soundEngine.playFireExtinguished();
        break;
      case 'power_outage':
        soundEngine.playPowerOutage();
        break;
      case 'flashlight_toggle':
        soundEngine.playFlashlightClick();
        break;
      case 'balcony_open':
        soundEngine.playWindowSlide();
        break;
      case 'window_call_119':
      case 'call_119':
        soundEngine.playCall119();
        break;
      case 'fire_out_of_control':
        soundEngine.playIgnitionWhoosh();
        break;
      case 'late_pressure':
        soundEngine.playCough();
        break;
      case 'wave_rescue':
        soundEngine.playWaveHorn();
        break;
      case 'cough':
        soundEngine.playCough();
        break;
      case 'escape_win':
      case 'rescue_win':
        soundEngine.playWin();
        break;
      case 'fail_asphyxia':
      case 'fail_burn':
      case 'fail_timeout':
        soundEngine.playFail();
        break;
      default:
        break;
    }
  }
}
