import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BatteryMedium,
  CheckCircle2,
  Circle,
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Sparkles,
  Wifi,
} from 'lucide-react';
import {
  askAi119,
  Dispatch119Fields,
  isSpeechRecognitionSupported,
  requestAiTts,
  startChineseSpeech,
} from '../ai/fireAiClient';
import { soundEngine } from '../audio/soundEngine';
import { Call119Quality } from '../sim/types';

interface PhoneCallModalProps {
  /** 用于打乱快捷选项顺序（同一局固定） */
  seed: number;
  /** 随机火情且尚未出门时，不剧透走廊具体起火物 */
  hazardUnknown?: boolean;
  onChoose: (quality: Call119Quality) => void;
  onClose: () => void;
}

interface QuickOption {
  quality: Call119Quality;
  shortLabel: string;
  text: string;
}

interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

const EMPTY_FIELDS: Dispatch119Fields = {
  building: false,
  floor: false,
  room: false,
  hazard: false,
  people: false,
  phone: false,
};

const FIELD_LABELS: ReadonlyArray<{ key: keyof Dispatch119Fields; label: string }> = [
  { key: 'building', label: '楼栋' },
  { key: 'floor', label: '楼层' },
  { key: 'room', label: '房号' },
  { key: 'hazard', label: '火情' },
  { key: 'people', label: '人数' },
  { key: 'phone', label: '电话' },
];

/**
 * 右侧拟真手机 119 实战通话界面（Diegetic UI，不盖全屏黑幕！）：
 * - 左侧 65%+ 画面继续实时呈现翻滚浓烟、跳动火光与压低音量的火警声，保持火场紧迫感；
 * - 支持自由语音/打字口述（qwen-flash 毫秒级追问），底部直出 1/2/3 一键快捷回应，零拖沓。
 */
export const PhoneCallModal: React.FC<PhoneCallModalProps> = ({
  seed,
  hazardUnknown = false,
  onChoose,
  onClose,
}) => {
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [callSec, setCallSec] = useState(1);
  const [fields, setFields] = useState<Dispatch119Fields>(EMPTY_FIELDS);
  const [turns, setTurns] = useState<ChatTurn[]>([
    { role: 'assistant', text: '119指挥中心！别慌，立刻报清几号楼、几层、什么着火、几人被困！' },
  ]);
  const [doneQuality, setDoneQuality] = useState<Call119Quality | null>(null);

  const stopSpeechRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const sendingRef = useRef(false);
  const speechOk = useMemo(() => isSpeechRecognitionSupported(), []);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, loading]);

  const quickOptions = useMemo<QuickOption[]>(() => {
    const preciseText = hazardUnknown
      ? '4 号宿舍楼 4 层 402，楼道浓烟很大疑似起火，我们 2 个人，电话 138xxxx。'
      : '4 号宿舍楼 4 层 402，走廊电瓶车着火浓烟很大，我们 2 个人，电话 138xxxx。';
    const base: QuickOption[] = [
      { quality: 'precise', shortLabel: '报清六要素', text: preciseText },
      { quality: 'vague', shortLabel: '慌乱喊救命', text: '喂！宿舍着火了！烟太大了快来救人啊！' },
      { quality: 'vague', shortLabel: '只报大致位置', text: '4 号宿舍楼这边好像冒烟了，快派车来看看。' },
    ];
    const rot = Math.abs(seed) % base.length;
    return [...base.slice(rot), ...base.slice(0, rot)];
  }, [seed, hazardUnknown]);

  useEffect(() => {
    const id = window.setInterval(() => setCallSec((s) => s + 1), 1000);
    // 拨通 119 后立刻用干练紧迫的职业女接警员 Vivian 声线 + 电话听筒滤镜接警（绝不平淡！）
    let cancelled = false;
    if (!soundEngine.isMuted()) {
      void requestAiTts('119指挥中心！别慌，立刻报清几号楼、几层、什么着火、几人被困！', 'dispatcher_119').then((wav) => {
        if (!cancelled && wav) {
          soundEngine.playDynamicWavBase64(wav, 'telephone', 0.98, true, 1.12);
        }
      });
    }
    return () => {
      cancelled = true;
      window.clearInterval(id);
      stopSpeechRef.current?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (doneQuality) {
          onChoose(doneQuality);
        } else {
          onClose();
        }
        return;
      }
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;
      const idx = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) % 3;
      if (idx >= 0 && quickOptions[idx]) {
        e.preventDefault();
        onChoose(quickOptions[idx].quality);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [doneQuality, onChoose, onClose, quickOptions]);

  const handleSend = async (raw?: string) => {
    const text = (raw ?? inputText).trim();
    if (!text || loading || doneQuality || sendingRef.current) return;
    sendingRef.current = true;
    stopSpeechRef.current?.();
    setListening(false);
    setInputText('');
    setLoading(true);

    const historyPayload = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((prev) => [...prev, { role: 'user', text }]);

    try {
      const res = await askAi119(text, fields, historyPayload);
      setFields(res.fields);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          meta: res.source === 'llm' ? `AI ${res.latencyMs}ms` : '本地速判',
        },
      ]);

      // 异步通过干练紧迫女声 Vivian + 电话听筒滤镜播放 119 接警员回复（绝不平淡！）
      if (!soundEngine.isMuted()) {
        void requestAiTts(res.reply, 'dispatcher_119').then((wav) => {
          if (wav) soundEngine.playDynamicWavBase64(wav, 'telephone', 0.98, true, 1.12);
        });
      }

      if (res.sufficient) {
        setDoneQuality('precise');
        setTimeout(() => onChoose('precise'), 1100);
      } else {
        inputRef.current?.focus();
      }
    } finally {
      sendingRef.current = false;
      setLoading(false);
    }
  };

  const toggleMic = () => {
    if (listening) {
      stopSpeechRef.current?.();
      stopSpeechRef.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    stopSpeechRef.current = startChineseSpeech(
      (transcript, isFinal) => {
        setInputText(transcript);
        if (isFinal) {
          setListening(false);
          stopSpeechRef.current = null;
        }
      },
      () => {
        setListening(false);
        stopSpeechRef.current = null;
      }
    );
  };

  const userHasSpoken = turns.some((t) => t.role === 'user');
  const litCount = Object.values(fields).filter(Boolean).length;
  const mm = String(Math.floor(callSec / 60)).padStart(2, '0');
  const ss = String(callSec % 60).padStart(2, '0');

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-end p-2.5 sm:p-5">
      {/* 右侧贴屏轻暗角，左侧 65%+ 保持全透明让 3D 火场浓烟与红灯持续可见 */}
      <div className="fixed inset-y-0 right-0 w-[440px] max-w-full bg-gradient-to-l from-black/75 via-black/35 to-transparent pointer-events-none" />

      <div className="pointer-events-auto relative w-full max-w-[372px] max-h-[calc(100dvh-24px)] flex flex-col rounded-[30px] border-[3px] border-slate-600/85 bg-[#090e18]/96 shadow-[0_24px_70px_rgba(0,0,0,0.88),0_0_36px_rgba(239,68,68,0.22)] overflow-hidden">
        {/* 手机顶部状态栏 + 灵动岛 */}
        <div className="px-5 pt-2.5 pb-1 flex items-center justify-between text-[10px] font-mono text-slate-300 bg-black/40">
          <span>5G</span>
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black border border-red-500/40">
            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
            <span className="text-red-300 font-bold tabular-nums">119 通话中 {mm}:{ss}</span>
          </div>
          <div className="flex items-center gap-1">
            <Wifi className="w-3 h-3" />
            <BatteryMedium className="w-3.5 h-3.5 text-amber-300" />
          </div>
        </div>

        {/* 119 紧急通话条 */}
        <div className="flex items-center justify-between px-4 py-2 bg-gradient-to-r from-red-600/95 to-rose-700/95">
          <div className="flex items-center gap-2 text-white font-black text-xs sm:text-sm">
            <Phone className="w-3.5 h-3.5 animate-pulse" />
            <span>火警 119 · 速报位置</span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono text-amber-200">
              <Sparkles className="w-2.5 h-2.5" />
              AI
            </span>
          </div>
          <button
            type="button"
            onClick={() => (userHasSpoken ? onChoose(doneQuality ?? 'vague') : onClose())}
            title="挂断返回火场"
            className="btn-hardware px-2 py-1 rounded-full bg-black/30 hover:bg-black/50 text-white text-[10px] font-bold flex items-center gap-1"
          >
            <PhoneOff className="w-3 h-3 text-red-200" />
            挂断
          </button>
        </div>

        <div className="p-3.5 space-y-2.5 overflow-y-auto flex-1">
          {/* 实时报警六要素进度灯 */}
          <div className="rounded-xl bg-slate-900/90 border border-white/10 px-2.5 py-1.5">
            <div className="flex items-center justify-between text-[10px] mb-1">
              <span className="text-rose-200 font-bold">浓烟逼近 · 报清六要素加速定位</span>
              <span className="font-mono font-bold text-emerald-400">{litCount}/6</span>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {FIELD_LABELS.map(({ key, label }) => {
                const ok = fields[key];
                return (
                  <div
                    key={key}
                    className={`rounded-md py-1 text-center text-[10px] font-bold border flex items-center justify-center gap-0.5 transition-colors ${
                      ok
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                        : 'bg-white/[0.03] border-white/10 text-slate-500'
                    }`}
                  >
                    {ok ? <CheckCircle2 className="w-2.5 h-2.5 shrink-0" /> : <Circle className="w-2 h-2 shrink-0" />}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 接警对话流 */}
          <div ref={chatScrollRef} className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5 scroll-smooth">
            {turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[90%] rounded-xl px-2.5 py-1.5 text-xs leading-snug ${
                    t.role === 'user'
                      ? 'bg-emerald-600/25 border border-emerald-400/40 text-emerald-50'
                      : 'bg-slate-800/90 border border-red-400/30 text-slate-100'
                  }`}
                >
                  {t.role === 'assistant' && (
                    <div className="flex items-center justify-between gap-2 text-[9px] mb-0.5">
                      <span className="font-bold text-red-300">119 接警员</span>
                      {t.meta && <span className="font-mono text-slate-400">{t.meta}</span>}
                    </div>
                  )}
                  <div>{t.text}</div>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-1.5 text-[11px] text-amber-300 px-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>接警员正在核对位置…</span>
              </div>
            )}
          </div>

          {/* 自由口述输入栏 + 语音按钮 */}
          {!doneQuality ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                ref={inputRef}
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="急促口述/打字：几号楼几层几号房…"
                maxLength={140}
                autoFocus
                className="flex-1 h-9 rounded-xl bg-slate-900 border border-white/20 focus:border-red-400 outline-none px-2.5 text-xs text-white placeholder:text-slate-500"
              />
              {speechOk && (
                <button
                  type="button"
                  onClick={toggleMic}
                  title={listening ? '停止语音输入' : '语音报火警'}
                  className={`btn-hardware shrink-0 w-9 h-9 rounded-xl border flex items-center justify-center ${
                    listening
                      ? 'bg-red-500 border-red-300 text-white animate-pulse'
                      : 'bg-slate-800 border-white/15 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
              )}
              <button
                type="submit"
                disabled={loading || !inputText.trim()}
                className="btn-hardware shrink-0 h-9 px-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-45 text-white font-bold text-xs flex items-center gap-1"
              >
                <Send className="w-3 h-3" />
                说
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => onChoose(doneQuality)}
              className="btn-hardware w-full h-9 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs"
            >
              ✓ 定位完成，挂断继续逃生
            </button>
          )}

          {/* 极速一键回应（始终可见，不耽误冲刺节奏） */}
          {!doneQuality && (
            <div className="pt-1.5 border-t border-white/10 space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="font-bold">或直接一键速报（不打字秒回火场）：</span>
                {userHasSpoken && (
                  <button
                    type="button"
                    onClick={() => onChoose('vague')}
                    className="text-amber-300 hover:text-amber-200 font-bold"
                  >
                    先挂断 →
                  </button>
                )}
              </div>
              {quickOptions.map((opt, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onChoose(opt.quality)}
                  className="btn-hardware w-full text-left rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/10 hover:border-red-300/60 px-2.5 py-1.5 text-[11px] text-slate-100 flex gap-2 leading-snug"
                >
                  <span className="shrink-0 w-4 h-4 rounded bg-red-500/80 text-white font-black text-[10px] flex items-center justify-center mt-0.5">
                    {i + 1}
                  </span>
                  <span>{opt.text}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 底部手机手势条 */}
        <div className="py-1.5 flex justify-center bg-black/30">
          <div className="w-24 h-1 rounded-full bg-white/35" />
        </div>
      </div>
    </div>
  );
};
