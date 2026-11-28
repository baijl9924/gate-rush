import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  EyeOff,
  Home,
  Play,
  RotateCcw,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import {
  ControlDeck,
  extractHudSnapshot,
  GameHudTop,
  TutorialOverlay,
  type HudSnapshot,
} from './components/GameHud';
import { StartOverlay } from './components/StartScreen';
import { DEADLOCK_THRESHOLD_SEC, FIXED_DT } from './config/constants';
import { LEVEL_CONFIGS } from './config/levels';
import { ThreeSceneRenderer, type CameraPreset } from './render/threeRenderer';
import { createInitialState, findEligiblePriorityBus, step } from './sim/engine';
import { buildFullReport } from './sim/metrics';
import type { LevelId, RequestedSignal, SimInput, SimState } from './sim/types';

// 按 vercel-react-best-practices 懒加载结算海报与 confetti 模块，减轻首屏包体
const ReportModal = lazy(() => import('./components/ReportModal'));

type AppScreen = 'start' | 'playing';
type ModalLayer = 'none' | 'pause' | 'report';

const CAMERA_ORDER: readonly CameraPreset[] = ['street', 'diorama', 'isometric', 'tactical'];

function getInitialReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export default function App() {
  const [screen, setScreen] = useState<AppScreen>('start');
  const [modalLayer, setModalLayer] = useState<ModalLayer>('none');
  const [selectedLevel, setSelectedLevel] = useState<LevelId>('regular');
  const [muted, setMuted] = useState(false);
  const [reduceMotion, setReduceMotion] = useState<boolean>(getInitialReducedMotion);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('street');
  const [bestTitles, setBestTitles] = useState<Partial<Record<LevelId, string>>>({});
  const [tutorialSeenOnce, setTutorialSeenOnce] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  const stateRef = useRef<SimState>(
    createInitialState({ levelId: 'regular', enableTutorial: false })
  );
  const [hud, setHud] = useState<HudSnapshot>(() =>
    extractHudSnapshot(stateRef.current, false)
  );
  const [finishedSnapshot, setFinishedSnapshot] = useState<SimState | null>(null);

  const inputQueueRef = useRef<SimInput[]>([]);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ThreeSceneRenderer | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const visualTimeRef = useRef(0);
  const screenRef = useRef<AppScreen>(screen);
  const modalLayerRef = useRef<ModalLayer>(modalLayer);

  useEffect(() => {
    screenRef.current = screen;
    rendererRef.current?.setAmbientPreviewMode(screen === 'start');
  }, [screen]);

  useEffect(() => {
    modalLayerRef.current = modalLayer;
    const active = screen === 'playing' && modalLayer === 'none' && !hud.finished;
    soundEngine.syncAmbience(hud.levelId, active, hud.ewWarn);
  }, [modalLayer, screen, hud.finished, hud.levelId, hud.ewWarn]);

  useEffect(() => {
    rendererRef.current?.setReduceMotion(reduceMotion);
  }, [reduceMotion]);

  const enqueueInput = useCallback((input: SimInput) => {
    soundEngine.unlock();
    inputQueueRef.current.push(input);
  }, []);

  // 首页切换关卡时，背后活着的 3D 校园沙盘立刻实时换景（晴天/雨天/放假拉杆箱）
  const handleSelectPreviewLevel = useCallback((levelId: LevelId) => {
    setSelectedLevel(levelId);
    const previewState = createInitialState({
      levelId,
      enableTutorial: false,
    });
    stateRef.current = previewState;
    inputQueueRef.current = [];
    setHud(extractHudSnapshot(previewState, false));
  }, []);

  const handleChangeCamera = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    rendererRef.current?.setCameraPreset(preset);
  }, []);

  const handleCycleCamera = useCallback(() => {
    setCameraPreset((prev) => {
      const idx = CAMERA_ORDER.indexOf(prev);
      const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
      rendererRef.current?.setCameraPreset(next);
      return next;
    });
  }, []);

  const startGame = useCallback(
    (levelId: LevelId, customSeed?: number) => {
      soundEngine.unlock();
      const enableTutorial = levelId === 'regular' && !tutorialSeenOnce;
      const fresh = createInitialState({
        levelId,
        seed: customSeed,
        enableTutorial,
      });
      stateRef.current = fresh;
      inputQueueRef.current = [];
      visualTimeRef.current = 0;
      rendererRef.current?.feel.reset();
      rendererRef.current?.setAmbientPreviewMode(false);
      rendererRef.current?.setCameraPreset('street');
      setCameraPreset('street');
      setSelectedLevel(levelId);
      setModalLayer('none');
      setFinishedSnapshot(null);
      setHud(extractHudSnapshot(fresh, findEligiblePriorityBus(fresh) !== undefined));
      setScreen('playing');
      soundEngine.playSignalClick();
      soundEngine.syncAmbience(levelId, true, false);
    },
    [tutorialSeenOnce]
  );

  const handleGoHome = useCallback(() => {
    const previewState = createInitialState({
      levelId: selectedLevel,
      enableTutorial: false,
    });
    stateRef.current = previewState;
    inputQueueRef.current = [];
    setModalLayer('none');
    setFinishedSnapshot(null);
    setHud(extractHudSnapshot(previewState, false));
    setScreen('start');
  }, [selectedLevel]);

  const handleFinishNow = useCallback(() => {
    const finishedState: SimState = {
      ...stateRef.current,
      finished: true,
      elapsedSec: 180,
    };
    stateRef.current = finishedState;
    setFinishedSnapshot(finishedState);
    setModalLayer('report');
    setHud(extractHudSnapshot(finishedState, false));
    soundEngine.playSchoolBell();
  }, []);

  // 记录最佳称号
  useEffect(() => {
    if (!finishedSnapshot) return;
    setTutorialSeenOnce(true);
    const { titleRule } = buildFullReport(finishedSnapshot);
    setBestTitles((prev) => ({ ...prev, [finishedSnapshot.levelId]: titleRule.title }));
  }, [finishedSnapshot]);

  // 全生命周期单实例挂载 Three.js 3D 渲染器 + 固定 30Hz 模拟循环（开屏即活景，无切页闪烁）
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    let threeRenderer: ThreeSceneRenderer;
    try {
      threeRenderer = new ThreeSceneRenderer(container);
      threeRenderer.setReduceMotion(reduceMotion);
      threeRenderer.setAmbientPreviewMode(screenRef.current === 'start');
      rendererRef.current = threeRenderer;
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL 3D 初始化失败');
      return;
    }

    const dom = threeRenderer.getDomElement();
    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPosRef.current = { x: ev.clientX, y: ev.clientY };
    };
    const onPointerUp = (ev: PointerEvent) => {
      const start = pointerDownPosRef.current;
      pointerDownPosRef.current = null;
      if (
        !start ||
        screenRef.current !== 'playing' ||
        modalLayerRef.current !== 'none' ||
        stateRef.current.finished
      ) {
        return;
      }
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > 8) return;

      const hit = threeRenderer.pickAtClientPos(ev.clientX, ev.clientY, stateRef.current);
      if (!hit) return;
      if (hit.type === 'cat') {
        enqueueInput({ type: 'SHOO_CAT' });
      } else if (hit.type === 'bus') {
        enqueueInput({ type: 'TRIGGER_BUS_PRIORITY', entityId: hit.entityId });
      } else if (hit.type === 'traffic_pole') {
        enqueueInput({ type: 'TOGGLE_SIGNAL' });
      }
    };
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);

    const resizeObserver = new ResizeObserver(() => {
      threeRenderer.resize();
    });
    resizeObserver.observe(container);

    let rafId = 0;
    let lastTs = performance.now();
    let accumulator = 0;
    let lastHudSyncTs = 0;

    const frame = (now: number) => {
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const realDt = Math.min(0.1, Math.max(0, rawDt));

      const isStartAmbient = screenRef.current === 'start';
      const isPlayingActive =
        screenRef.current === 'playing' &&
        modalLayerRef.current === 'none' &&
        !stateRef.current.finished;

      if (isStartAmbient) {
        // 首页实时 3D 预览：自动交替切换红绿灯，让车流与学生持续生动穿梭
        visualTimeRef.current += realDt;
        accumulator += realDt;
        while (accumulator >= FIXED_DT) {
          const cur = stateRef.current;
          const autoInputs: SimInput[] = [];
          if (cur.tick > 0 && cur.tick % 210 === 0) {
            autoInputs.push({ type: 'TOGGLE_SIGNAL' });
          }
          if (cur.cat && cur.cat.phase === 'sitting') {
            autoInputs.push({ type: 'SHOO_CAT' });
          }
          const next = step(cur, autoInputs, FIXED_DT);
          // 预览循环满 170 秒无缝重置
          stateRef.current =
            next.elapsedSec >= 170
              ? createInitialState({ levelId: next.levelId, enableTutorial: false })
              : next;
          accumulator -= FIXED_DT;
        }
      } else if (isPlayingActive) {
        const simTimeScale = threeRenderer.feel.getTimeScale();
        const scaledDt = realDt * simTimeScale;
        visualTimeRef.current += scaledDt;
        accumulator += scaledDt;

        let stepped = false;
        let urgentUiSync = false;

        while (accumulator >= FIXED_DT) {
          const inputs = inputQueueRef.current.splice(0);
          if (inputs.length > 0) urgentUiSync = true;
          const next = step(stateRef.current, inputs, FIXED_DT);
          stateRef.current = next;
          stepped = true;

          if (next.events.length > 0) {
            soundEngine.playEvents(next.events);
            threeRenderer.handleSimEvents(next.events, next);
            urgentUiSync = true;
          }
          accumulator -= FIXED_DT;
          if (next.finished) {
            urgentUiSync = true;
            accumulator = 0;
            setFinishedSnapshot(next);
            setModalLayer('report');
            break;
          }
        }

        if (stepped && (urgentUiSync || now - lastHudSyncTs >= 110)) {
          lastHudSyncTs = now;
          const hasBus = findEligiblePriorityBus(stateRef.current) !== undefined;
          setHud(extractHudSnapshot(stateRef.current, hasBus));
        }
      }

      threeRenderer.syncAndRender(stateRef.current, visualTimeRef.current, realDt);
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      threeRenderer.dispose();
      rendererRef.current = null;
    };
    // 仅在应用挂载/卸载时管理 WebGL 上下文
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enqueueInput]);

  // 键盘快捷键与界面栈 Esc 弹出
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (screenRef.current !== 'playing') return;
      if (modalLayerRef.current === 'report') return;

      if (ev.code === 'KeyP' || ev.code === 'Escape') {
        setModalLayer((layer) => (layer === 'pause' ? 'none' : 'pause'));
        return;
      }
      if (ev.code === 'KeyM') {
        setMuted(soundEngine.toggleMute());
        return;
      }
      if (ev.code === 'KeyV') {
        handleCycleCamera();
        return;
      }
      if (modalLayerRef.current !== 'none') return;

      switch (ev.code) {
        case 'Digit1':
          enqueueInput({ type: 'SET_SIGNAL', target: 'EW_GREEN' });
          break;
        case 'Digit2':
          enqueueInput({ type: 'SET_SIGNAL', target: 'NS_GREEN' });
          break;
        case 'Digit3':
          enqueueInput({ type: 'SET_SIGNAL', target: 'ALL_RED' });
          break;
        case 'Space':
          ev.preventDefault();
          enqueueInput({ type: 'TOGGLE_SIGNAL' });
          break;
        case 'KeyQ':
          enqueueInput({ type: 'ACTIVATE_TIDAL' });
          break;
        case 'KeyE':
          enqueueInput({ type: 'TRIGGER_BUS_PRIORITY' });
          break;
        case 'KeyC':
          enqueueInput({ type: 'SHOO_CAT' });
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enqueueInput, handleCycleCamera]);

  const handleToggleMute = useCallback(() => {
    setMuted(soundEngine.toggleMute());
  }, []);

  const handleTogglePause = useCallback(() => {
    setModalLayer((layer) => (layer === 'pause' ? 'none' : 'pause'));
  }, []);

  const handleSetSignal = useCallback(
    (target: RequestedSignal) => enqueueInput({ type: 'SET_SIGNAL', target }),
    [enqueueInput]
  );

  const handleActivateTidal = useCallback(
    () => enqueueInput({ type: 'ACTIVATE_TIDAL' }),
    [enqueueInput]
  );

  const handleTriggerBusPriority = useCallback(
    () => enqueueInput({ type: 'TRIGGER_BUS_PRIORITY' }),
    [enqueueInput]
  );

  const handleShooCat = useCallback(() => enqueueInput({ type: 'SHOO_CAT' }), [enqueueInput]);

  const handleSkipTutorial = useCallback(() => {
    setTutorialSeenOnce(true);
    enqueueInput({ type: 'SKIP_TUTORIAL' });
  }, [enqueueInput]);

  const level = LEVEL_CONFIGS[hud.levelId];
  const ann = hud.announcement;
  const deadlockRatio = Math.min(1, hud.deadlockTimer / DEADLOCK_THRESHOLD_SEC);
  const isPlaying = screen === 'playing';

  return (
    <div className="h-[100dvh] w-full bg-[#12161E] text-[#F5F2EA] flex flex-col overflow-hidden">
      {/* 游戏态顶部 HUD */}
      {isPlaying ? (
        <GameHudTop
          hud={hud}
          muted={muted}
          cameraPreset={cameraPreset}
          onChangeCamera={handleChangeCamera}
          onToggleMute={handleToggleMute}
          onPause={handleTogglePause}
        />
      ) : null}

      {/* 主体：3D 沙盘全生命周期挂载；开屏全屏展示实时 3D 背景 + 导视牌；开局切入指挥台布局 */}
      <main
        className={
          isPlaying
            ? 'flex-1 min-h-0 w-full max-w-6xl mx-auto flex flex-col lg:flex-row items-stretch justify-center gap-1.5 lg:gap-4 px-2.5 pb-1'
            : 'relative flex-1 min-h-0 w-full flex'
        }
      >
        <div
          className={
            isPlaying
              ? 'relative flex-1 min-h-0 w-full rounded-2xl overflow-hidden shadow-2xl border border-[#2D3648] bg-[#161B24]'
              : 'relative flex-1 min-h-0 w-full overflow-hidden bg-[#161B24]'
          }
        >
          <div
            ref={viewportRef}
            className={`w-full h-full ${isPlaying ? 'cursor-grab active:cursor-grabbing' : ''}`}
          />

          {webglError ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#12161E]/95 p-6 text-center z-40">
              <div className="max-w-sm space-y-2">
                <p className="text-[#F5B700] font-bold">当前浏览器不支持 WebGL 3D 渲染</p>
                <p className="text-xs text-[#9BA5B7]">{webglError}</p>
              </div>
            </div>
          ) : null}

          {/* 首页实时 3D 沙盘之上的导视牌开场层 */}
          {!isPlaying ? (
            <StartOverlay
              selectedLevel={selectedLevel}
              onSelectLevel={handleSelectPreviewLevel}
              onStart={(lvl) => startGame(lvl)}
              bestTitles={bestTitles}
            />
          ) : null}

          {/* 局内播报横幅 */}
          {isPlaying && ann ? (
            <div
              className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full text-xs sm:text-sm font-black shadow-xl whitespace-nowrap border backdrop-blur-md ${
                ann.tone === 'danger'
                  ? 'bg-[#E5484D]/95 text-white border-red-200'
                  : ann.tone === 'warn'
                    ? 'bg-[#F5B700]/95 text-[#12161E] border-amber-100'
                    : ann.tone === 'success'
                      ? 'bg-[#16C47F]/95 text-[#0B1F16] border-emerald-100'
                      : 'bg-[#161B24]/92 text-[#F5F2EA] border-[#38445A]'
              }`}
            >
              {ann.text}
            </div>
          ) : null}

          {/* 死锁 5 秒危机预警条 */}
          {isPlaying && hud.deadlockTimer > 0.6 ? (
            <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-20 bg-[#12161E]/92 border border-[#E5484D] rounded-xl px-4 py-2 shadow-xl min-w-[230px]">
              <div className="flex items-center justify-between text-xs font-black text-[#FFD6D9] mb-1.5">
                <span className="inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#E5484D]" />
                  路口堵死预警
                </span>
                <span className="font-mono tabular-nums">
                  {Math.max(0, DEADLOCK_THRESHOLD_SEC - hud.deadlockTimer).toFixed(1)}s
                </span>
              </div>
              <div className="w-full h-2 bg-[#232B3A] rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#F5B700] to-[#E5484D] transition-all duration-75"
                  style={{ width: `${Math.round(deadlockRatio * 100)}%` }}
                />
              </div>
            </div>
          ) : null}

          {/* 3D 交互微提示（避开引导气泡和顶部播报） */}
          {isPlaying && (!hud.tutorialEnabled || hud.tutorialStep === 'done') ? (
            <div className="pointer-events-none hidden sm:flex items-center gap-2 absolute bottom-3 right-3 z-10 px-2.5 py-1 rounded-lg bg-[#12161E]/75 backdrop-blur text-[11px] text-[#C4CCD9] border border-white/10">
              <span>拖拽旋转视角 滚轮缩放 点 3D 校巴/橘猫/灯柱互动</span>
            </div>
          ) : null}

          {isPlaying ? (
            <TutorialOverlay
              enabled={hud.tutorialEnabled}
              step={hud.tutorialStep}
              onSkip={handleSkipTutorial}
            />
          ) : null}
        </div>

        {/* 游戏态右侧 / 底部硬件控制台 */}
        {isPlaying ? (
          <aside className="w-full lg:w-[348px] shrink-0 flex flex-col justify-center">
            <div className="hidden lg:block mb-3 mx-2.5 bg-[#161B24] rounded-2xl p-4 border border-[#2D3648] shadow-lg space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black px-2.5 py-0.5 rounded bg-[#232B3A] text-[#F5B700] border border-[#38445A]">
                  {level.badge} {level.difficultyLabel}
                </span>
                <span className="text-[11px] font-mono text-[#7F8B9F]">种子 #{hud.seed}</span>
              </div>
              <div className="font-black text-lg text-[#F5F2EA]">{level.name}</div>
              <p className="text-xs text-[#9BA5B7] leading-relaxed">{level.description}</p>
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="bg-[#12161E] rounded-xl p-2.5 border border-[#242C3B]">
                  <div className="text-[#8B95A8] font-semibold">校巴准点</div>
                  <div className="font-mono tabular-nums font-black text-[#F5B700] text-base mt-0.5">
                    {hud.busesOnTime} / {hud.busesPassed}
                  </div>
                </div>
                <div className="bg-[#12161E] rounded-xl p-2.5 border border-[#242C3B]">
                  <div className="text-[#8B95A8] font-semibold">最高单道排队</div>
                  <div className="font-mono tabular-nums font-black text-[#F5F2EA] text-base mt-0.5">
                    {hud.maxQueueLength}
                  </div>
                </div>
              </div>
            </div>

            <ControlDeck
              hud={hud}
              cameraPreset={cameraPreset}
              onCycleCamera={handleCycleCamera}
              onSetSignal={handleSetSignal}
              onActivateTidal={handleActivateTidal}
              onTriggerBusPriority={handleTriggerBusPriority}
              onShooCat={handleShooCat}
            />
          </aside>
        ) : null}
      </main>

      {/* 暂停界面栈弹窗（含无障碍减弱震动与闪烁开关） */}
      {isPlaying && modalLayer === 'pause' ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-modal-title"
          className="fixed inset-0 z-40 bg-[#0B0E14]/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm bg-[#161B24] rounded-2xl p-6 shadow-2xl border border-[#2D3648] space-y-3 text-center">
            <h3 id="pause-modal-title" className="text-xl font-black text-[#F5F2EA]">
              执勤暂停
            </h3>
            <p className="text-xs text-[#9BA5B7]">
              当前场景：{level.badge} {level.name}
            </p>
            <div className="space-y-2 pt-2">
              <button
                type="button"
                autoFocus
                onClick={() => setModalLayer('none')}
                className="btn-hardware w-full min-h-[48px] rounded-xl bg-[#16C47F] hover:bg-[#1AD98E] text-[#0B1F16] font-black shadow-[0_3px_0_#0D7D50] flex items-center justify-center gap-2"
              >
                <Play className="w-4 h-4 fill-[#0B1F16]" />
                <span>继续指挥</span>
              </button>
              <button
                type="button"
                onClick={() => startGame(hud.levelId)}
                className="btn-hardware w-full min-h-[48px] rounded-xl bg-[#232B3A] hover:bg-[#2C3648] text-[#F5B700] border border-[#38445A] font-extrabold flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" />
                <span>重开本关</span>
              </button>
              <button
                type="button"
                aria-pressed={reduceMotion}
                onClick={() => setReduceMotion((v) => !v)}
                className="btn-hardware w-full min-h-[46px] rounded-xl bg-[#1A202C] hover:bg-[#232B3A] text-[#C4CCD9] border border-[#2D3648] text-sm font-bold flex items-center justify-center gap-2"
              >
                <EyeOff className="w-4 h-4 text-[#9BA5B7]" />
                <span>减弱震动与闪烁：{reduceMotion ? '已开启' : '关闭'}</span>
              </button>
              <button
                type="button"
                onClick={handleFinishNow}
                className="btn-hardware w-full min-h-[48px] rounded-xl bg-[#1A202C] hover:bg-[#232B3A] text-[#F5F2EA] font-bold border border-[#2D3648] flex items-center justify-center gap-2"
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>提前交卷查看体检单</span>
              </button>
              <button
                type="button"
                onClick={handleGoHome}
                className="btn-hardware w-full min-h-[46px] rounded-xl bg-[#12161E] hover:bg-[#1A202C] text-[#9BA5B7] font-bold border border-[#242C3B] flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" />
                <span>返回首页选关</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* 懒加载结算体检单弹窗 */}
      {isPlaying && modalLayer === 'report' && finishedSnapshot ? (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-[#0B0E14]/80 flex items-center justify-center text-sm font-bold text-[#F5B700]">
              正在生成《南门交通体检单》...
            </div>
          }
        >
          <ReportModal
            state={finishedSnapshot}
            reduceMotion={reduceMotion}
            onReplay={() => startGame(finishedSnapshot.levelId, finishedSnapshot.seed + 1)}
            onSelectLevel={(lvl) => startGame(lvl)}
            onGoHome={handleGoHome}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
