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

export function toggleFeedView() {
  setFeedView(current === 'full' ? 'compact' : 'full');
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
