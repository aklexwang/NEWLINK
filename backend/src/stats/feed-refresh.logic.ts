/** 홈 피드에 고른 방 빠른 새 글 확인 간격 */

/**
 * 웹 미리보기로 읽히는 공개 채널: 수집 계정을 안 쓰므로 자주.
 * 12/16 사장님: 15분 → 5분. 확인은 5분마다 도는데 지난 확인 시각이 몇 초 늦게 찍히므로
 * 4분 30초로 두어 매 회차(5분)마다 확인되게 한다 (5분으로 두면 실제로는 10분마다가 됨)
 */
export const FEED_PUBLIC_REFRESH_MS = 4.5 * 60 * 1000;
/** 수집 계정으로만 읽히는 방(비공개·미리보기 막힘): 하루 이 요청 수 안에서 나눠 쓴다 */
export const FEED_MTPROTO_DAILY_CALLS = 400;
export const FEED_MTPROTO_MIN_INTERVAL_MS = 30 * 60 * 1000;

/** 수집 계정 방이 n개일 때 한 방을 몇 분마다 확인하는지 (최소 30분) */
export function feedMtprotoIntervalMs(roomCount: number): number {
  if (roomCount <= 0) return FEED_MTPROTO_MIN_INTERVAL_MS;
  const perRoomDaily = FEED_MTPROTO_DAILY_CALLS / roomCount;
  const ms = Math.ceil((24 * 60) / perRoomDaily) * 60 * 1000;
  return Math.max(FEED_MTPROTO_MIN_INTERVAL_MS, ms);
}

export function isRefreshDue(
  lastAtMs: number | null | undefined,
  intervalMs: number,
  nowMs: number,
): boolean {
  if (lastAtMs == null) return true;
  return nowMs - lastAtMs >= intervalMs;
}

/** 빠른 확인이 실패한 방은 정식 수집(아이디 다시 조회)으로 — 같은 방은 이 간격에 한 번만 */
export const FEED_FULL_FALLBACK_MS = 3 * 60 * 60 * 1000;

/**
 * 수집 계정 빠른 확인이 실패했을 때 정식 수집으로 다시 읽을지.
 * 한도·쉬어라(skipped·disabled)는 계정 사정이라 기다리고, 나머지(접근 정보 없음·낡음·채널 오류)는 다시 조회한다.
 */
export function shouldFallbackToFull(
  reason: string | undefined,
  lastFallbackMs: number | null | undefined,
  nowMs: number,
): boolean {
  if (reason === 'skipped' || reason === 'disabled') return false;
  return isRefreshDue(lastFallbackMs, FEED_FULL_FALLBACK_MS, nowMs);
}
