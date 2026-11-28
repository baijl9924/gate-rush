/**
 * 纯函数可序列化 Mulberry32 种子伪随机数生成器。
 * 状态完整存储在 SimState.rngState 中，确保同种子+同操作结果逐比特一致。
 */
export function normalizeSeed(seed: number): number {
  const n = Math.floor(seed) >>> 0;
  return n === 0 ? 0x6d2b79f5 : n;
}

export function nextRandom(rngState: number): { value: number; nextState: number } {
  let t = (rngState + 0x6d2b79f5) >>> 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

export function nextRandomInt(
  rngState: number,
  minInclusive: number,
  maxExclusive: number
): { value: number; nextState: number } {
  const { value, nextState } = nextRandom(rngState);
  const span = Math.max(1, maxExclusive - minInclusive);
  return {
    value: minInclusive + Math.floor(value * span),
    nextState,
  };
}

export function nextRandomRange(
  rngState: number,
  min: number,
  max: number
): { value: number; nextState: number } {
  const { value, nextState } = nextRandom(rngState);
  return {
    value: min + value * (max - min),
    nextState,
  };
}
