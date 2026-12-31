import {
  nextStarResetAt,
  normalizeStarSettings,
  settlePayouts,
  starDayKey,
} from './stars.logic';

describe('달 계산', () => {
  it('기준시각 0시면 한국시간 날짜가 그대로', () => {
    // 2026-12-28 23:30 KST = 14:30 UTC
    expect(starDayKey(new Date('2026-12-28T14:30:00Z'), 0)).toBe('2026-12-28');
    // 2026-12-29 00:10 KST
    expect(starDayKey(new Date('2026-12-28T15:10:00Z'), 0)).toBe('2026-12-29');
  });

  it('기준시각 6시면 새벽 5시는 아직 어제', () => {
    // 2026-12-29 05:00 KST = 2026-12-28 20:00 UTC
    expect(starDayKey(new Date('2026-12-28T20:00:00Z'), 6)).toBe('2026-12-28');
    // 2026-12-29 06:10 KST
    expect(starDayKey(new Date('2026-12-28T21:10:00Z'), 6)).toBe('2026-12-29');
  });

  it('다음 받을 시각은 미래', () => {
    const now = new Date('2026-12-28T14:30:00Z');
    expect(nextStarResetAt(now, 0).getTime()).toBeGreaterThan(now.getTime());
    expect(nextStarResetAt(now, 6).getTime()).toBeGreaterThan(now.getTime());
  });

  it('설정 값이 이상하면 바로잡는다', () => {
    const s = normalizeStarSettings({
      resetHour: 99,
      dailyStars: -5,
      betMin: 10,
      betMax: 3,
    });
    expect(s.resetHour).toBe(23);
    expect(s.dailyStars).toBe(0);
    expect(s.betMax).toBeGreaterThanOrEqual(s.betMin);
  });

  it('진 쪽 달을 이긴 쪽이 건 비율대로 나눠 가진다', () => {
    const { payouts, houseIn, houseOut } = settlePayouts(
      [
        { telegramId: 1, side: 'a', amount: 10 },
        { telegramId: 2, side: 'a', amount: 30 },
        { telegramId: 3, side: 'b', amount: 40 },
      ],
      'a',
    );
    // 진 쪽 40개를 10:30 으로 나눔 → 1번 +10, 2번 +30
    expect(payouts.get(1)).toBe(20);
    expect(payouts.get(2)).toBe(60);
    expect(payouts.get(3)).toBeUndefined();
    expect(houseIn).toBe(0);
    expect(houseOut).toBe(0);
  });

  it('상금이 0개가 될 사람도 최소 1개는 받는다', () => {
    // 이긴 쪽 1+3, 진 쪽 3 → 1번 몫 0.75(버림 0) → 1개 보장
    const { payouts, houseIn, houseOut } = settlePayouts(
      [
        { telegramId: 1, side: 'a', amount: 1 },
        { telegramId: 2, side: 'a', amount: 3 },
        { telegramId: 3, side: 'b', amount: 3 },
      ],
      'a',
    );
    expect(payouts.get(1)).toBe(2); // 건 1 + 보장 1
    expect(payouts.get(2)).toBe(5); // 건 3 + 몫 2
    expect(houseIn).toBe(0); // 남은 1개로 보장분을 채웠다
    expect(houseOut).toBe(0);
  });

  it('보장할 달이 모자라면 우리가 메운다', () => {
    // 이긴 쪽 1+1, 진 쪽 0 → 둘 다 몫 0 → 각각 1개씩 우리가 보탠다
    const { payouts, houseIn, houseOut } = settlePayouts(
      [
        { telegramId: 1, side: 'a', amount: 1 },
        { telegramId: 2, side: 'a', amount: 1 },
      ],
      'a',
    );
    expect(payouts.get(1)).toBe(2);
    expect(payouts.get(2)).toBe(2);
    expect(houseOut).toBe(2);
    expect(houseIn).toBe(0);
  });

  it('맞힌 사람이 없으면 걸린 달을 우리가 회수한다', () => {
    const { payouts, houseIn, houseOut } = settlePayouts(
      [{ telegramId: 1, side: 'a', amount: 5 }],
      'b',
    );
    expect(payouts.size).toBe(0);
    expect(houseIn).toBe(5);
    expect(houseOut).toBe(0);
  });
});
