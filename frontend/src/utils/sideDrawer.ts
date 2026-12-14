import { createContext, useContext, useSyncExternalStore } from 'react';

/** 제보하기·내정보를 옆에서 펼쳐지는 판으로 연다 (12/14 사장님 결정 A안) */
export type SideDrawerKind = 'submit' | 'my' | 'ad-inquiry';
export type SideDrawerState = { kind: SideDrawerKind; state?: Record<string, unknown> } | null;

let current: SideDrawerState = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export function openSideDrawer(kind: SideDrawerKind, state?: Record<string, unknown>) {
  current = { kind, state };
  emit();
}

export function closeSideDrawer() {
  if (!current) return;
  current = null;
  emit();
}

export function useSideDrawer(): SideDrawerState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
}

/** 판 안에서 열린 화면이 받는 값 (예: 제보 링크 미리 넣기). 판 밖이면 null */
export const SideDrawerStateContext = createContext<Record<string, unknown> | null>(null);
export const InSideDrawerContext = createContext(false);
export function useInSideDrawer() {
  return useContext(InSideDrawerContext);
}
export function useSideDrawerState() {
  return useContext(SideDrawerStateContext);
}
