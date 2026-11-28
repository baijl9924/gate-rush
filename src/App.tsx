import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { GameHud } from './components/GameHud';
import { StartScreen } from './components/StartScreen';
import { FIXED_DT } from './config/constants';
import { DEFAULT_INFERENCE_CONFIG, InferenceConfig } from './config/inferenceLab';
import { getLevelConfig, LevelId } from './config/levels';
import { CameraMode, ThreeTokenRenderer } from './render/threeRenderer';
import { computeAutopilotInput, createInitialState, EMPTY_INPUT, step } from './sim/engine';
import { buildFullReport } from './sim/metrics';
import { FullReport, PlayerInput, SimState } from './sim/types';

const ReportModal = React.lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);

type ScreenMode = 'home' | 'playing' | 'report';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ThreeTokenRenderer | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('home');
  const [selectedLevel, setSelectedLevel] = useState<LevelId>('greenbus');
  const [inference, setInference] = useState<InferenceConfig>(DEFAULT_INFERENCE_CONFIG);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [cameraMode, setCameraMode] = useState<CameraMode>('fpv');
  const [hudState, setHudState] = useState<SimState>(() =>
    createInitialState('greenbus', undefined, DEFAULT_INFERENCE_CONFIG)
  );
  const [report, setReport] = useState<FullReport | null>(null);

  const simRef = useRef<SimState>(hudState);
  const screenRef = useRef<ScreenMode>(screen);
  const pausedRef = useRef<boolean>(paused);
  const selectedLevelRef = useRef<LevelId>(selectedLevel);
  const inferenceRef = useRef<InferenceConfig>(inference);

  screenRef.current = screen;
  pausedRef.current = paused;
  selectedLevelRef.current = selectedLevel;
  inferenceRef.current = inference;

  const keysRef = useRef({ left: false, right: false, jump: false, boost: false, brake: false });
  const touchRef = useRef({ steer: 0, jump: false, boost: false });
  const pointerDragRef = useRef({ active: false, startX: 0, startY: 0 });

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const r = new ThreeTokenRenderer(el);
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
      const timeScale = curScreen === 'playing' && !isPaused ? r.feel.getTimeScale() : 1.0;

      if (curScreen === 'home') {
        accum += rawDt;
        while (accum >= FIXED_DT) {
          accum -= FIXED_DT;
          const autoIn = computeAutopilotInput(simRef.current);
          let next = step(simRef.current, autoIn, FIXED_DT);
          if (next.finished || next.player.z > next.targetDistance - 120) {
            next = createInitialState(selectedLevelRef.current, undefined, inferenceRef.current);
          }
          simRef.current = next;
        }
        const lv = getLevelConfig(simRef.current.levelId);
        soundEngine.syncRideAudio({
          active: false,
          speedMps: 0,
          boosting: false,
          fever: false,
          urgent: false,
          realm: lv.realm,
          dt: rawDt,
        });
      } else if (curScreen === 'playing' && !isPaused) {
        accum += rawDt * timeScale;
        const k = keysRef.current;
        const t = touchRef.current;
        const steer = t.steer !== 0 ? t.steer : (k.right ? 1 : 0) - (k.left ? 1 : 0);
        const input: PlayerInput = {
          steer,
          jumpPressed: k.jump || t.jump,
          boostHeld: k.boost || t.boost,
          brakeHeld: k.brake,
        };

        while (accum >= FIXED_DT && !simRef.current.finished) {
          accum -= FIXED_DT;
          const next = step(simRef.current, input, FIXED_DT);
          simRef.current = next;

          if (next.events.length > 0) {
            r.triggerEvents(next);
            dispatchEventSounds(next);
          }

          if (next.finished) {
            const finalReport = buildFullReport(next);
            setReport(finalReport);
            setHudState(next);
            setScreen('report');
            break;
          }
        }

        const lv = getLevelConfig(simRef.current.levelId);
        soundEngine.syncRideAudio({
          active: !simRef.current.finished,
          speedMps: simRef.current.player.speed,
          boosting: simRef.current.player.boosting,
          fever: simRef.current.player.feverActive,
          urgent: simRef.current.remainingSec <= 25,
          realm: lv.realm,
          dt: rawDt,
        });

        hudSyncAccum += rawDt;
        if (hudSyncAccum >= 0.05) {
          hudSyncAccum = 0;
          setHudState(simRef.current);
        }
      } else {
        soundEngine.syncRideAudio({
          active: false,
          speedMps: 0,
          boosting: false,
          fever: false,
          urgent: false,
          realm: 'emerald',
          dt: rawDt,
        });
      }

      r.render(simRef.current, rawDt, soundEngine.getBeatPulse());
    };

    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      soundEngine.syncRideAudio({
        active: false,
        speedMps: 0,
        boosting: false,
        fever: false,
        urgent: false,
        realm: 'emerald',
        dt: 0,
      });
      r.dispose();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion]);

  const startRun = useCallback((levelId: LevelId, overrideCfg?: InferenceConfig) => {
    soundEngine.unlock();
    const cfg = overrideCfg ?? inferenceRef.current;
    const fresh = createInitialState(levelId, undefined, cfg);
    simRef.current = fresh;
    rendererRef.current?.feel.reset();
    rendererRef.current?.applyLevelTheme(levelId);
    setSelectedLevel(levelId);
    setInference(cfg);
    setHudState(fresh);
    setReport(null);
    setPaused(false);
    setScreen('playing');
  }, []);

  const handleSelectLevel = useCallback((levelId: LevelId) => {
    setSelectedLevel(levelId);
    const preview = createInitialState(levelId, undefined, inferenceRef.current);
    simRef.current = preview;
    rendererRef.current?.applyLevelTheme(levelId);
  }, []);

  const handleChangeInference = useCallback((cfg: InferenceConfig) => {
    setInference(cfg);
    const preview = createInitialState(selectedLevelRef.current, undefined, cfg);
    simRef.current = preview;
  }, []);

  const handleToggleCamera = useCallback(() => {
    setCameraMode((prev) => {
      const next: CameraMode = prev === 'fpv' ? 'chase' : 'fpv';
      rendererRef.current?.setCameraMode(next);
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') keysRef.current.left = true;
      if (code === 'ArrowRight' || code === 'KeyD') keysRef.current.right = true;
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') {
        if (screenRef.current === 'playing') e.preventDefault();
        keysRef.current.jump = true;
      }
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
        keysRef.current.boost = true;
      }
      if (code === 'ArrowDown' || code === 'KeyS') keysRef.current.brake = true;

      if (e.repeat) return;
      if (code === 'KeyV' && screenRef.current === 'playing') {
        handleToggleCamera();
      } else if ((code === 'KeyP' || code === 'Escape') && screenRef.current === 'playing') {
        setPaused((p) => !p);
      } else if (code === 'KeyM') {
        handleToggleMute();
      } else if (code === 'Enter' && screenRef.current === 'home') {
        startRun(selectedLevelRef.current);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'ArrowLeft' || code === 'KeyA') keysRef.current.left = false;
      if (code === 'ArrowRight' || code === 'KeyD') keysRef.current.right = false;
      if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') keysRef.current.jump = false;
      if (code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyE') {
        keysRef.current.boost = false;
      }
      if (code === 'ArrowDown' || code === 'KeyS') keysRef.current.brake = false;
    };

    const onBlur = () => {
      keysRef.current = { left: false, right: false, jump: false, boost: false, brake: false };
      touchRef.current = { steer: 0, jump: false, boost: false };
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleToggleCamera, handleToggleMute, startRun]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screen !== 'playing' || paused) return;
    pointerDragRef.current = { active: true, startX: e.clientX, startY: e.clientY };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDragRef.current.active || screen !== 'playing' || paused) return;
    const dx = e.clientX - pointerDragRef.current.startX;
    const dy = e.clientY - pointerDragRef.current.startY;
    if (Math.abs(dx) > 10) {
      touchRef.current.steer = Math.max(-1, Math.min(1, dx / 52));
    }
    if (dy < -36) {
      touchRef.current.jump = true;
      pointerDragRef.current.startY = e.clientY;
      setTimeout(() => {
        touchRef.current.jump = false;
      }, 120);
    }
  };

  const handleCanvasPointerUp = () => {
    pointerDragRef.current.active = false;
    touchRef.current.steer = 0;
  };

  const handleBackHome = () => {
    const fresh = createInitialState(selectedLevel, undefined, inferenceRef.current);
    simRef.current = fresh;
    rendererRef.current?.applyLevelTheme(selectedLevel);
    setPaused(false);
    setReport(null);
    setScreen('home');
    Object.assign(keysRef.current, { left: false, right: false, jump: false, boost: false, brake: false });
    Object.assign(touchRef.current, { steer: 0, jump: false, boost: false });
    void EMPTY_INPUT;
  };

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#040812] select-none">
      <div
        ref={mountRef}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        className="absolute inset-0 w-full h-full touch-none"
      />

      {screen === 'home' && (
        <StartScreen
          selectedLevel={selectedLevel}
          inference={inference}
          onSelectLevel={handleSelectLevel}
          onChangeInference={handleChangeInference}
          onStart={() => startRun(selectedLevel)}
        />
      )}

      {screen === 'playing' && (
        <GameHud
          state={hudState}
          paused={paused}
          muted={muted}
          reduceMotion={reduceMotion}
          cameraMode={cameraMode}
          onTogglePause={() => setPaused((p) => !p)}
          onToggleMute={handleToggleMute}
          onToggleReduceMotion={() => setReduceMotion((v) => !v)}
          onToggleCamera={handleToggleCamera}
          onRestart={() => startRun(selectedLevel)}
          onBackHome={handleBackHome}
          onTouchSteer={(dir) => {
            touchRef.current.steer = dir;
          }}
          onTouchJump={(pressed) => {
            touchRef.current.jump = pressed;
          }}
          onTouchBoost={(held) => {
            touchRef.current.boost = held;
          }}
        />
      )}

      {screen === 'report' && report && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-40 bg-slate-950/85 flex items-center justify-center text-[#a3e635] font-mono font-bold">
              正在生成《AI 算力突围压测体检单》…
            </div>
          }
        >
          <ReportModal
            report={report}
            onReplay={() => startRun(selectedLevel)}
            onReplayWithConfig={(nextCfg) => startRun(selectedLevel, nextCfg)}
            onNextLevel={(nextId) => startRun(nextId)}
            onBackHome={handleBackHome}
          />
        </Suspense>
      )}
    </div>
  );
}

function dispatchEventSounds(state: SimState): void {
  for (const ev of state.events) {
    switch (ev.type) {
      case 'near_miss':
        soundEngine.playNearMiss(ev.combo ?? state.player.combo, ev.entityKind === 'firewall');
        break;
      case 'fever_start':
        soundEngine.playFeverStart();
        break;
      case 'boost_start':
        soundEngine.playBoostStart();
        break;
      case 'jump':
        soundEngine.playJump();
        break;
      case 'land':
        soundEngine.playLand();
        break;
      case 'glitch_vault':
      case 'obstacle_vault':
        soundEngine.playGlitchVault();
        break;
      case 'pickup_crystal':
        soundEngine.playPickupCrystal();
        break;
      case 'pickup_root':
        soundEngine.playPickupRoot();
        break;
      case 'rate_dash':
        soundEngine.playFeverStart();
        break;
      case 'shield_smash':
      case 'barrier_smash':
        soundEngine.playSmash();
        break;
      case 'crash':
        soundEngine.playCrash();
        break;
      case 'block_penalty':
        soundEngine.playBlockPenalty();
        break;
      case 'finish_win':
        soundEngine.playFinishWin();
        break;
      case 'finish_timeout':
        soundEngine.playFinishTimeout();
        break;
      default:
        break;
    }
  }
}
