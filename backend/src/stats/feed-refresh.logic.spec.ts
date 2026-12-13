import {
  feedMtprotoIntervalMs,
  isRefreshDue,
  shouldFallbackToFull,
} from './feed-refresh.logic';

const MIN = 60 * 1000;

describe('feedMtprotoIntervalMs', () => {
  it('is 30 minutes for a few rooms', () => {
    expect(feedMtprotoIntervalMs(0)).toBe(30 * MIN);
    expect(feedMtprotoIntervalMs(5)).toBe(30 * MIN);
  });
  it('spreads 400 calls a day across many rooms', () => {
    expect(feedMtprotoIntervalMs(20)).toBe(72 * MIN);
    expect(feedMtprotoIntervalMs(40)).toBe(144 * MIN);
  });
});

describe('isRefreshDue', () => {
  it('is due when never refreshed or the interval passed', () => {
    expect(isRefreshDue(null, 10, 100)).toBe(true);
    expect(isRefreshDue(80, 10, 100)).toBe(true);
    expect(isRefreshDue(95, 10, 100)).toBe(false);
  });
});

describe('shouldFallbackToFull (빠른 확인 실패 → 정식 수집)', () => {
  const now = 10 * 60 * 60 * 1000;
  it('접근 정보 없음·낡음·채널 오류는 정식 수집으로', () => {
    expect(shouldFallbackToFull('no_access', null, now)).toBe(true);
    expect(shouldFallbackToFull('CHANNEL_INVALID', null, now)).toBe(true);
  });
  it('한도·쉬어라는 기다린다', () => {
    expect(shouldFallbackToFull('skipped', null, now)).toBe(false);
    expect(shouldFallbackToFull('disabled', null, now)).toBe(false);
  });
  it('같은 방은 3시간에 한 번만', () => {
    expect(
      shouldFallbackToFull('CHANNEL_INVALID', now - 60 * 60 * 1000, now),
    ).toBe(false);
    expect(
      shouldFallbackToFull('CHANNEL_INVALID', now - 4 * 60 * 60 * 1000, now),
    ).toBe(true);
  });
});
