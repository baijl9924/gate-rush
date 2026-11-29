import React, { useState } from 'react';
import { CheckCircle2, ClipboardCopy, X, XCircle } from 'lucide-react';
import {
  buildQuizTsvRow,
  POST_QUIZ,
  PRE_QUIZ,
  QUIZ_KNOWLEDGE_LABEL,
  QUIZ_TSV_HEADER,
  QuizRecord,
  QuizResult,
} from '../config/quiz';

export interface QuizRunSummary {
  ending: string;
  score: number;
  survived: boolean;
  retries: number;
  called119: boolean;
}

interface QuizModalProps {
  mode: 'pre' | 'post';
  record: QuizRecord;
  run: QuizRunSummary | null;
  onFinish: (result: QuizResult) => void;
  onClose: () => void;
  /** 前测完成后的主按钮（开始演练） */
  onStartDrill?: () => void;
}

/**
 * 演练前 / 后 5 题情景小测：前测不公布答案，后测逐题讲解，并对比前后得分。
 */
export const QuizModal: React.FC<QuizModalProps> = ({ mode, record, run, onFinish, onClose, onStartDrill }) => {
  const questions = mode === 'pre' ? PRE_QUIZ : POST_QUIZ;
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correct, setCorrect] = useState<boolean[]>([]);
  const [done, setDone] = useState<QuizResult | null>(null);
  const [copied, setCopied] = useState(false);

  const q = questions[idx];

  const choose = (i: number) => {
    if (picked !== null) return;
    const ok = i === q.answer;
    const nextCorrect = [...correct, ok];
    setCorrect(nextCorrect);
    if (mode === 'pre') {
      advance(nextCorrect);
    } else {
      setPicked(i);
    }
  };

  const advance = (list: boolean[]) => {
    setPicked(null);
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
      return;
    }
    const result: QuizResult = {
      score: list.filter(Boolean).length,
      correct: list,
      at: new Date().toISOString(),
    };
    setDone(result);
    onFinish(result);
  };

  const finalRecord: QuizRecord = done ? { ...record, [mode]: done } : record;

  const copyRow = async (withHeader: boolean) => {
    const row = buildQuizTsvRow(finalRecord, run);
    const text = withHeader ? `${QUIZ_TSV_HEADER}\n${row}` : row;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt('复制这一行到实测记录表：', text);
    }
  };

  return (
    <div className="pointer-events-auto fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-lg my-auto rounded-2xl bg-[#0b1019] border border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-white/10">
          <div className="text-sm font-black text-white">
            {mode === 'pre' ? '演练前小测' : '演练后小测'}
            <span className="ml-2 text-xs font-mono text-slate-400">
              {done ? '完成' : `${idx + 1} / ${questions.length}`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="btn-hardware w-8 h-8 rounded-lg bg-white/5 text-slate-300 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!done && (
          <div className="p-5 space-y-3">
            <div className="text-[11px] font-bold text-amber-300">{QUIZ_KNOWLEDGE_LABEL[q.knowledge]}</div>
            <p className="text-base font-bold text-white leading-relaxed">{q.stem}</p>
            <div className="space-y-2">
              {q.options.map((opt, i) => {
                const isPicked = picked === i;
                const reveal = picked !== null;
                const isAnswer = i === q.answer;
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => choose(i)}
                    disabled={reveal}
                    className={`btn-hardware w-full text-left rounded-xl border px-3.5 py-2.5 text-sm flex gap-2.5 items-start ${
                      reveal && isAnswer
                        ? 'border-emerald-400/80 bg-emerald-950/60 text-emerald-100'
                        : reveal && isPicked
                          ? 'border-rose-400/80 bg-rose-950/60 text-rose-100'
                          : 'border-white/15 bg-white/5 hover:bg-white/10 text-slate-100'
                    }`}
                  >
                    <span className="shrink-0 w-6 h-6 rounded-md bg-white/10 text-white font-black text-xs flex items-center justify-center">
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs text-slate-300 leading-relaxed">
                {picked === q.answer ? '✓ 正确。' : '✗ 不对。'}
                {q.explain}
              </div>
            )}
            {picked !== null && (
              <button
                type="button"
                onClick={() => advance(correct)}
                className="btn-hardware w-full h-11 rounded-xl bg-emerald-500 text-slate-950 font-black"
              >
                {idx + 1 < questions.length ? '下一题' : '查看结果'}
              </button>
            )}
            {mode === 'pre' && (
              <p className="text-[11px] text-slate-500">前测不公布答案，玩完一局后再做一次后测，看看自己学会了多少。</p>
            )}
          </div>
        )}

        {done && mode === 'pre' && (
          <div className="p-5 space-y-4 text-center">
            <div className="text-4xl font-black text-white">{done.score} / 5</div>
            <p className="text-sm text-slate-300">答案先保密。玩完一局后做一次后测，对比一下前后变化。</p>
            {onStartDrill && (
              <button
                type="button"
                onClick={onStartDrill}
                className="btn-hardware w-full h-12 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black"
              >
                开始演练
              </button>
            )}
          </div>
        )}

        {done && mode === 'post' && (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-white/5 border border-white/10 p-3">
                <div className="text-[11px] text-slate-400">演练前</div>
                <div className="text-2xl font-black text-slate-200">{finalRecord.pre ? `${finalRecord.pre.score}/5` : '未做'}</div>
              </div>
              <div className="rounded-xl bg-emerald-950/50 border border-emerald-400/40 p-3">
                <div className="text-[11px] text-emerald-300">演练后</div>
                <div className="text-2xl font-black text-emerald-200">{done.score}/5</div>
              </div>
            </div>
            <div className="space-y-1.5">
              {POST_QUIZ.map((pq, i) => {
                const before = finalRecord.pre?.correct[i];
                const after = done.correct[i];
                return (
                  <div key={pq.id} className="flex items-center justify-between text-xs text-slate-300">
                    <span>{QUIZ_KNOWLEDGE_LABEL[pq.knowledge]}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-slate-500">
                        前{before === undefined ? ' -' : before ? ' ✓' : ' ✗'}
                      </span>
                      {after ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-400" />
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="rounded-xl bg-white/5 border border-white/10 p-3 space-y-2">
              <p className="text-[11px] text-slate-400">
                帮忙做实测？把这一行粘贴到记录表里（不含任何个人信息）：
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => copyRow(false)}
                  className="btn-hardware h-9 rounded-lg bg-white/10 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ClipboardCopy className="w-3.5 h-3.5" />
                  {copied ? '已复制' : '复制本次记录'}
                </button>
                <button
                  type="button"
                  onClick={() => copyRow(true)}
                  className="btn-hardware h-9 rounded-lg bg-white/5 border border-white/10 text-slate-300 text-xs font-bold"
                >
                  复制（含表头）
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="btn-hardware w-full h-11 rounded-xl bg-emerald-500 text-slate-950 font-black"
            >
              完成
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
