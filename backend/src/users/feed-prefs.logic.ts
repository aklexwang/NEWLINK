/** 홈 피드 필터: 고른 카테고리만 · 최근 n일 안에 글이 올라온 방만 */
export type FeedPrefs = { categories: string[]; days: number };

export const FEED_PREF_DAYS = [0, 1, 7, 30, 90] as const;

export function normalizeFeedPrefs(raw: unknown): FeedPrefs {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as {
    categories?: unknown;
    days?: unknown;
  };
  const categories = Array.isArray(obj.categories)
    ? [
        ...new Set(
          obj.categories
            .filter((c): c is string => typeof c === 'string')
            .map((c) => c.trim().slice(0, 30))
            .filter(Boolean),
        ),
      ].slice(0, 60)
    : [];
  const d = Number(obj.days);
  const days = (FEED_PREF_DAYS as readonly number[]).includes(d) ? d : 0;
  return { categories, days };
}

export function parseFeedPrefs(text: string | null | undefined): FeedPrefs {
  if (!text) return { categories: [], days: 0 };
  try {
    return normalizeFeedPrefs(JSON.parse(text));
  } catch {
    return { categories: [], days: 0 };
  }
}

/** days=1 은 '오늘'(한국 시간 자정부터), 나머지는 지금부터 n일 전 */
export function feedSince(days: number, now = Date.now()): Date | null {
  if (!days) return null;
  if (days === 1) {
    const kst = new Date(now + 9 * 3_600_000).toISOString().slice(0, 10);
    return new Date(`${kst}T00:00:00+09:00`);
  }
  return new Date(now - days * 86_400_000);
}
