/**
 * 《一粒 Token 的 GPU 奇幻漂流 · LLM 推理原理 3D 游乐场》
 * 将真实大模型推理核心权衡（量化精度、Batch Size 批处理、KV Cache、PagedAttention、投机解码、Attention O(n²)）
 * 1:1 映射为可体感操作与赛后原理复盘，让 3 分钟游戏兼具视听爽感与硬核 AI 科普深度。
 */

export type PrecisionMode = 'fp16' | 'int8' | 'int4';
export type BatchSizeMode = 1 | 4 | 8;

export interface InferenceConfig {
  precision: PrecisionMode;
  batchSize: BatchSizeMode;
}

export const DEFAULT_INFERENCE_CONFIG: InferenceConfig = {
  precision: 'fp16',
  batchSize: 4,
};

export interface PrecisionSpec {
  id: PrecisionMode;
  label: string;
  tag: string;
  vramBaseGb: number;
  hitboxScale: number; // 量化压缩模型体积 → 光梭横向碰撞体更窄，钻缝能力暴涨！
  speedScale: number; // 显存带宽压力更小 → 基础推理吞吐更快！
  gripScale: number; // 极致量化引入轻微精度噪声 → 转向略带飘逸感！
  scoreMultiplier: number;
  tradeoffNote: string;
}

export const PRECISION_SPECS: Record<PrecisionMode, PrecisionSpec> = {
  fp16: {
    id: 'fp16',
    label: 'FP16',
    tag: '半精度 · 稳健',
    vramBaseGb: 14.2,
    hitboxScale: 1.0,
    speedScale: 1.0,
    gripScale: 1.0,
    scoreMultiplier: 1.0,
    tradeoffNote: '标准精度与稳健操控，但权重占用 14.2GB 显存，光梭体积最宽。',
  },
  int8: {
    id: 'int8',
    label: 'INT8',
    tag: '8-bit · 均衡',
    vramBaseGb: 7.8,
    hitboxScale: 0.88,
    speedScale: 1.06,
    gripScale: 0.94,
    scoreMultiplier: 1.1,
    tradeoffNote: '体积压缩 12%、提速 6%，几乎无精度损耗，是线上部署常见甜点。',
  },
  int4: {
    id: 'int4',
    label: 'INT4',
    tag: '4-bit · 极客',
    vramBaseGb: 4.2,
    hitboxScale: 0.76,
    speedScale: 1.12,
    gripScale: 0.85,
    scoreMultiplier: 1.2,
    tradeoffNote: '极致压缩 24% 轻松钻显存缝、提速 12%，但带轻微量化噪声漂移！',
  },
};

export interface BatchSpec {
  size: BatchSizeMode;
  label: string;
  tag: string;
  vramExtraGb: number;
  densityScale: number; // Batch 越大同时处理越多请求 → 显存通道越拥挤！
  scoreMultiplier: number; // 但总吞吐算力积分成倍攀升（经典 Latency vs Throughput 权衡！）
  tradeoffNote: string;
}

export const BATCH_SPECS: Record<BatchSizeMode, BatchSpec> = {
  1: {
    size: 1,
    label: 'B=1',
    tag: '低延迟单流',
    vramExtraGb: 1.2,
    densityScale: 0.88,
    scoreMultiplier: 1.0,
    tradeoffNote: '单请求通道最宽松、延迟最低，但 GPU 并行吞吐分未拉满。',
  },
  4: {
    size: 4,
    label: 'B=4',
    tag: '高吞吐均衡',
    vramExtraGb: 3.8,
    densityScale: 1.0,
    scoreMultiplier: 1.35,
    tradeoffNote: '4 路并行推理，算力得分 ×1.35，通道密度适中。',
  },
  8: {
    size: 8,
    label: 'B=8',
    tag: '极限满载并发',
    vramExtraGb: 7.4,
    densityScale: 1.16,
    scoreMultiplier: 1.75,
    tradeoffNote: '8 路满载吞吐暴涨 ×1.75，但 KV Cache 挤爆通道，极具挑战！',
  },
};

export function estimateVramUsageGb(cfg: InferenceConfig): number {
  const base = PRECISION_SPECS[cfg.precision].vramBaseGb;
  const extra = BATCH_SPECS[cfg.batchSize].vramExtraGb;
  return Number((base + extra).toFixed(1));
}

export type ConceptId =
  | 'quantization'
  | 'kv_cache'
  | 'speculative'
  | 'paged_attention'
  | 'flash_attention'
  | 'batching';

export interface LlmConceptCard {
  id: ConceptId;
  title: string;
  english: string;
  gameMapping: string;
  plainExplanation: string;
  realWorldTech: string;
  accentHex: string;
}

export const LLM_CONCEPT_CARDS: readonly LlmConceptCard[] = [
  {
    id: 'quantization',
    title: '模型量化（FP16 → INT4）',
    english: 'Weight Quantization',
    gameMapping: '开局切换 FP16 / INT8 / INT4：光梭变窄提速但带微漂移',
    plainExplanation:
      '把原本占 16 位小数的模型权重压缩成 8 位或 4 位整数，显存直接省下 60%–70%、读取速度大涨，代价是存在可控的量化舍入误差。',
    realWorldTech: 'AWQ / GPTQ / FP8 TensorRT-LLM',
    accentHex: '#76b900',
  },
  {
    id: 'kv_cache',
    title: 'KV Cache 键值缓存',
    english: 'Key-Value Caching',
    gameMapping: '拾取发光液冷晶体：瞬间免重算提速并充能',
    plainExplanation:
      '大模型每吐出一个新词都要回顾前文；把算过的历史 Key/Value 向量存进显存复用，避免重复计算，是自回归推理提速的第一功臣。',
    realWorldTech: 'Prefix Caching / Multi-Query Attention',
    accentHex: '#22d3ee',
  },
  {
    id: 'speculative',
    title: '投机解码超频',
    english: 'Speculative Decoding',
    gameMapping: '按住 Shift 启动超频：160+ TOK/S 暴力提速冲关',
    plainExplanation:
      '让轻量小模型一口气先“猜”出后面 4–5 个 Token，再让大模型一次并行批验算，在完全不降画质/回答质量的前提下把输出速度拉升 2–3 倍！',
    realWorldTech: 'EAGLE / Medusa / Lookahead Decoding',
    accentHex: '#38bdf8',
  },
  {
    id: 'paged_attention',
    title: '显存分页与 OOM 显存墙',
    english: 'PagedAttention & VRAM Wall',
    gameMapping: '红色 OOM 防火墙 + ROOT 绿波护盾直接击穿',
    plainExplanation:
      '传统推理必须给每条对话预留连续大块显存，极易碎片化触发 OOM 崩溃；PagedAttention 借鉴操作系统虚拟内存分页，把显存利用率拉升近 3 倍。',
    realWorldTech: 'vLLM / SGLang RadixAttention',
    accentHex: '#34d399',
  },
  {
    id: 'flash_attention',
    title: 'Attention O(n²) 延迟与长文瓶颈',
    english: 'FlashAttention & Context Bottleneck',
    gameMapping: '按 Space 跃过红色 O(n²) 激光栏与延迟脉冲带',
    plainExplanation:
      '上下文长度翻倍时，标准注意力计算量呈平方级暴增且疯狂读写高延迟 HBM 显存；FlashAttention 通过片上 SRAM 分块计算跨过这堵“内存墙”。',
    realWorldTech: 'FlashAttention-3 / Ring Attention',
    accentHex: '#f59e0b',
  },
  {
    id: 'batching',
    title: 'Batch Size 吞吐与延迟权衡',
    english: 'Continuous Batching Trade-off',
    gameMapping: '开局 B=1 / B=4 / B=8：并发越高积分倍率越高但通道更挤',
    plainExplanation:
      '单条请求吃不满 GPU 数千个 CUDA 核心；增大 Batch Size 能让总吞吐（TOK/S）成倍飙升，但单用户排队等待时间与显存占用也会同步上升。',
    realWorldTech: 'Continuous Batching / Chunked Prefill',
    accentHex: '#e879f9',
  },
];
