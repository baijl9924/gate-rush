import React, { MutableRefObject, useEffect, useRef, useState } from 'react';
import { FastForward, Film, Volume2, VolumeX } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';

interface HomeIntroVideoProps {
  /** 与底层 ThreeEscapeRenderer 共享的零渲染 60fps 时间戳，驱动 4 幕 3D 电影运镜与 0 毫米无缝衔接主页 */
  timeRef: MutableRefObject<number>;
  /** 是否默认开启片头合成音效（默认 true 开启） */
  initialUnmuted?: boolean;
  /** 全局静音状态 */
  globalMuted?: boolean;
  /** 减弱动效开关 */
  reduceMotion?: boolean;
  /** 同步片头音效开关状态给底层氛围音 */
  onAudioChange?: (enabled: boolean) => void;
  /** 切换大幕时触发极轻光学景深呼吸 */
  onActCut?: (actIdx: number) => void;
  /** 片头开始滑出黑边、准备揭示主页时立即触发（零黑屏间隙！） */
  onBeginReveal: () => void;
  /** 片头黑边彻底滑出完毕后卸载遮罩 */
  onFinish: () => void;
}

export const HOME_INTRO_TOTAL_SEC = 12.4;

const CHAPTERS = [
  { id: 0, startSec: 0.0, endSec: 3.2, code: 'SCENE 01 · 校外广场与云梯救援', label: '01 午夜火情' },
  { id: 1, startSec: 3.2, endSec: 6.4, code: 'SCENE 02 · 402 寝室内景', label: '02 室内自救' },
  { id: 2, startSec: 6.4, endSec: 9.4, code: 'SCENE 03 · 防烟混凝土楼梯间', label: '03 逃生铁律' },
  { id: 3, startSec: 9.4, endSec: HOME_INTRO_TOTAL_SEC, code: 'SCENE 04 · 4F 52 米长走廊实景', label: '04 实景接入' },
] as const;

const PROTOCOL_LINES = [
  { idx: '01', keyTag: 'G', keyTone: 'text-red-300 border-red-400/50', text: '第一时间拨打 119 · 报清楼栋、楼层与房号' },
  { idx: '02', keyTag: 'T', keyTone: 'text-amber-300 border-amber-400/50', text: '开门必先手背试门温 · 门烫绝不硬开防轰燃' },
  { idx: '03', keyTag: 'C', keyTone: 'text-emerald-300 border-emerald-400/50', text: '湿毛巾捂口鼻 · 弯腰贴地走 0.8m 净气层' },
  { idx: '04', keyTag: '⚡', keyTone: 'text-sky-300 border-sky-400/50', text: '带电火先拉总闸严禁泼水 · 绝不乘坐电梯' },
  { idx: '05', keyTag: '✓', keyTone: 'text-teal-300 border-teal-400/50', text: '小火快跑防烟楼梯 · 浓烟封门退守阳台待援' },
] as const;

const TELEMETRY_STRIP =
  'LOC://4号楼4F·52M  ·  CO_SENSOR::RISING  ·  CEILING_SMOKE::3.65M→0.80M  ·  EXIT_EAST::26.0M  ·  STAY_LOW::0.8M_CLEAN_AIR  ·  CALL_119::GOLDEN_180S  ·  ';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function actLayerClass(active: boolean, reduceMotion: boolean): string {
  if (reduceMotion) {
    return active
      ? 'opacity-100 pointer-events-auto transition-opacity duration-150 delay-150'
      : 'opacity-0 pointer-events-none transition-opacity duration-150';
  }
  // 严格遵守 improve-animations §7：退场快（200ms 干净清场）、进场错峰（delay 210ms + 560ms ease-out），杜绝任何双幕重影叠字！
  if (active) {
    return 'opacity-100 translate-y-0 scale-100 blur-0 pointer-events-auto transition-[opacity,transform,filter] duration-[560ms] delay-[210ms] [transition-timing-function:cubic-bezier(0.23,1,0.32,1)]';
  }
  return 'opacity-0 -translate-y-2 scale-[1.015] blur-[3px] pointer-events-none transition-[opacity,transform,filter] duration-[200ms] delay-0 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)]';
}

export const HomeIntroVideo: React.FC<HomeIntroVideoProps> = ({
  timeRef,
  initialUnmuted = true,
  globalMuted = false,
  reduceMotion = false,
  onAudioChange,
  onActCut,
  onBeginReveal,
  onFinish,
}) => {
  // 零 React 逐帧重渲染：温度、烟气进度、占比全部通过 DOM ref 直接写入（严格遵守 animation-performance）
  const tempValRef = useRef<HTMLSpanElement | null>(null);
  const tempBadgeRef = useRef<HTMLSpanElement | null>(null);
  const smokeBarRef = useRef<HTMLSpanElement | null>(null);
  const smokePctRef = useRef<HTMLSpanElement | null>(null);
  const statPctRef = useRef<HTMLSpanElement | null>(null);

  const exitingRef = useRef(false);
  const lastActRef = useRef(0);
  const exitTimerRef = useRef<number | null>(null);
  const onActCutRef = useRef(onActCut);
  const onBeginRevealRef = useRef(onBeginReveal);
  const onFinishRef = useRef(onFinish);
  onActCutRef.current = onActCut;
  onBeginRevealRef.current = onBeginReveal;
  onFinishRef.current = onFinish;

  const [actIdx, setActIdx] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [audioOn, setAudioOn] = useState(initialUnmuted && !globalMuted);
  const [audioRunning, setAudioRunning] = useState(() => soundEngine.isAudioRunning());
  const audioOnRef = useRef(audioOn);
  audioOnRef.current = audioOn;
  const introCuePlayedRef = useRef(false);
  const sirenTimerRef = useRef<number | null>(null);

  const fireOpeningCues = () => {
    if (introCuePlayedRef.current || !audioOnRef.current) return;
    introCuePlayedRef.current = true;
    soundEngine.syncMusic('home_intro');
    soundEngine.playCinemaBoom(0.68);
    if (lastActRef.current === 0) {
      if (sirenTimerRef.current) window.clearTimeout(sirenTimerRef.current);
      sirenTimerRef.current = window.setTimeout(() => {
        if (audioOnRef.current && !exitingRef.current && lastActRef.current === 0) {
          soundEngine.playRescueSiren(0.32);
        }
      }, 550);
    }
  };

  const triggerExit = () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    if (audioOnRef.current && !globalMuted) {
      soundEngine.unlock();
    }
    // 立即通知 App 开始展示 StartScreen 的入场动效，与 2.39:1 上下黑边滑出完全重叠，0 黑屏断层！
    onBeginRevealRef.current();
    exitTimerRef.current = window.setTimeout(() => {
      onFinishRef.current();
    }, reduceMotion ? 180 : 540);
  };

  useEffect(() => {
    timeRef.current = 0;
    lastActRef.current = 0;
    introCuePlayedRef.current = false;
    const enabled = initialUnmuted && !globalMuted;
    setAudioOn(enabled);
    onAudioChange?.(enabled);

    const unsub = soundEngine.onAudioStateChange((running) => {
      setAudioRunning(running);
      if (running && audioOnRef.current && !exitingRef.current) {
        fireOpeningCues();
      }
    });

    if (enabled) {
      soundEngine.unlock();
      soundEngine.syncMusic('home_intro');
      if (soundEngine.isAudioRunning()) {
        setAudioRunning(true);
        fireOpeningCues();
      } else {
        setAudioRunning(false);
      }
    }

    // 兼容浏览器首次无交互自动播放策略：一旦用户有任意点击或按键，立刻无缝唤醒 AudioContext 并拉起影院配乐与开场音效！
    const wakeAudio = () => {
      if (audioOnRef.current && !globalMuted) {
        soundEngine.unlock();
        soundEngine.syncMusic('home_intro');
        fireOpeningCues();
      }
    };
    window.addEventListener('pointerdown', wakeAudio, { once: true, passive: true });
    window.addEventListener('keydown', wakeAudio, { once: true, passive: true });
    return () => {
      unsub();
      window.removeEventListener('pointerdown', wakeAudio);
      window.removeEventListener('keydown', wakeAudio);
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
      if (sirenTimerRef.current) window.clearTimeout(sirenTimerRef.current);
    };
  }, [initialUnmuted, globalMuted, timeRef]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        triggerExit();
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        e.stopPropagation();
        if (audioOnRef.current && !soundEngine.isAudioRunning() && !globalMuted) {
          soundEngine.unlock();
          soundEngine.syncMusic('home_intro');
          onAudioChange?.(true);
          fireOpeningCues();
          return;
        }
        setAudioOn((prev) => {
          const next = !prev;
          onAudioChange?.(next);
          if (next) {
            soundEngine.unlock();
            soundEngine.syncMusic('home_intro');
            soundEngine.playCinemaBoom(0.55);
          } else {
            soundEngine.syncMusic('off');
          }
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [reduceMotion]);

  // 纯 60/120fps GPU 驱动时间轴：React 仅在换幕时重渲染 4 次，彻底消除主线程卡顿！
  useEffect(() => {
    let rafId = 0;
    let lastNow = performance.now();

    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
      lastNow = now;

      if (!exitingRef.current) {
        timeRef.current = Math.min(HOME_INTRO_TOTAL_SEC, timeRef.current + dt);
      }
      const t = timeRef.current;

      // 1. Act 1 温度与 ASCII 烟气进度条直写 DOM
      const act1P = clamp01(t / 2.2);
      if (tempValRef.current) {
        const temp = Math.round(26 + Math.pow(act1P, 1.65) * 594);
        tempValRef.current.textContent = `26°C ──▶ ${temp}°C`;
        if (tempBadgeRef.current) {
          tempBadgeRef.current.textContent = temp > 340 ? 'CRITICAL 爆燃' : 'RISING 骤升';
        }
      }
      if (smokeBarRef.current && smokePctRef.current) {
        const filled = Math.round(act1P * 16);
        const bar =
          '▓'.repeat(Math.max(0, filled - 4)) +
          '▒'.repeat(Math.min(4, filled)) +
          '░'.repeat(Math.max(0, 16 - filled));
        smokeBarRef.current.textContent = bar;
        smokePctRef.current.textContent = `${Math.round(act1P * 100)}%`;
      }

      // 3. Act 2 遇难占比数字平滑减速滚动（easeOutCubic，落地后静止 ≥1.5s 呼吸）
      if (statPctRef.current) {
        const raw2 = clamp01((t - 3.25) / 1.25);
        const eased2 = 1 - Math.pow(1 - raw2, 3);
        statPctRef.current.textContent = `${Math.round(eased2 * 70)}%+`;
      }

      // 4. 换幕触发（整支片子仅触发 3 次 React 状态更新；按 real-sound 规范克制使用 2 次镜头风声 + 1 次主标题低频重击！）
      const nextAct = t < 3.2 ? 0 : t < 6.4 ? 1 : t < 9.4 ? 2 : 3;
      if (nextAct !== lastActRef.current) {
        lastActRef.current = nextAct;
        setActIdx(nextAct);
        onActCutRef.current?.(nextAct);
        if (audioOnRef.current && soundEngine.isAudioRunning()) {
          if (nextAct === 3) soundEngine.playCinemaBoom(0.72);
          else soundEngine.playCinemaWhoosh(nextAct === 2 ? 0.46 : 0.42);
        }
      }

      if (t >= HOME_INTRO_TOTAL_SEC && !exitingRef.current) {
        triggerExit();
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [reduceMotion, timeRef]);

  const currentChapter = CHAPTERS[actIdx];

  const needsUserUnlock = audioOn && !audioRunning && !globalMuted;

  const toggleAudio = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (needsUserUnlock) {
      // 浏览器首次拦截自动放音时，点按钮应直接解锁开启配乐，绝不误切静音！
      soundEngine.unlock();
      soundEngine.syncMusic('home_intro');
      setAudioOn(true);
      onAudioChange?.(true);
      fireOpeningCues();
      return;
    }
    setAudioOn((prev) => {
      const next = !prev;
      onAudioChange?.(next);
      if (next) {
        soundEngine.unlock();
        soundEngine.syncMusic('home_intro');
        soundEngine.playCinemaBoom(0.55);
      } else {
        soundEngine.syncMusic('off');
      }
      return next;
    });
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col justify-between overflow-hidden select-none ${
        exiting ? 'pointer-events-none' : ''
      }`}
    >
      {/* 非对称电影暗角渐变护底（不盖死右侧 3D 火焰与 52 米长走廊，退出时平滑淡出） */}
      <div
        className={`absolute inset-0 pointer-events-none transition-opacity ${
          reduceMotion ? 'duration-200' : 'duration-[520ms]'
        } [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] ${exiting ? 'opacity-0' : 'opacity-100'}`}
        style={{
          background:
            actIdx === 3
              ? 'radial-gradient(circle at 55% 48%, rgba(6,9,15,0.18) 0%, rgba(5,8,13,0.68) 100%)'
              : 'linear-gradient(90deg, rgba(5,8,14,0.82) 0%, rgba(5,8,14,0.52) 48%, rgba(5,8,14,0.28) 100%)',
        }}
      />

      {/* 极轻量 GPU 合成字符遥测丝带（替代 2,400 次 CPU fillText，0 卡顿！） */}
      <div
        className={`absolute top-[11vh] left-0 right-0 pointer-events-none overflow-hidden font-mono text-[11px] tracking-[0.22em] text-amber-200/20 whitespace-nowrap transition-opacity duration-500 ${
          exiting ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="inline-block ascii-marquee-track">
          <span>{TELEMETRY_STRIP}</span>
          <span>{TELEMETRY_STRIP}</span>
        </div>
      </div>

      {/* 顶部 2.39:1 宽银幕电影黑边遮幅（退场时丝滑向上滑出视口！） */}
      <div
        className={`relative z-20 h-[9vh] min-h-[54px] max-h-[82px] bg-black border-b border-amber-400/25 px-5 sm:px-10 flex items-center justify-between gap-3 transition-transform ${
          reduceMotion ? 'duration-200' : 'duration-[520ms]'
        } [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] ${
          exiting ? '-translate-y-full' : 'translate-y-0'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 font-mono">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/45 text-[10px] sm:text-[11px] font-bold tracking-[0.18em] text-amber-300 shrink-0">
            <Film className="w-3 h-3" />
            <span>FIRE-SCIENCE.STR</span>
          </span>
          <span className="text-[11px] sm:text-xs text-slate-300 tracking-wider truncate">
            {currentChapter.code}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleAudio}
            className={`btn-hardware px-3 py-1.5 rounded-full border text-xs font-bold flex items-center gap-1.5 shadow-lg ${
              audioOn && audioRunning
                ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/55 text-emerald-200'
                : needsUserUnlock
                  ? 'bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/75 text-amber-100 animate-pulse'
                  : 'bg-slate-900 hover:bg-slate-800 border-white/25 text-slate-200'
            }`}
          >
            {audioOn && audioRunning ? (
              <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>{audioOn && audioRunning ? '配乐已开' : needsUserUnlock ? '点击开启配乐' : '开启配乐'}</span>
          </button>

          <button
            type="button"
            onClick={triggerExit}
            className="btn-hardware px-3.5 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 border border-white/25 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg"
          >
            <span>进入主页</span>
            <kbd className="hidden sm:inline px-1.5 py-0.5 rounded bg-amber-400/20 border border-amber-300/60 font-mono text-[10px] text-amber-300">
              Space
            </kbd>
            <FastForward className="w-3.5 h-3.5 text-amber-300" />
          </button>
        </div>
      </div>

      {/* 中间电影叙事主舞台：四幕常驻叠层 + 零重影错峰交叉淡入淡出（退场时迅速清场不与 StartScreen 重叠！） */}
      <div
        className={`relative z-10 flex-1 overflow-hidden transition-opacity ${
          reduceMotion ? 'duration-100' : 'duration-[200ms]'
        } ${exiting ? 'opacity-0' : 'opacity-100'}`}
      >
        {/* ==================== ACT 01：校外午夜广场 · 4号红砖宿舍楼与消防云梯车 ==================== */}
        <div
          className={`absolute inset-0 flex items-end sm:items-center px-6 sm:px-14 pb-8 sm:pb-0 ${actLayerClass(
            actIdx === 0,
            reduceMotion
          )}`}
        >
          <div className="max-w-xl space-y-4">
            <div className="flex items-center gap-2.5 font-mono text-xs tracking-[0.18em] text-red-300">
              <span className={`w-2 h-2 rounded-full bg-red-500 ${reduceMotion ? '' : 'animate-ping'}`} />
              <span>02:15:04 · 4 号宿舍楼外广场 · 119 应急响应</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-black tracking-[0.06em] text-white leading-[1.15] drop-shadow-[0_6px_28px_rgba(0,0,0,0.95)]">
              凌晨 02:15，
              <br />
              整栋 4 号楼警铃大作
            </h1>

            <div className="h-px w-full max-w-md bg-gradient-to-r from-amber-400/75 via-red-400/40 to-transparent" />

            {/* 极简无框终端字符串遥测（透出右侧室外 4 号红砖宿舍楼与红蓝警灯消防云梯车） */}
            <div className="font-mono text-xs sm:text-[13px] space-y-1.5 text-slate-200 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-amber-300 font-bold">[ORIGIN]</span>
                <span>4F 走廊电瓶违规飞线充电 · 30 秒极速热失控</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-red-400 font-bold">[TEMP  ]</span>
                <span ref={tempValRef} className="text-red-200 font-bold tabular-nums">
                  26°C ──▶ 26°C
                </span>
                <span
                  ref={tempBadgeRef}
                  className="px-1.5 py-0.5 rounded bg-red-950/90 border border-red-400/50 text-[10px] text-red-200"
                >
                  RISING 骤升
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-slate-300">
                <span className="text-slate-400">RESCUE:</span>
                <span className="text-sky-300 font-bold">[消A·0119云梯车]</span>
                <span className="text-slate-500">──</span>
                <span className="text-amber-300">402南阳台接应</span>
                <span className="text-slate-500">·</span>
                <span className="text-emerald-400 font-bold">黄金窗口 180s</span>
              </div>
              <div className="flex items-center gap-2.5 text-[11px]">
                <span className="text-slate-400">SMOKE_SPREAD</span>
                <span ref={smokeBarRef} className="text-amber-400 tracking-[0.16em] font-bold">
                  ░░░░░░░░░░░░░░░░
                </span>
                <span ref={smokePctRef} className="text-amber-200 tabular-nums font-bold">
                  0%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ==================== ACT 02：402 寝室内部实景 · 毒烟热分层与黄金准备 ==================== */}
        <div
          className={`absolute inset-0 flex items-center px-6 sm:px-14 ${actLayerClass(
            actIdx === 1,
            reduceMotion
          )}`}
        >
          <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-6 space-y-3">
              <div className="font-mono text-xs font-bold tracking-[0.18em] text-amber-300">
                ROOM 402 // 推门前 30 秒决定生死
              </div>
              <div className="flex items-baseline gap-4">
                <span
                  ref={statPctRef}
                  className="text-6xl sm:text-8xl font-black font-mono tracking-tight text-amber-400 tabular-nums drop-shadow-[0_6px_30px_rgba(251,191,36,0.38)]"
                >
                  70%+
                </span>
                <span className="font-mono text-sm sm:text-base font-bold text-red-300">
                  死于高温毒烟窒息
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white leading-snug drop-shadow-[0_4px_20px_rgba(0,0,0,0.95)]">
                叫醒室友、浸湿毛巾、先试门温
              </h2>
              <p className="text-sm text-slate-200/95 leading-relaxed max-w-md drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                你正从 402 寝室惊醒——高温毒烟密度轻、优先贴顶积聚。出门前湿巾捂口鼻、手背试门温，才能守住最后生机。
              </p>
            </div>

            {/* 极简无框等宽标尺（仅 1px 纵轴细线，零仪表盘盒体遮挡 3D 走廊！） */}
            <div className="lg:col-span-6 border-l-2 border-white/25 pl-5 sm:pl-6 font-mono text-xs sm:text-sm space-y-4 drop-shadow-[0_2px_12px_rgba(0,0,0,0.98)]">
              <div className="space-y-0.5">
                <div className="text-red-300 font-bold tracking-wider">3.6m ── ▓▓▓▓▓▓▓▓  顶棚热烟层</div>
                <div className="text-slate-300 text-xs pl-12">600°C 浓烟与 CO 沿吊顶极速蔓延</div>
              </div>
              <div className="space-y-0.5">
                <div className="text-orange-300 font-bold tracking-wider">1.6m ── ▒▒▒▒▒▒▒▒  直立呼吸死线</div>
                <div className="text-slate-300 text-xs pl-12">站立吸入数口即耳鸣黑视、双腿失力</div>
              </div>
              <div className="text-[11px] font-bold text-amber-300 tracking-[0.2em] py-0.5">
                ┄┄┄┄┄ 1.2m 危险临界高度 ┄┄┄┄┄
              </div>
              <div className="space-y-0.5">
                <div className="text-emerald-300 font-black tracking-wider">0.8m ── · · · · · ·  贴地清净生路</div>
                <div className="text-emerald-100 text-xs pl-12 font-semibold">
                  弯腰低姿 + 湿巾捂口鼻，直奔荧光绿防烟楼梯
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ==================== ACT 03：3D 混凝土防烟楼梯间 · 黄金 180 秒五条铁律 ==================== */}
        <div
          className={`absolute inset-0 flex items-center px-6 sm:px-14 ${actLayerClass(
            actIdx === 2,
            reduceMotion
          )}`}
        >
          <div className="w-full max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
              <span className="text-xs font-bold tracking-[0.18em] text-emerald-300">
                STAIRWELL 4F→1F // 绝不乘电梯 · 五条逃生铁律
              </span>
              <span className="text-xs font-bold tracking-[0.2em] text-amber-300">EXIT 1F PUSH-DOOR</span>
            </div>

            <div className="divide-y divide-white/15 border-y border-white/20">
              {PROTOCOL_LINES.map((line, i) => (
                <div
                  key={line.idx}
                  style={{
                    transitionDelay: actIdx === 2 && !reduceMotion ? `${i * 85}ms` : '0ms',
                  }}
                  className={`py-2.5 sm:py-3 flex items-center gap-3.5 transition-[opacity,transform] duration-500 [transition-timing-function:cubic-bezier(0.23,1,0.32,1)] ${
                    actIdx === 2 ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-4'
                  }`}
                >
                  <span className="font-mono text-xs text-slate-400 w-6 shrink-0">{line.idx}</span>
                  <span
                    className={`font-mono text-xs font-black w-7 h-7 rounded border bg-black/70 flex items-center justify-center shrink-0 ${line.keyTone}`}
                  >
                    {line.keyTag}
                  </span>
                  <span className="text-sm sm:text-base font-bold text-white tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.98)]">
                    {line.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ==================== ACT 04：拉远落定主页精准机位 · 完整呼吸 ≥1.2s ==================== */}
        <div
          className={`absolute inset-0 flex items-center justify-center px-6 text-center ${actLayerClass(
            actIdx === 3,
            reduceMotion
          )}`}
        >
          <div className="max-w-3xl space-y-4">
            <div className="font-mono text-xs sm:text-sm font-bold tracking-[0.24em] text-amber-300 drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)]">
              SMOKE ESCAPE 3D · 沉浸式火场自救实训
            </div>
            <h1 className="text-4xl sm:text-6xl font-black tracking-[0.14em] text-white drop-shadow-[0_8px_32px_rgba(0,0,0,0.98)]">
              3 分钟宿舍火场逃生
            </h1>
            <div className="h-px w-48 mx-auto bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />
            <p className="inline-flex items-center px-4 py-1.5 rounded-full bg-black/75 border border-emerald-400/35 font-mono text-xs sm:text-sm text-emerald-200 tracking-[0.16em] shadow-lg">
              一次逼真演练 · 关键时刻救自己和全寝一命
            </p>
          </div>
        </div>
      </div>

      {/* 底部 2.39:1 宽银幕电影黑边遮幅（未解锁放音时于黑边中央给出轻量解锁提示，点击任意处瞬间消失！） */}
      <div
        className={`relative z-20 h-[9vh] min-h-[50px] max-h-[82px] bg-black border-t border-amber-400/20 px-4 flex items-center justify-center transition-transform ${
          reduceMotion ? 'duration-200' : 'duration-[520ms]'
        } [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] ${
          exiting ? 'translate-y-full' : 'translate-y-0'
        }`}
      >
        {needsUserUnlock && !exiting && (
          <button
            type="button"
            onClick={toggleAudio}
            className="btn-hardware inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-[11px] sm:text-xs font-semibold text-amber-200 tracking-wide shadow"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span>浏览器默认静音 · 点击屏幕任意处立即开启影院配乐与实景音效</span>
          </button>
        )}
      </div>
    </div>
  );
};
