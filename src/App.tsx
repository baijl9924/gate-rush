import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { CinematicOverlay } from './components/CinematicOverlay';
import { GameHud } from './components/GameHud';
import { StartScreen } from './components/StartScreen';
import {
  CinematicSequence,
  CinematicSfxCue,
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
import { EscapeInput, FullEscapeReport, SimState } from './sim/types';

const ReportModal = React.lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);

type ScreenMode = 'home' | 'intro' | 'playing' | 'outro' | 'report';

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
  const [pointerLocked, setPointerLocked] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [hudState, setHudState] = useState<SimState>(() => createInitialState('corridor_escape'));
  const [report, setReport] = useState<FullEscapeReport | null>(null);

  // 当前播放中的 3D 电影开场/案例复盘序列与实时采样帧
  const [activeCinematic, setActiveCinematic] = useState<CinematicSequence | null>(null);
  const [cinematicFrame, setCinematicFrame] = useState<SampledCinematicFrame | null>(null);

  const simRef = useRef<SimState>(hudState);
  const screenRef = useRef<ScreenMode>(screen);
  const pausedRef = useRef<boolean>(paused);
  const selectedRef = useRef<ScenarioId>(selectedScenario);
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

  const releasePointerLock = useCallback(() => {
    if (typeof document !== 'undefined' && document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // 忽略受限环境退出锁失败
      }
    }
  }, []);

  const beginCinematic = useCallback(
    (seq: CinematicSequence, targetMode: 'intro' | 'outro') => {
      soundEngine.stopVoice();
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
    []
  );

  const skipCinematic = useCallback(() => {
    soundEngine.stopVoice();
    const mode = screenRef.current;
    if (mode === 'intro') {
      cinematicSeqRef.current = null;
      setActiveCinematic(null);
      setCinematicFrame(null);
      setScreen('playing');
    } else if (mode === 'outro') {
      cinematicSeqRef.current = null;
      setActiveCinematic(null);
      setCinematicFrame(null);
      setScreen('report');
    }
  }, []);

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

          if (cinematicElapsedRef.current >= seq.durationSec) {
            cinematicSeqRef.current = null;
            setActiveCinematic(null);
            setCinematicFrame(null);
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
          const keyYaw = ((k.q ? 1 : 0) - (k.e ? 1 : 0)) * KEY_TURN_SPEED * FIXED_DT;

          const input: EscapeInput = {
            forward: tm.forward !== 0 ? tm.forward : (k.w ? 1 : 0) - (k.s ? 1 : 0),
            strafe: tm.strafe !== 0 ? tm.strafe : (k.d ? 1 : 0) - (k.a ? 1 : 0),
            turnYaw: keyYaw + pulseRef.current.yawDelta,
            turnPitch: pulseRef.current.pitchDelta,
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
      setPointerLocked(locked);
      if (locked) dragRef.current.active = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (screenRef.current !== 'playing' || pausedRef.current) return;
      if (mountRef.current && document.pointerLockElement === mountRef.current) {
        pulseRef.current.yawDelta -= e.movementX * 0.0024;
        pulseRef.current.pitchDelta -= e.movementY * 0.0021;
      }
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousemove', onMouseMove);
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
      beginCinematic(outroSeqRef.current, 'outro');
    }
  }, [beginCinematic]);

  const handleSelectScenario = useCallback((id: ScenarioId) => {
    setSelectedScenario(id);
    simRef.current = createInitialState(id);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  const handleTogglePause = useCallback(() => {
    setPaused((p) => {
      if (!p) releasePointerLock();
      return !p;
    });
  }, [releasePointerLock]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      const mode = screenRef.current;

      // 开场导入或大结局动画中：按 Space / Enter / Escape 一键跳过！（大结局前 1.1s 锁死键盘防误触跳过）
      if ((mode === 'intro' || mode === 'outro') && !e.repeat) {
        if (code === 'Space' || code === 'Enter' || code === 'Escape') {
          e.preventDefault();
          if (mode === 'outro' && cinematicElapsedRef.current < 1.1) return;
          skipCinematic();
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
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleToggleMute, handleTogglePause, skipCinematic, startScenario]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screen !== 'playing' || paused) return;
    if (e.pointerType === 'mouse' && e.button === 0 && mountRef.current && !document.pointerLockElement) {
      try {
        const res = mountRef.current.requestPointerLock?.() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // 降级为拖拽视角
      }
    }
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (document.pointerLockElement === mountRef.current) return;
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
          selectedScenario={selectedScenario}
          onSelectScenario={handleSelectScenario}
          onStart={() => startScenario(selectedScenario)}
        />
      )}

      {(screen === 'intro' || screen === 'outro') && activeCinematic && cinematicFrame && (
        <CinematicOverlay
          sequence={activeCinematic}
          frame={cinematicFrame}
          onSkip={skipCinematic}
        />
      )}

      {screen === 'playing' && (
        <GameHud
          state={hudState}
          paused={paused}
          muted={muted}
          pointerLocked={pointerLocked}
          reduceMotion={reduceMotion}
          onTogglePause={handleTogglePause}
          onToggleMute={handleToggleMute}
          onToggleReduceMotion={() => setReduceMotion((v) => !v)}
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
            onReplay={() => startScenario(selectedScenario)}
            onReplayCase={handleReplayCaseAnimation}
            onNextScenario={(nextId) => startScenario(nextId)}
            onBackHome={handleBackHome}
          />
        </Suspense>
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
    case 'elevator':
      soundEngine.playElevatorTrap();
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
        soundEngine.playWakeRoommate();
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
