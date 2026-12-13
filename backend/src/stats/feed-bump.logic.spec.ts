import { lastBumpAt, normalizeBumpMinutes } from './feed-bump.logic';

describe('feed bump', () => {
  it('분 값 다듬기', () => {
    expect(normalizeBumpMinutes(5)).toBe(5);
    expect(normalizeBumpMinutes('10')).toBe(10);
    expect(normalizeBumpMinutes(0)).toBeNull();
    expect(normalizeBumpMinutes('')).toBeNull();
    expect(normalizeBumpMinutes(99999)).toBe(1440);
  });
  it('최근 올린 시각은 지금보다 앞이고 한 주기 안', () => {
    const now = Date.UTC(2026, 11, 14, 0, 0, 0);
    const at = lastBumpAt('abc', 10, now).getTime();
    expect(at).toBeLessThanOrEqual(now);
    expect(now - at).toBeLessThan(10 * 60_000);
  });
});
