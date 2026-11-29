/**
 * 第一人称鼠标视角增量滤波与防暴冲保护（彻底根治 Windows Chromium Pointer Lock 回中跳变 Bug）：
 * 1. 丢弃单事件 > maxSpikePx 的异常坐标跳变（Chromium 指针回中 / 多屏切入瞬间常产生 ±300~1200px 假增量）
 * 2. 限幅单次正常事件偏移，并限制单帧 60Hz 最大角速度，确保无论何种系统缩放都不会猛切视角
 */
export interface MouseDeltaResult {
  dx: number;
  dy: number;
  rejectedSpike: boolean;
}

export const POINTER_LOCK_SPIKE_PX = 180;
export const POINTER_LOCK_MAX_STEP_PX = 70;
export const HOVER_LOOK_SPIKE_PX = 180;
export const HOVER_LOOK_MAX_STEP_PX = 55;
export const MAX_RAD_PER_TICK = 0.28;

export function sanitizeMouseDelta(
  rawDx: number,
  rawDy: number,
  maxSpikePx: number = POINTER_LOCK_SPIKE_PX,
  maxStepPx: number = POINTER_LOCK_MAX_STEP_PX
): MouseDeltaResult {
  if (!Number.isFinite(rawDx) || !Number.isFinite(rawDy)) {
    return { dx: 0, dy: 0, rejectedSpike: true };
  }
  if (Math.abs(rawDx) > maxSpikePx || Math.abs(rawDy) > maxSpikePx) {
    return { dx: 0, dy: 0, rejectedSpike: true };
  }
  const dx = Math.max(-maxStepPx, Math.min(maxStepPx, rawDx));
  const dy = Math.max(-maxStepPx, Math.min(maxStepPx, rawDy));
  return { dx, dy, rejectedSpike: false };
}

export function clampTurnRadians(rad: number, maxRad: number = MAX_RAD_PER_TICK): number {
  if (!Number.isFinite(rad)) return 0;
  return Math.max(-maxRad, Math.min(maxRad, rad));
}
