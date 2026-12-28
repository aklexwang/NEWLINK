import {
  nextStarResetAt,
  normalizeStarSettings,
  settlePayouts,
  starDayKey,
} from './stars.logic';

describe('별 계산', () => {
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

  it('진 쪽 별을 이긴 쪽이 건 비율대로 나눠 가진다', () => {
    const out = settlePayouts(
      [
        { telegramId: 1, side: 'a', amount: 10 },
        { telegramId: 2, side: 'a', amount: 30 },
        { telegramId: 3, side: 'b', amount: 40 },
      ],
      'a',
    );
    // 진 쪽 40개를 10:30 으로 나눔 → 1번 +10, 2번 +30
    expect(out.get(1)).toBe(20);
    expect(out.get(2)).toBe(60);
    expect(out.get(3)).toBeUndefined();
  });

  it('나눠 떨어지지 않아도 별이 사라지지 않는다', () => {
    const bets = [
      { telegramId: 1, side: 'a', amount: 3 },
      { telegramId: 2, side: 'a', amount: 4 },
      { telegramId: 3, side: 'b', amount: 5 },
    ];
    const out = settlePayouts(bets, 'a');
    const given = [...out.values()].reduce((s, v) => s + v, 0);
    expect(given).toBe(3 + 4 + 5);
  });

  it('맞힌 사람이 없으면 아무도 못 받는다', () => {
    const out = settlePayouts([{ telegramId: 1, side: 'a', amount: 5 }], 'b');
    expect(out.size).toBe(0);
  });
});
