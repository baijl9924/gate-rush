import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { GameHud } from './components/GameHud';
import { StartScreen } from './components/StartScreen';
import { FIXED_DT, KEY_TURN_SPEED } from './config/constants';
import { ScenarioId } from './config/scenarios';
import { ThreeEscapeRenderer } from './render/threeRenderer';
import { createInitialState, EMPTY_INPUT, step } from './sim/engine';
import { buildFullReport } from './sim/metrics';
import { EscapeInput, FullEscapeReport, SimState } from './sim/types';

const ReportModal = React.lazy(() =>
  import('./components/ReportModal').then((m) => ({ default: m.ReportModal }))
);

type ScreenMode = 'home' | 'playing' | 'report';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ThreeEscapeRenderer | null>(null);

  const [screen, setScreen] = useState<ScreenMode>('home');
  const [selectedScenario, setSelectedScenario] = useState<ScenarioId>('corridor_escape');
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
  const [hudState, setHudState] = useState<SimState>(() => createInitialState('corridor_escape'));
  const [report, setReport] = useState<FullEscapeReport | null>(null);

  const simRef = useRef<SimState>(hudState);
  const screenRef = useRef<ScreenMode>(screen);
  const pausedRef = useRef<boolean>(paused);
  const selectedRef = useRef<ScenarioId>(selectedScenario);

  screenRef.current = screen;
  pausedRef.current = paused;
  selectedRef.current = selectedScenario;

  // 持续按键 + 边沿脉冲动作 + 鼠标拖拽视角缓冲
  const keysRef = useRef({
    w: false,
    s: false,
    a: false,
    d: false,
    q: false,
    e: false,
    spray: false,
  });
  const touchMoveRef = useRef({ forward: 0, strafe: 0 });
  const touchSprayRef = useRef(false);
  const pulseRef = useRef({
    crouch: false,
    interact: false,
    testDoor: false,
    yawDelta: 0,
    pitchDelta: 0,
  });
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0 });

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
            crouchTogglePressed: pulseRef.current.crouch,
            interactPressed: pulseRef.current.interact,
            testDoorPressed: pulseRef.current.testDoor,
            sprayHeld: k.spray || touchSprayRef.current,
          };

          // 消费本步边沿动作与拖拽增量
          pulseRef.current.crouch = false;
          pulseRef.current.interact = false;
          pulseRef.current.testDoor = false;
          pulseRef.current.yawDelta = 0;
          pulseRef.current.pitchDelta = 0;

          const next = step(simRef.current, input, FIXED_DT);
          simRef.current = next;

          if (next.events.length > 0) {
            r.triggerEvents(next);
            dispatchEscapeSounds(next);
          }

          if (next.finished) {
            const finalReport = buildFullReport(next);
            setReport(finalReport);
            setHudState(next);
            setScreen('report');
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
  }, []);

  useEffect(() => {
    rendererRef.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion]);

  const startScenario = useCallback((id: ScenarioId) => {
    soundEngine.unlock();
    const fresh = createInitialState(id);
    simRef.current = fresh;
    rendererRef.current?.feel.reset();
    setSelectedScenario(id);
    setHudState(fresh);
    setReport(null);
    setPaused(false);
    setScreen('playing');
    void EMPTY_INPUT;
  }, []);

  const handleSelectScenario = useCallback((id: ScenarioId) => {
    setSelectedScenario(id);
    simRef.current = createInitialState(id);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (code === 'KeyW' || code === 'ArrowUp') keysRef.current.w = true;
      if (code === 'KeyS' || code === 'ArrowDown') keysRef.current.s = true;
      if (code === 'KeyA' || code === 'ArrowLeft') keysRef.current.a = true;
      if (code === 'KeyD' || code === 'ArrowRight') keysRef.current.d = true;
      if (code === 'KeyQ') keysRef.current.q = true;
      if (code === 'KeyE') keysRef.current.e = true;
      if (code === 'Space') {
        if (screenRef.current === 'playing') e.preventDefault();
        keysRef.current.spray = true;
      }

      if (e.repeat) return;
      if (screenRef.current === 'playing') {
        if (code === 'KeyC' || code === 'ShiftLeft' || code === 'ShiftRight') {
          pulseRef.current.crouch = true;
        } else if (code === 'KeyF') {
          pulseRef.current.interact = true;
        } else if (code === 'KeyT') {
          pulseRef.current.testDoor = true;
        } else if (code === 'KeyP' || code === 'Escape') {
          setPaused((p) => !p);
        }
      } else if (screenRef.current === 'home' && code === 'Enter') {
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
      if (code === 'Space') keysRef.current.spray = false;
    };

    const onBlur = () => {
      keysRef.current = { w: false, s: false, a: false, d: false, q: false, e: false, spray: false };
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
  }, [handleToggleMute, startScenario]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (screen !== 'playing' || paused) return;
    dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
        className="absolute inset-0 w-full h-full touch-none cursor-grab active:cursor-grabbing"
      />

      {screen === 'home' && (
        <StartScreen
          selectedScenario={selectedScenario}
          onSelectScenario={handleSelectScenario}
          onStart={() => startScenario(selectedScenario)}
        />
      )}

      {screen === 'playing' && (
        <GameHud
          state={hudState}
          paused={paused}
          muted={muted}
          reduceMotion={reduceMotion}
          onTogglePause={() => setPaused((p) => !p)}
          onToggleMute={handleToggleMute}
          onToggleReduceMotion={() => setReduceMotion((v) => !v)}
          onRestart={() => startScenario(selectedScenario)}
          onBackHome={handleBackHome}
          onActionCrouch={() => {
            pulseRef.current.crouch = true;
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
            onNextScenario={(nextId) => startScenario(nextId)}
            onBackHome={handleBackHome}
          />
        </Suspense>
      )}
    </div>
  );
}

function dispatchEscapeSounds(state: SimState): void {
  for (const ev of state.events) {
    switch (ev.type) {
      case 'wet_towel':
        soundEngine.playWaterSplash();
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
      case 'window_call_119':
        soundEngine.playCall119();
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
