import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { CgGalleryModal } from './components/CgGalleryModal';
import { CinematicOverlay } from './components/CinematicOverlay';
import { GameHud } from './components/GameHud';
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
import { EscapeInput, FullEscapeReport, SimState } from './sim/types';

const ReportModal = React.lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);

type ScreenMode = 'home' | 'intro' | 'playing' | 'outro' | 'report';

const INTRO_SCIENCE_LOCK_SEC = 5.2;
const ENDINGS_STORAGE_KEY = 'smoke_escape_unlocked_endings_v1';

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
  const [reduceMotion, setReduceMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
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

  screenRef.current = screen;
  pausedRef.current = paused;
  selectedRef.current = selectedScenario;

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

    const r = new ThreeEscapeRenderer(el);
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
          cinematicElapsedRef.current += rawDt;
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

      if (curScreen === 'playing' && !isPaused) {
        const timeScale = r.feel.getTimeScale();
        accum += rawDt * timeScale;

        while (accum >= FIXED_DT && !simRef.current.finished) {
          accum -= FIXED_DT;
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
          };

          pulseRef.current.crouch = false;
          pulseRef.current.interact = false;
          pulseRef.current.testDoor = false;
          pulseRef.current.flashlight = false;
          pulseRef.current.yawDelta = 0;
          pulseRef.current.pitchDelta = 0;

          const next = step(simRef.current, input, FIXED_DT);
          simRef.current = next;

          // 走出 402 寝室进入走廊时，若室内“去湿毛巾”语音仍在播则立刻截停，杜绝语音滞后出戏！
          if (next.player.z < 2.15) {
            soundEngine.stopVoiceIf(['roommate_wake', 'roommate_wake_ready', 'roommate_wake_hot']);
          }

          if (next.events.length > 0) {
            r.triggerEvents(next);
            dispatchEscapeSounds(next);
          }

          if (next.finished) {
            releasePointerLock();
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
      if (screenRef.current !== 'playing' || pausedRef.current) {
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

  const handleReplayCaseAnimation = useCallback(() => {
    if (outroSeqRef.current) {
      soundEngine.unlock();
      cgPreviewReturnRef.current = null;
      setIsGalleryPreview(false);
      beginCinematic(outroSeqRef.current, 'outro');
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
        if (code === 'Space' || code === 'Enter' || code === 'Escape') {
          e.preventDefault();
          if (cinematicElapsedRef.current < 1.1) return;
          skipCinematic();
          return;
        }
        if (code === 'KeyR' && !cgPreviewReturnRef.current && cinematicElapsedRef.current >= 1.2) {
          e.preventDefault();
          soundEngine.stopVoice();
          startScenario('corridor_escape');
          return;
        }
      }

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
  }, [handleToggleMute, handleTogglePause, requestGamePointerLock, skipCinematic, startScenario]);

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
    cinematicSeqRef.current = null;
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

      {screen === 'home' && (
        <StartScreen
          unlockedEndingCount={unlockedEndings.length}
          onStart={() => {
            cgPreviewReturnRef.current = null;
            setIsGalleryPreview(false);
            startScenario('corridor_escape');
          }}
          onOpenEndings={() => setEndingGalleryOpen(true)}
        />
      )}

      {(screen === 'intro' || screen === 'outro') && activeCinematic && cinematicFrame && (
        <CinematicOverlay
          sequence={activeCinematic}
          frame={cinematicFrame}
          previewMode={isGalleryPreview}
          skipLockedSec={
            screen === 'intro' && !seenIntrosRef.current.has(selectedScenario)
              ? Math.max(0, Math.ceil(INTRO_SCIENCE_LOCK_SEC - cinematicFrame.elapsedSec))
              : 0
          }
          onSkip={skipCinematic}
          onQuickRetry={() => {
            cgPreviewReturnRef.current = null;
            setIsGalleryPreview(false);
            startScenario('corridor_escape');
          }}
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
            onReplay={() => {
              cgPreviewReturnRef.current = null;
              setIsGalleryPreview(false);
              startScenario('corridor_escape');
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
        soundEngine.playCall119();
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
