/**
 * 홈 피드 다시 올리기 (12/14): 고른 방에 N분을 정하면 새 글이 없어도 N분마다 그 방 최신 글을 맨 위로.
 * 방마다 시작 시점을 다르게(아이디로 정한 엇갈림) 해서 여러 방이 같은 순간에 겹치지 않고 번갈아 올라온다.
 */
export const FEED_BUMP_MIN = 1;
export const FEED_BUMP_MAX = 1440;

export function normalizeBumpMinutes(raw: unknown): number | null {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(FEED_BUMP_MAX, Math.max(FEED_BUMP_MIN, Math.round(n)));
}

function hash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i += 1) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h;
}

/** 지금 기준 가장 최근에 "다시 올린" 시각 */
export function lastBumpAt(
  channelId: string,
  minutes: number,
  now: number = Date.now(),
): Date {
  const period = minutes * 60_000;
  const offset = hash(channelId) % period;
  const slot = Math.floor((now - offset) / period) * period + offset;
  return new Date(slot);
}
