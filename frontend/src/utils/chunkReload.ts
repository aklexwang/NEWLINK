/**
 * 새로 배포하면 예전 화면 조각(파일 이름에 해시)이 사라진다.
 * 앱을 열어 둔 채 배포가 지나간 뒤 다른 화면으로 가면 "Failed to fetch dynamically imported module" 이 난다.
 * → 이런 오류는 새 버전을 받도록 한 번만 자동 새로고침한다 (30초 안에 또 나면 오류 화면을 보여 준다).
 */
const KEY = 'nl-chunk-reload-at';

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk .* failed|Unable to preload CSS/i.test(
    message,
  );
}

/**
 * 새 버전으로 새로고침 (새로고침했으면 true).
 * 12/16: 배포가 몇 분 사이 여러 번 지나가면 한 번만으로는 모자라 오류 화면이 떴음 →
 *  1분 안에 3번까지, 그리고 앱(웹뷰)이 예전 화면을 기억해 두지 않게 주소 끝에 새 번호를 붙여서 연다.
 */
export function reloadOnceForNewVersion(): boolean {
  try {
    const raw = sessionStorage.getItem(KEY) ?? '';
    const now = Date.now();
    const recent = raw
      .split(',')
      .map(Number)
      .filter((t) => t && now - t < 60_000);
    if (recent.length >= 3) return false;
    recent.push(now);
    sessionStorage.setItem(KEY, recent.join(','));
  } catch {
    // 저장소를 못 쓰면 한 번만 시도
  }
  reloadFresh();
  return true;
}

/** 캐시를 건너뛰고 지금 화면을 새로 연다 */
export function reloadFresh() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('_v', String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    window.location.reload();
  }
}

/** 새로 연 뒤 주소에 붙은 _v 는 지운다 (화면 주소를 깔끔하게) */
export function stripReloadParam() {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('_v')) return;
    url.searchParams.delete('_v');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  } catch {
    /* 그대로 둬도 괜찮음 */
  }
}

/** lazy(() => import(...)) 대신 쓴다: 조각을 못 받으면 새 버전으로 새로고침 */
export function importWithReload<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((error: unknown) => {
      if (isChunkLoadError(error) && reloadOnceForNewVersion()) {
        // 새로고침되는 동안 화면은 그대로 둔다
        return new Promise<T>(() => undefined);
      }
      throw error;
    });
}

export function installChunkReloadListener() {
  stripReloadParam();
  window.addEventListener('vite:preloadError', (event) => {
    if (reloadOnceForNewVersion()) event.preventDefault();
  });
}
