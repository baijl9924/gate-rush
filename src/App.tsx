import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { CgGalleryModal } from './components/CgGalleryModal';
import { CinematicOverlay } from './components/CinematicOverlay';
import { DeathCard } from './components/DeathCard';
import { GameHud } from './components/GameHud';
import { PhoneCallModal } from './components/PhoneCallModal';
import { QuizModal } from './components/QuizModal';
import { StartScreen } from './components/StartScreen';
import { loadQuizRecord, QuizRecord, saveQuizRecord } from './config/quiz';
import {
  buildPreviewCinematic,
  CinematicSequence,
  CinematicSfxCue,
  ENDING_ID_SET,
  EndingId,
  getIntroCinematic,
  getOutroCaseCinematic,
  resolveEndingItem,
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
import { Call119Quality, EscapeInput, FullEscapeReport, SimState } from './sim/types';

const ReportModal = React.lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);

type ScreenMode = 'home' | 'intro' | 'playing' | 'outro' | 'report';

const INTRO_SCIENCE_LOCK_SEC = 5.2;
const ENDINGS_STORAGE_KEY = 'smoke_escape_unlocked_endings_v1';
const DRILL_UNLOCK_KEY = 'smoke_escape_drill_unlocked_v1';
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
  const [deathCard, setDeathCard] = useState<DeathCardState | null>(null);
  const [drillUnlocked, setDrillUnlocked] = useState(() => readFlag(DRILL_UNLOCK_KEY));
  const [judgeMode] = useState(
    () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('judge') === '1'
  );
  const [quizMode, setQuizMode] = useState<'pre' | 'post' | null>(null);
  const [quizRecord, setQuizRecord] = useState<QuizRecord>(() => loadQuizRecord());
  const [texturePct, setTexturePct] = useState(0);
  const [hudState, setHudState] = useState<SimState>(() => createInitialState('corridor_escape'));
  const [report, setReport] = useState<FullEscapeReport | null>(null);

  // 当前播放中的 3D 电影开场/结局序列与实时采样帧 + 7 大结局图鉴状态
  const [activeCinematic, setActiveCinematic] = useState<CinematicSequence | null>(null);
  const [cinematicFrame, setCinematicFrame] = useState<SampledCinematicFrame | null>(null);
  const [endingGalleryOpen, setEndingGalleryOpen] = useState(false);
  const [isGalleryPreview, setIsGalleryPreview] = useState(false);
  const [unlockedEndings, setUnlockedEndings] = useState<string[]>(() => loadUnlockedEndings());

  const simRef = useRef<SimState>(hudState);
  const screenRef = useRef<ScreenMode>(screen);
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
  const checkpointsRef = useRef<SimState[]>([]);
  const deathCardArmedRef = useRef(false);
  const deathCardVisibleRef = useRef(false);
  const finalStateRef = useRef<SimState | null>(null);

  screenRef.current = screen;
  pausedRef.current = paused;
  selectedRef.current = selectedScenario;
  phoneOpenRef.current = phoneOpen;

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
  });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });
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

  // ---- 掏手机拨打 119（任何时刻可用，选择报警内容期间演练暂停） ----
  const openPhoneRef = useRef<() => void>(() => {});
  const openPhone = useCallback(() => {
    if (screenRef.current !== 'playing' || pausedRef.current) return;
    if (simRef.current.called119 || simRef.current.finished || phoneOpenRef.current) return;
    releasePointerLock();
    phoneOpenRef.current = true;
    setPhoneOpen(true);
  }, [releasePointerLock]);
  openPhoneRef.current = openPhone;

  const closePhone = useCallback(
    (quality: Call119Quality | null) => {
      if (quality) pulseRef.current.call119 = quality;
      phoneOpenRef.current = false;
      setPhoneOpen(false);
      hoverLookRef.current.hasLast = false;
      requestGamePointerLock();
    },
    [requestGamePointerLock]
  );

  const beginCinematic = useCallback(
    (seq: CinematicSequence, targetMode: 'intro' | 'outro', recordUnlock = true) => {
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
      setScreen(targetMode);
      const b0 = seq.beats[0];
      if (b0) {
        cinematicLastBeatRef.current = 0;
        rendererRef.current?.triggerCinematicCue(b0.sfx, b0.sparkPos);
        dispatchCinematicSound(b0.sfx);
      }
    },
    [markEndingUnlocked]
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
      setScreen('playing');
      // 跳过开场属于实时用户交互，立即自动锁定 FPS 视野锚点（无需再额外点一下画面！）
      requestGamePointerLock();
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

    const r = new ThreeEscapeRenderer(el, (pct) => setTexturePct(pct));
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
            cinematicLastBeatRef.current = frame.beatIndex;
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

          soundEngine.syncAmbience({
            active: true,
            alarmActive: curScreen === 'intro' && frame.elapsedSec > 5.0,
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

      if (curScreen === 'playing' && !isPaused && !phoneOpenRef.current) {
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
          const edgeYaw =
            !document.pointerLockElement ? hoverLookRef.current.edgeTurn * KEY_TURN_SPEED * 0.9 * FIXED_DT : 0;
          const keyYaw = ((k.q ? 1 : 0) - (k.e ? 1 : 0)) * KEY_TURN_SPEED * FIXED_DT + edgeYaw;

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
          };

          pulseRef.current.crouch = false;
          pulseRef.current.interact = false;
          pulseRef.current.testDoor = false;
          pulseRef.current.flashlight = false;
          pulseRef.current.yawDelta = 0;
          pulseRef.current.pitchDelta = 0;
          pulseRef.current.call119 = null;

          const next = step(simRef.current, input, FIXED_DT);
          simRef.current = next;

          // 走出 402 寝室进入走廊时，若室内“去湿毛巾”语音仍在播则立刻截停，杜绝语音滞后出戏！
          if (next.player.z < 2.15) {
            soundEngine.stopVoiceIf(['roommate_wake', 'roommate_wake_ready', 'roommate_wake_hot']);
          }

          if (next.events.length > 0) {
            r.triggerEvents(next);
            dispatchEscapeSounds(next);
            if (next.events.some((ev) => ev.type === 'phone_prompt')) {
              openPhoneRef.current();
            }
          }

          if (next.finished) {
            releasePointerLock();
            finalStateRef.current = next;
            if (next.survived) {
              writeFlag(DRILL_UNLOCK_KEY, true);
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
        if (hudSyncAccum >= 0.06) {
          hudSyncAccum = 0;
          setHudState(simRef.current);
        }
      } else {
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

      r.render(simRef.current, rawDt, curScreen === 'home');
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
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
      if (screenRef.current !== 'playing' || pausedRef.current || phoneOpenRef.current) {
        hoverLookRef.current.hasLast = false;
        hoverLookRef.current.edgeTurn = 0;
        return;
      }

      // 1. 已锁定原生 Pointer Lock：过滤 Chromium 光标回中暴冲尖峰，保证 360° 丝滑精准转向！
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
        return;
      }

      // 2. 尚未锁定时：仅在悬停顶部工具栏按钮（暂停/静音/清单）时暂停转视角，绝不被屏幕中央 F/T 提示打断！
      if (e.target instanceof HTMLElement && e.target.closest('[data-hud-toolbar="true"]')) {
        hoverLookRef.current.hasLast = false;
        hoverLookRef.current.edgeTurn = 0;
        return;
      }

      const hl = hoverLookRef.current;
      if (hl.hasLast) {
        const clean = sanitizeMouseDelta(
          e.clientX - hl.lastX,
          e.clientY - hl.lastY,
          HOVER_LOOK_SPIKE_PX,
          HOVER_LOOK_MAX_STEP_PX
        );
        if (!clean.rejectedSpike) {
          pulseRef.current.yawDelta -= clean.dx * 0.0032;
          pulseRef.current.pitchDelta -= clean.dy * 0.0024;
        }
      }
      hl.lastX = e.clientX;
      hl.lastY = e.clientY;
      hl.hasLast = true;

      // 靠近左右屏幕边缘时平滑持续转向，不锁指针也能 360° 自由环顾！
      const edgeZone = 44;
      const w = window.innerWidth || 1280;
      if (e.clientX <= edgeZone) {
        hl.edgeTurn = (edgeZone - e.clientX) / edgeZone;
      } else if (e.clientX >= w - edgeZone) {
        hl.edgeTurn = -((e.clientX - (w - edgeZone)) / edgeZone);
      } else {
        hl.edgeTurn = 0;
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
      setPhoneOpen(false);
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
    [beginCinematic, releasePointerLock]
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
    requestGamePointerLock();
  }, [requestGamePointerLock]);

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
    [beginCinematic, releasePointerLock]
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

      // 拨打 119 弹窗打开时，键盘只交给弹窗（1/2/3 选择、Esc 挂断）
      if (phoneOpenRef.current) return;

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

      if (mode === 'playing' && !pausedRef.current && !document.pointerLockElement) {
        // 自动播完开场进入游戏后，首次按任意移动/交互键即静默锁定原生 FPS 视野锚点（不响应长按重复键）
        if (
          code === 'KeyW' ||
          code === 'KeyA' ||
          code === 'KeyS' ||
          code === 'KeyD' ||
          code === 'KeyC' ||
          code === 'KeyF' ||
          code === 'KeyT'
        ) {
          requestGamePointerLock();
        }
      }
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
          openPhone();
        } else if (code === 'KeyP') {
          handleTogglePause();
        } else if (code === 'Escape') {
          if (!document.pointerLockElement) {
            handleTogglePause();
          }
        }
      } else if (mode === 'home' && code === 'Enter') {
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
    requestGamePointerLock,
    retryFromCheckpoint,
    skipCinematic,
    startScenario,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screen !== 'playing' || paused) return;
    if (e.pointerType === 'mouse' && e.button === 0) {
      requestGamePointerLock();
      return;
    }
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    // 桌面鼠标视角已由全局 pointermove 接管（支持原生锁鼠标 + 免点击直控），这里仅处理触屏/手写笔滑动
    if (e.pointerType === 'mouse') return;
    if (!dragRef.current.active || screen !== 'playing' || paused) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    pulseRef.current.yawDelta -= dx * 0.0052;
    pulseRef.current.pitchDelta -= dy * 0.0042;
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleBackHome = () => {
    releasePointerLock();
    soundEngine.stopVoice();
    cinematicSeqRef.current = null;
    deathCardArmedRef.current = false;
    deathCardVisibleRef.current = false;
    phoneOpenRef.current = false;
    setDeathCard(null);
    setPhoneOpen(false);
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

      {screen === 'home' && (
        <StartScreen
          unlockedEndingCount={unlockedEndings.length}
          drillUnlocked={drillUnlocked || judgeMode}
          preQuizScore={quizRecord.pre ? quizRecord.pre.score : null}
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
          onOpenPreQuiz={() => setQuizMode('pre')}
          onOpenEndings={() => setEndingGalleryOpen(true)}
          onToggleReduceMotion={() => setReduceMotion((v) => !v)}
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

      {screen === 'playing' && phoneOpen && (
        <PhoneCallModal
          seed={hudState.seed + hudState.checkpointRetries}
          onChoose={(q) => closePhone(q)}
          onClose={() => closePhone(null)}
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
            postQuizScore={quizRecord.post ? quizRecord.post.score : null}
            preQuizScore={quizRecord.pre ? quizRecord.pre.score : null}
            drillUnlocked={drillUnlocked || judgeMode}
            onOpenPostQuiz={() => setQuizMode('post')}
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
          onPlayEnding={handlePlayGalleryEnding}
          onClose={() => setEndingGalleryOpen(false)}
        />
      )}

      {quizMode && (
        <QuizModal
          mode={quizMode}
          record={quizRecord}
          run={
            report
              ? {
                  ending: resolveEndingItem(report.metrics).code,
                  score: report.metrics.survivalScore,
                  survived: report.metrics.survived,
                  retries: report.metrics.checkpointRetries,
                  called119: report.metrics.called119,
                }
              : null
          }
          onFinish={(result) => {
            setQuizRecord((prev) => {
              const next = { ...prev, [quizMode]: result };
              saveQuizRecord(next);
              return next;
            });
          }}
          onClose={() => setQuizMode(null)}
          onStartDrill={
            quizMode === 'pre'
              ? () => {
                  setQuizMode(null);
                  cgPreviewReturnRef.current = null;
                  setIsGalleryPreview(false);
                  startScenario('corridor_escape');
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function dispatchCinematicSound(sfx?: CinematicSfxCue): void {
  if (!sfx) return;
  switch (sfx) {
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
        soundEngine.playWakeRoommate('need_towel');
        break;
      case 'wake_roommate_ready':
        soundEngine.playWakeRoommate('ready');
        break;
      case 'wake_roommate_hot':
        soundEngine.playWakeRoommate('hot');
        break;
      case 'roommate_corridor_notowel':
        soundEngine.playVoice('roommate_corridor_notowel', 'direct', 0.96, true);
        break;
      case 'neighbor_plea':
        soundEngine.playNeighborHelpPlea();
        break;
      case 'roommate_crouch_cue':
        soundEngine.playVoice('roommate_crouch', 'direct', 0.96, false);
        break;
      case 'roommate_breaker_cue':
        soundEngine.playVoice('roommate_breaker', 'direct', 0.96, false);
        break;
      case 'roommate_stairwell_cue':
        soundEngine.playVoice('roommate_stairwell', 'direct', 0.96, true);
        break;
      case 'roommate_low_o2_warn':
        soundEngine.playVoice('roommate_low_o2_warn', 'direct', 0.98, true);
        break;
      case 'roommate_low_o2_critical':
        soundEngine.playVoice('roommate_low_o2_critical', 'direct', 1.0, true);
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
