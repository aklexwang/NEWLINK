/**
 * 화면(API) 응답 속도 감시. 서버 메모리에 최근 24시간 기록만 둔다(개인정보 없음: 경로·시간만).
 * 경로의 숫자·UUID 는 :id 로 묶어서 "어느 화면이 느린지" 단위로 센다.
 */
type Stat = {
  count: number;
  slow: number;
  total: number;
  max: number;
  lastSlowAt: number | null;
  samples: number[];
};

const SLOW_MS = 2000;
const WINDOW_MS = 24 * 60 * 60 * 1000;
let windowStart = Date.now();
let stats = new Map<string, Stat>();

export function normalizeRoute(method: string, url: string): string {
  const path = (url.split('?')[0] ?? '')
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      ':id',
    )
    .replace(/\/\d+(?=\/|$)/g, '/:n');
  return `${method.toUpperCase()} ${path}`.slice(0, 120);
}

export function recordRequest(
  method: string,
  url: string,
  ms: number,
  now = Date.now(),
) {
  if (now - windowStart > WINDOW_MS) {
    stats = new Map();
    windowStart = now;
  }
  const key = normalizeRoute(method, url);
  const s = stats.get(key) ?? {
    count: 0,
    slow: 0,
    total: 0,
    max: 0,
    lastSlowAt: null,
    samples: [],
  };
  s.count += 1;
  s.total += ms;
  if (ms > s.max) s.max = ms;
  if (ms >= SLOW_MS) {
    s.slow += 1;
    s.lastSlowAt = now;
  }
  s.samples.push(ms);
  if (s.samples.length > 200) s.samples.shift();
  if (stats.size > 500 && !stats.has(key)) return;
  stats.set(key, s);
}

function p95(samples: number[]): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
}

/** 어드민용: 느린 화면 순위 (2초 넘은 적이 있는 것 + 평소에도 느린 것) */
export function slowReport(limit = 15) {
  const rows = [...stats.entries()].map(([route, s]) => ({
    route,
    count: s.count,
    slowCount: s.slow,
    avgMs: Math.round(s.total / Math.max(1, s.count)),
    p95Ms: Math.round(p95(s.samples)),
    maxMs: Math.round(s.max),
    lastSlowAt: s.lastSlowAt ? new Date(s.lastSlowAt).toISOString() : null,
  }));
  const slow = rows
    .filter((r) => r.slowCount > 0 || r.p95Ms >= SLOW_MS)
    .sort((a, b) => b.p95Ms - a.p95Ms || b.slowCount - a.slowCount)
    .slice(0, limit);
  return {
    since: new Date(windowStart).toISOString(),
    slowThresholdMs: SLOW_MS,
    totalRequests: rows.reduce((n, r) => n + r.count, 0),
    slowRequests: rows.reduce((n, r) => n + r.slowCount, 0),
    slow,
  };
}
