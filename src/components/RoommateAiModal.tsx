import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Loader2, Mic, MicOff, Send, Sparkles, Users, X } from 'lucide-react';
import {
  askAiRoommate,
  isSpeechRecognitionSupported,
  requestAiTts,
  ROOMMATE_ACTION_LABELS,
  startChineseSpeech,
} from '../ai/fireAiClient';
import { soundEngine } from '../audio/soundEngine';
import { CompanionTask, RoommateCrisisType, SimState } from '../sim/types';

interface RoommateAiModalProps {
  state: SimState;
  crisis: RoommateCrisisType | null;
  onConfirmOrder: (order: {
    action: CompanionTask;
    persuadedCrisis?: RoommateCrisisType | null;
    replyText?: string | null;
  }) => void;
  onClose: () => void;
}

interface Turn {
  role: 'user' | 'assistant';
  text: string;
  meta?: string;
}

/**
 * 右侧贴屏 AI 舍友协作抽屉（纯主动按 V 呼出，不盖全屏黑幕，左侧 70% 继续看 3D 火场与室友！）：
 * - 平时室友靠后台非阻塞 AI 实时嘴碎/喊话，绝不打断逃生节奏；
 * - 想分工协作时随时按 V，一句话或一键派 3D 室友去湿毛巾 / 拉总闸 / 按火警 / 敲 403 / 封门 / 开窗。
 */
export const RoommateAiModal: React.FC<RoommateAiModalProps> = ({
  state,
  crisis,
  onConfirmOrder,
  onClose,
}) => {
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [resolved, setResolved] = useState<{
    action: CompanionTask;
    actionLabel: string;
    reply: string;
  } | null>(null);

  const [turns, setTurns] = useState<Turn[]>(() => {
    const crisisOpening: Record<RoommateCrisisType, string> = {
      elevator: '“烟这么大楼梯绕太远了！！咱直接按电梯十秒就冲到一楼了吧？！你说行不行！”',
      water_electric: '“走廊正好有盆水！！我端过去直接把电瓶泼灭不就完了？！快帮我端！”',
      jump_balcony: '“门外全烧红了出不去了！！把床单绑窗框上咱爬下去算了！！怎么办啊！”',
    };
    return [
      {
        role: 'assistant',
        text: crisis
          ? crisisOpening[crisis]
          : '“卧槽烟越来越大了我脑子一片空白！！到底先干啥啊——直接冲出去还是你快安排我干嘛？！”',
      },
    ];
  });

  const stopSpeechRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const sendingRef = useRef(false);
  const speechOk = useMemo(() => isSpeechRecognitionSupported(), []);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, loading]);

  const dormDoor = state.doors.find((d) => d.role === 'dorm');
  const dormHot = Boolean(dormDoor?.tested && dormDoor.isHot);
  const alarmPulled = state.decisions.some((d) => d.id === 'manual_alarm');

  const quickCommands = useMemo(() => {
    const cmds: Array<{ label: string; action: CompanionTask; text: string }> = [];
    if (!state.player.hasWetTowel) {
      cmds.push({ label: '去洗手台湿毛巾', action: 'wet_towel', text: '你快去东墙洗手台把毛巾浸湿递给我！' });
    }
    if (!dormHot && !state.breakerCut && state.interactables.some((i) => i.kind === 'breaker_box')) {
      cmds.push({ label: '去北墙拉总闸', action: 'cut_breaker', text: '快去北墙配电箱把总闸拉断！' });
    }
    if (!dormHot && !alarmPulled && state.interactables.some((i) => i.kind === 'alarm_box')) {
      cmds.push({ label: '拍响手动火警', action: 'pull_alarm', text: '去把走廊手动火灾报警器按响！' });
    }
    if (!dormHot && !state.neighborWarned && state.interactables.some((i) => i.kind === 'neighbor_403')) {
      cmds.push({ label: '敲 403 门提醒', action: 'warn_403', text: '去敲 403 门提醒隔壁别乱冲！' });
    }
    if (!dormDoor?.sealedWithWetTowel) {
      cmds.push({ label: '回 402 封门缝', action: 'seal_door', text: '回 402 关紧房门用湿毛巾封门缝！' });
    }
    if (!state.balconyWindowOpen) {
      cmds.push({ label: '去阳台开窗', action: 'open_balcony', text: '去南阳台推开窗户透气示意！' });
    }
    cmds.push({ label: '低姿紧跟我走', action: 'follow', text: '别乱跑，弯腰低姿紧跟我走！' });
    return cmds.slice(0, 5);
  }, [
    alarmPulled,
    dormDoor?.sealedWithWetTowel,
    dormHot,
    state.balconyWindowOpen,
    state.breakerCut,
    state.interactables,
    state.neighborWarned,
    state.player.hasWetTowel,
  ]);

  useEffect(() => {
    return () => {
      stopSpeechRef.current?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        if (resolved) {
          onConfirmOrder({ action: resolved.action, persuadedCrisis: null, replyText: resolved.reply });
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose, onConfirmOrder, resolved]);

  const handleSend = async (raw?: string) => {
    const text = (raw ?? inputText).trim();
    if (!text || loading || resolved || sendingRef.current) return;
    sendingRef.current = true;
    stopSpeechRef.current?.();
    setListening(false);
    setInputText('');
    setLoading(true);

    const historyPayload = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((prev) => [...prev, { role: 'user', text }]);

    try {
      const res = await askAiRoommate(text, state, crisis, historyPayload);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          meta: res.source === 'llm' ? `AI ${res.latencyMs}ms` : '本地速判',
        },
      ]);

      // 林远急切喘气男声开口回应（Qwen3-Omni-Flash Ryan 统一声线 + urgent_roommate 紧迫声学链，关窗跑动时语音自然播完！）
      if (!soundEngine.isMuted()) {
        void requestAiTts(res.reply, 'roommate').then((wav) => {
          if (wav) {
            soundEngine.playDynamicWavBase64(wav, 'urgent_roommate', 1.0, true, 1.12);
          } else if (res.persuaded) {
            soundEngine.playWakeRoommate();
          }
        });
      }

      if (crisis && !res.persuaded) {
        inputRef.current?.focus();
        return;
      }

      const doneObj = {
        action: res.action,
        actionLabel: ROOMMATE_ACTION_LABELS[res.action],
        reply: res.reply,
      };
      setResolved(doneObj);
      setTimeout(() => {
        onConfirmOrder({
          action: doneObj.action,
          persuadedCrisis: crisis && res.persuaded ? crisis : null,
          replyText: doneObj.reply,
        });
      }, 750);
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

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-end p-2.5 sm:p-5">
      <div className="fixed inset-y-0 right-0 w-[400px] max-w-full bg-gradient-to-l from-black/70 via-black/30 to-transparent pointer-events-none" />

      <div className="pointer-events-auto relative w-full max-w-[356px] rounded-2xl bg-[#0b1019]/96 border border-purple-400/55 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2.5 bg-gradient-to-r from-purple-700/95 to-indigo-700/95">
          <div className="flex items-center gap-2 text-white font-black text-xs sm:text-sm">
            <Users className="w-4 h-4" />
            <span>对 AI 舍友喊话分工</span>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-mono text-amber-200">
              <Sparkles className="w-2.5 h-2.5" />
              AI
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="btn-hardware w-7 h-7 rounded-lg bg-black/25 hover:bg-black/45 text-white flex items-center justify-center"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="p-3.5 space-y-2.5">
          <div ref={chatScrollRef} className="max-h-32 overflow-y-auto space-y-1.5 scroll-smooth">
            {turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[90%] rounded-xl px-2.5 py-1.5 text-xs leading-snug ${
                    t.role === 'user'
                      ? 'bg-emerald-600/25 border border-emerald-400/40 text-emerald-50'
                      : 'bg-slate-800/90 border border-purple-400/35 text-slate-100'
                  }`}
                >
                  {t.role === 'assistant' && (
                    <div className="flex items-center justify-between gap-2 text-[9px] mb-0.5">
                      <span className="font-bold text-purple-300">402 室友 · 林远</span>
                      {t.meta && <span className="font-mono text-slate-400">{t.meta}</span>}
                    </div>
                  )}
                  <div>{t.text}</div>
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-1.5 text-[11px] text-purple-300 px-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>林远正在响应…</span>
              </div>
            )}
          </div>

          {resolved ? (
            <button
              type="button"
              onClick={() =>
                onConfirmOrder({ action: resolved.action, persuadedCrisis: null, replyText: resolved.reply })
              }
              className="btn-hardware w-full h-9 rounded-xl bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>3D 执行：{resolved.actionLabel}</span>
            </button>
          ) : (
            <>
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
                  placeholder="喊话分工（如：去拉总闸，我灭火）…"
                  maxLength={120}
                  autoFocus
                  className="flex-1 h-9 rounded-xl bg-slate-900 border border-white/20 focus:border-purple-400 outline-none px-2.5 text-xs text-white placeholder:text-slate-500"
                />
                {speechOk && (
                  <button
                    type="button"
                    onClick={toggleMic}
                    title={listening ? '停止语音输入' : '语音喊话'}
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
                  className="btn-hardware shrink-0 h-9 px-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-45 text-white font-bold text-xs flex items-center gap-1"
                >
                  <Send className="w-3 h-3" />
                  派
                </button>
              </form>

              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10">
                {quickCommands.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleSend(q.text)}
                    className="btn-hardware px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-purple-500/25 border border-white/15 text-[11px] font-bold text-slate-200"
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
