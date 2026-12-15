import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

/**
 * 홈 피드 보기 방식 (12/15, 텔레그램 "소식" 처럼)
 * - full: 글 전체·큰 사진 (기본)
 * - compact: 방 이름·글 3줄·오른쪽 작은 사진
 * 회원 기기에 기억 (실패해도 괜찮게)
 */
export type FeedView = 'full' | 'compact';
const KEY = 'nl.feedView';
const listeners = new Set<() => void>();

function read(): FeedView {
  try {
    return localStorage.getItem(KEY) === 'compact' ? 'compact' : 'full';
  } catch {
    return 'full';
  }
}

let current: FeedView = read();

export function setFeedView(next: FeedView) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* 기억 못 해도 이번엔 적용 */
  }
  listeners.forEach((fn) => fn());
}

type VTDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

/** 화면에 보이는 글(과 그 사진)에 이름표를 달아, 바뀌는 동안 같은 글끼리 이어서 움직이게 */
function tagVisible(only?: Set<string>): Set<string> {
  const ids = new Set<string>();
  const h = window.innerHeight;
  // 위 고정 줄(로고·검색창)과 아래 메뉴는 움직이는 글보다 늘 위에 그대로
  document.querySelector<HTMLElement>('[data-feed-top]')?.style.setProperty('view-transition-name', 'nl-feed-top');
  document.querySelector<HTMLElement>('[data-bottom-nav]')?.style.setProperty('view-transition-name', 'nl-bottom-nav');
  document.querySelectorAll<HTMLElement>('[data-feed-anchor]').forEach((el) => {
    const id = el.dataset.feedAnchor;
    if (!id) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h) return;
    if (only && !only.has(id)) return;
    const key = id.replace(/[^a-zA-Z0-9_-]/g, '');
    el.style.setProperty('view-transition-name', `nla-${key}`);
    const media = el.querySelector<HTMLElement>('[data-feed-media]');
    if (media) media.style.setProperty('view-transition-name', `nlm-${key}`);
    ids.add(id);
  });
  return ids;
}

function untagAll() {
  document
    .querySelectorAll<HTMLElement>('[data-feed-anchor], [data-feed-media], [data-feed-top], [data-bottom-nav]')
    .forEach((el) => el.style.removeProperty('view-transition-name'));
}

/**
 * 보기 방식 바꾸기 — 보고 있던 글이 그 자리에 그대로 있게 (12/15)
 * 텔레그램 "소식"처럼 글·사진이 작은 모양 ↔ 큰 모양으로 부드럽게 커지고 줄어든다 (12/15 밤).
 * 바꾸기 전 화면 위쪽에 보이던 글(data-feed-anchor)을 기억해 두고, 바뀐 뒤 같은 높이에 오게 맞춘다.
 */
export function toggleFeedView() {
  const line = 120; // 위쪽 줄·검색창 아래쯤
  const items = Array.from(document.querySelectorAll<HTMLElement>('[data-feed-anchor]'));
  const anchor = items.find((el) => el.getBoundingClientRect().bottom > line) ?? null;
  const id = anchor?.dataset.feedAnchor ?? null;
  const top = anchor ? anchor.getBoundingClientRect().top : 0;
  const next: FeedView = current === 'full' ? 'compact' : 'full';

  const fix = () => {
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`[data-feed-anchor="${CSS.escape(id)}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - top;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  };

  const doc = document as VTDoc;
  let reduce = false;
  try {
    reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    /* 모르면 움직임 켜 둠 */
  }

  if (doc.startViewTransition && !reduce) {
    // 지원하는 기기: 바뀌기 전·후 모습을 찍어 그 사이를 부드럽게 이어 준다
    try {
      const shown = tagVisible();
      const vt = doc.startViewTransition(() => {
        untagAll();
        flushSync(() => setFeedView(next));
        fix();
        tagVisible(shown);
      });
      vt.finished.finally(untagAll).catch(() => undefined);
    } catch {
      untagAll();
      setFeedView(next);
    }
  } else {
    // 지원 안 하는 기기: 예전처럼 바로 바뀜
    setFeedView(next);
  }

  if (!id) return;
  requestAnimationFrame(() => {
    fix();
    requestAnimationFrame(fix);
  });
  // 사진·카드가 늦게 그려져 위 글 높이가 바뀌어도 0.8초 동안은 계속 그 글에 붙어 있게
  const started = Date.now();
  const timer = setInterval(() => {
    fix();
    if (Date.now() - started > 800) clearInterval(timer);
  }, 100);
  const stop = () => clearInterval(timer);
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  window.addEventListener('wheel', stop, { once: true, passive: true });
}

export function useFeedView(): FeedView {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
}
