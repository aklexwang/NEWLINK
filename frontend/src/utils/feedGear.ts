import { useSyncExternalStore } from 'react';

/**
 * 위쪽 [피드 설정] 톱니: 홈 화면이 상태(보이기·필터 켜짐)를 알려 주고,
 * 위쪽 줄의 톱니를 누르면 홈 화면에 "필터 열기"를 알린다.
 */
type GearState = { visible: boolean; on: boolean; label: string };
let state: GearState = { visible: false, on: false, label: '' };
const listeners = new Set<() => void>();
const OPEN_EVENT = 'nl-open-feed-filter';

export function setFeedGear(next: GearState) {
  if (next.visible === state.visible && next.on === state.on && next.label === state.label) return;
  state = next;
  listeners.forEach((l) => l());
}

export function useFeedGear(): GearState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

export function requestOpenFeedFilter() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onOpenFeedFilter(handler: () => void) {
  window.addEventListener(OPEN_EVENT, handler);
  return () => window.removeEventListener(OPEN_EVENT, handler);
}
