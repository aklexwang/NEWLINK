/**
 * 회원 체감 속도·화면 오류 (Real User Monitoring). 서버 메모리에 최근 24시간만, 개인정보 없음
 * (걸린 시간·기기 종류·오류 문구만).
 */
export type RumKind = 'feed_ready' | 'tg_open' | 'tg_open_timeout' | 'error';
export type RumDevice = 'ios' | 'android' | 'desktop' | 'web' | 'other';

const WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_SAMPLES = 2000;
let windowStart = Date.now();
let timings: Record<
  'feed_ready' | 'tg_open',
  { ms: number; device: RumDevice; at: number }[]
> = {
  feed_ready: [],
  tg_open: [],
};
let tgTimeouts = 0;
let errors = new Map<
  string,
  { count: number; lastAt: number; path: string; device: RumDevice }
>();

function roll(now: number) {
  if (now - windowStart > WINDOW_MS) {
    windowStart = now;
    timings = { feed_ready: [], tg_open: [] };
    tgTimeouts = 0;
    errors = new Map();
  }
}

export function normalizeDevice(raw: unknown): RumDevice {
  const d = String(raw ?? '').toLowerCase();
  if (d.includes('ios') || d.includes('iphone') || d.includes('ipad'))
    return 'ios';
  if (d.includes('android')) return 'android';
  if (
    ['tdesktop', 'macos', 'desktop', 'weba', 'webk', 'unigram'].some((k) =>
      d.includes(k),
    )
  )
    return d.startsWith('web') ? 'web' : 'desktop';
  return 'other';
}

export function recordRum(
  input: {
    kind?: unknown;
    ms?: unknown;
    device?: unknown;
    message?: unknown;
    path?: unknown;
  },
  now = Date.now(),
): boolean {
  roll(now);
  const kind = String(input.kind ?? '') as RumKind;
  const device = normalizeDevice(input.device);
  if (kind === 'feed_ready' || kind === 'tg_open') {
    const ms = Number(input.ms);
    if (!Number.isFinite(ms) || ms < 0 || ms > 120_000) return false;
    const list = timings[kind];
    list.push({ ms: Math.round(ms), device, at: now });
    if (list.length > MAX_SAMPLES) list.shift();
    return true;
  }
  if (kind === 'tg_open_timeout') {
    tgTimeouts += 1;
    return true;
  }
  if (kind === 'error') {
    const message = String(input.message ?? '')
      .replace(/\s+/g, ' ')
      .slice(0, 200);
    if (!message) return false;
    const path = String(input.path ?? '')
      .split('?')[0]
      .slice(0, 60);
    const key = `${message}|${path}`;
    const e = errors.get(key) ?? { count: 0, lastAt: now, path, device };
    e.count += 1;
    e.lastAt = now;
    if (errors.size < 200 || errors.has(key)) errors.set(key, e);
    return true;
  }
  return false;
}

function pct(values: number[], p: number): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}

function summarize(list: { ms: number; device: RumDevice }[]) {
  const all = list.map((x) => x.ms);
  const byDevice: Record<
    string,
    { n: number; p50: number | null; p90: number | null }
  > = {};
  for (const d of [
    'ios',
    'android',
    'desktop',
    'web',
    'other',
  ] as RumDevice[]) {
    const v = list.filter((x) => x.device === d).map((x) => x.ms);
    if (v.length)
      byDevice[d] = { n: v.length, p50: pct(v, 0.5), p90: pct(v, 0.9) };
  }
  return {
    n: all.length,
    p50: pct(all, 0.5),
    p90: pct(all, 0.9),
    over3s: all.filter((v) => v >= 3000).length,
    byDevice,
  };
}

/** 어드민 카드용 */
export function rumReport() {
  return {
    since: new Date(windowStart).toISOString(),
    feedReady: summarize(timings.feed_ready),
    tgOpen: { ...summarize(timings.tg_open), timeouts: tgTimeouts },
    errors: [...errors.entries()]
      .map(([key, e]) => ({
        message: key.split('|')[0],
        ...e,
        lastAt: new Date(e.lastAt).toISOString(),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
  };
}
