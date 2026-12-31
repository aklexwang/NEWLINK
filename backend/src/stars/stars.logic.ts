/** 달 설정·계산 (DB 없이 혼자 돌아가는 부분 — 시험으로 확인한다) */

export interface StarSettings {
  /** 켜짐/꺼짐. 꺼면 회원 화면에서 별이 사라진다 */
  enabled: boolean;
  /** 하루가 바뀌는 시각 (한국시간 0~23시) */
  resetHour: number;
  /** 하루에 주는 달 */
  dailyStars: number;
  /** 가입 축하 달 (0이면 안 줌) */
  signupStars: number;
  /** 공지 채널에 들어와 있는 회원에게 한 번 주는 달 (0이면 안 줌) — 12/30 */
  channelJoinStars: number;
  /** 한 번에 걸 수 있는 달 */
  betMin: number;
  betMax: number;
  /** 선물 신청 버튼이 켜지는 달 */
  giftThreshold: number;
}

export const DEFAULT_STAR_SETTINGS: StarSettings = {
  enabled: true,
  resetHour: 0,
  dailyStars: 1,
  signupStars: 0,
  channelJoinStars: 0,
  betMin: 1,
  betMax: 10,
  giftThreshold: 100,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export function normalizeStarSettings(raw: Partial<StarSettings>): StarSettings {
  const betMin = clampInt(raw.betMin, 1, 1000, DEFAULT_STAR_SETTINGS.betMin);
  const betMax = clampInt(raw.betMax, 1, 100000, DEFAULT_STAR_SETTINGS.betMax);
  return {
    enabled: raw.enabled !== false,
    resetHour: clampInt(raw.resetHour, 0, 23, DEFAULT_STAR_SETTINGS.resetHour),
    dailyStars: clampInt(raw.dailyStars, 0, 100, DEFAULT_STAR_SETTINGS.dailyStars),
    signupStars: clampInt(raw.signupStars, 0, 10000, DEFAULT_STAR_SETTINGS.signupStars),
    channelJoinStars: clampInt(
      raw.channelJoinStars,
      0,
      10000,
      DEFAULT_STAR_SETTINGS.channelJoinStars,
    ),
    betMin,
    betMax: Math.max(betMin, betMax),
    giftThreshold: clampInt(raw.giftThreshold, 1, 1000000, DEFAULT_STAR_SETTINGS.giftThreshold),
  };
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 어드민이 정한 기준시각 기준으로 "오늘"이 며칠인지 (YYYY-MM-DD).
 * 기준시각이 6시면, 새벽 5시는 아직 어제로 친다.
 */
export function starDayKey(now: Date, resetHour: number): string {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const shifted = new Date(kst.getTime() - resetHour * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

/** 다음 달을 받을 수 있는 시각 */
export function nextStarResetAt(now: Date, resetHour: number): Date {
  const kst = new Date(now.getTime() + KST_OFFSET_MS);
  const next = new Date(kst);
  next.setUTCHours(resetHour, 0, 0, 0);
  if (next.getTime() <= kst.getTime())
    next.setUTCDate(next.getUTCDate() + 1);
  return new Date(next.getTime() - KST_OFFSET_MS);
}

export interface SettleBet {
  telegramId: number;
  side: string;
  amount: number;
}

/**
 * 정산: 진 쪽이 건 달을 맞힌 사람들이 "자기가 건 비율대로" 나눠 가진다.
 * 돌려주는 값은 그 사람이 받게 될 달 (자기가 건 달 + 딴 달).
 * 나누고 남는 달은 버리지 않고 많이 건 사람부터 하나씩 더 준다.
 */
/**
 * 정산 결과 (12/31 사장님 규칙).
 * - 진 쪽 달을 이긴 사람들이 건 비율대로 나눈다 (쪼갤 수 없으니 버림)
 * - 그래서 상금이 0개가 되는 사람도 "맞혔으니" 최소 1개는 받는다
 * - 나누고 남은 달로 먼저 그 1개들을 채우고, 그래도 모자라면 우리가 메운다 (houseOut)
 * - 채우고도 남으면 우리가 회수한다 (houseIn)
 */
export type SettleResult = {
  /** 회원별로 돌려줄 달 (건 달 + 상금) */
  payouts: Map<number, number>;
  /** 우리가 회수한 달 */
  houseIn: number;
  /** 우리가 보탠 달 */
  houseOut: number;
};

export function settlePayouts(
  bets: readonly SettleBet[],
  answer: string,
): SettleResult {
  const winners = bets.filter((b) => b.side === answer);
  const loserPool = bets
    .filter((b) => b.side !== answer)
    .reduce((s, b) => s + b.amount, 0);
  const payouts = new Map<number, number>();
  // 맞힌 사람이 없으면 걸린 달은 모두 우리가 회수한다
  if (!winners.length) return { payouts, houseIn: loserPool, houseOut: 0 };

  const winnerPool = winners.reduce((s, b) => s + b.amount, 0);
  const shares = winners.map((b) => ({
    bet: b,
    extra: winnerPool > 0 ? Math.floor((loserPool * b.amount) / winnerPool) : 0,
  }));
  const distributed = shares.reduce((s, x) => s + x.extra, 0);
  let leftover = loserPool - distributed;

  // 상금이 0개인 사람에게 1개씩 — 남은 달로 먼저, 모자라면 우리가
  let houseOut = 0;
  for (const share of shares) {
    if (share.extra > 0) continue;
    share.extra = 1;
    if (leftover > 0) leftover -= 1;
    else houseOut += 1;
  }
  for (const share of shares)
    payouts.set(
      share.bet.telegramId,
      (payouts.get(share.bet.telegramId) ?? 0) + share.bet.amount + share.extra,
    );
  return { payouts, houseIn: leftover, houseOut };
}
