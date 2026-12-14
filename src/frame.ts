export const FRAME_RATE = 30;

export function frameCountFor(duration: number): number {
  if (!(duration > 0)) return 1;
  return Math.floor(duration * FRAME_RATE + 1e-6) + 1;
}

export function frameIndex(time: number, duration: number): number {
  const count = frameCountFor(duration);
  const index = Math.round(Math.max(0, time) * FRAME_RATE);
  return Math.min(count - 1, Math.max(0, index));
}

export function timeForFrame(index: number, duration: number): number {
  const count = frameCountFor(duration);
  const clamped = Math.min(Math.max(index, 0), count - 1);
  if (!(duration > 0)) return 0;
  return Math.min(clamped / FRAME_RATE, duration);
}
