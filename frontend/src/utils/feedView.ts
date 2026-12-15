import { useSyncExternalStore } from 'react';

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

/**
 * 보기 방식 바꾸기 — 보고 있던 글이 그 자리에 그대로 있게 (12/15)
 * 바꾸기 전 화면 위쪽에 보이던 글(data-feed-anchor)을 기억해 두고,
 * 바뀐 뒤 그 글이 같은 높이에 오도록 화면을 맞춘다. 사진이 늦게 떠서 높이가 바뀌면 잠시 더 맞춘다.
 */
export function toggleFeedView() {
  const line = 120; // 위쪽 줄·검색창 아래쯤
  const items = Array.from(document.querySelectorAll<HTMLElement>('[data-feed-anchor]'));
  const anchor = items.find((el) => el.getBoundingClientRect().bottom > line) ?? null;
  const id = anchor?.dataset.feedAnchor ?? null;
  const top = anchor ? anchor.getBoundingClientRect().top : 0;

  setFeedView(current === 'full' ? 'compact' : 'full');

  if (!id) return;
  const fix = () => {
    const el = document.querySelector<HTMLElement>(`[data-feed-anchor="${CSS.escape(id)}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - top;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  };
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
