import { API_BASE, apiClient, gateHeaders } from '../api/client';

/**
 * 회원 체감 속도·화면 오류를 서버로 보낸다 (개인정보 없음: 걸린 시간·기기 종류·오류 문구만).
 * 화면 이동·앱 닫힘에도 보내지도록 fetch keepalive, 못 보낸 건 다음에 열 때 보낸다.
 */
type RumItem = { kind: string; ms?: number; message?: string; path?: string; device?: string };

const QUEUE_KEY = 'nl_rum_q';
let feedReported = false;
let errorCount = 0;
const seenErrors = new Set<string>();

function device(): string {
  try {
    return (window as Window & { Telegram?: { WebApp?: { platform?: string } } }).Telegram?.WebApp?.platform ?? 'web';
  } catch {
    return 'web';
  }
}

function headers(): Record<string, string> {
  // 미니앱 서명(initData)을 꼭 붙인다: 없으면 서버가 "미니앱 밖 요청"으로 막는다
  const h: Record<string, string> = { 'Content-Type': 'application/json', ...gateHeaders() };
  try {
    const common = apiClient.defaults.headers.common as Record<string, unknown>;
    if (typeof common.Authorization === 'string' && common.Authorization) h.Authorization = common.Authorization;
    const init = common['X-Telegram-Init-Data'];
    if (typeof init === 'string' && init) h['X-Telegram-Init-Data'] = init;
  } catch {
    /* ignore */
  }
  return h;
}

function readQueue(): RumItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]') as unknown;
    return Array.isArray(v) ? (v as RumItem[]).slice(-20) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: RumItem[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items.slice(-20)));
  } catch {
    /* ignore */
  }
}

function send(items: RumItem[]): Promise<boolean> {
  if (!items.length) return Promise.resolve(true);
  return fetch(`${API_BASE}/stats/rum`, {
    method: 'POST',
    keepalive: true,
    headers: headers(),
    body: JSON.stringify(items.map((i) => ({ ...i, device: i.device ?? device() }))),
  })
    .then((r) => r.ok)
    .catch(() => false);
}

/** 보관해 둔 기록을 보낸다 (앱을 열 때) */
export function flushRum() {
  if (isAdminPage()) return;
  const q = readQueue();
  if (!q.length) return;
  void send(q).then((ok) => {
    if (ok) writeQueue([]);
  });
}

function isAdminPage() {
  return window.location.pathname.startsWith('/admin');
}

function push(item: RumItem) {
  if (isAdminPage()) return;
  const q = readQueue();
  q.push({ ...item, device: device() });
  writeQueue(q);
  void send(q).then((ok) => {
    if (ok) writeQueue([]);
  });
}

/** 화면이 깨졌을 때(에러 화면) 직접 보고 */
export function reportRumError(message: string) {
  if (!message || errorCount >= 5 || seenErrors.has(message)) return;
  seenErrors.add(message);
  errorCount += 1;
  push({ kind: 'error', message: message.slice(0, 200), path: window.location.pathname });
}

/** 홈 피드 첫 화면이 그려졌을 때 1번: 앱을 연 뒤 걸린 시간 */
export function reportFeedReady() {
  if (feedReported) return;
  feedReported = true;
  push({ kind: 'feed_ready', ms: Math.round(performance.now()) });
}

/** 텔레그램 열기를 누른 뒤 실제로 텔레그램으로 넘어가기까지 (앱 화면이 가려지는 순간까지) */
export function startTelegramOpenTimer() {
  if (isAdminPage()) return;
  const t0 = performance.now();
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    cleanup();
    const q = readQueue();
    q.push({ kind: 'tg_open', ms: Math.round(performance.now() - t0), device: device() });
    writeQueue(q);
    void send(q).then((ok) => {
      if (ok) writeQueue([]);
    });
  };
  const onVis = () => {
    if (document.visibilityState === 'hidden') finish();
  };
  window.addEventListener('blur', finish);
  window.addEventListener('pagehide', finish);
  document.addEventListener('visibilitychange', onVis);
  const timer = window.setTimeout(() => {
    if (done) return;
    done = true;
    cleanup();
    push({ kind: 'tg_open_timeout' });
  }, 8000);
  function cleanup() {
    window.clearTimeout(timer);
    window.removeEventListener('blur', finish);
    window.removeEventListener('pagehide', finish);
    document.removeEventListener('visibilitychange', onVis);
  }
}

/** 화면 오류를 보낸다 (같은 오류는 1번, 한 번 열 때 최대 5개) */
export function installRumErrorHandlers() {
  const report = (message: string) => {
    if (/ResizeObserver loop|Script error\.?$/i.test(message)) return;
    reportRumError(message);
  };
  window.addEventListener('error', (e) => report(e.message || String(e.error ?? '')));
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason as { message?: string } | string | undefined;
    const msg = typeof r === 'string' ? r : r?.message ?? '';
    // 서버 응답 실패(네트워크·4xx)는 화면 오류가 아니라 서버 쪽에서 따로 본다
    if (/Request failed with status code|Network Error|timeout of/i.test(msg)) return;
    report(`Unhandled: ${msg}`);
  });
}
