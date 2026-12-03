import { useSyncExternalStore } from 'react';

/** 초대링크가 죽은 방 목록 (서버가 5분마다 갱신). 텔레그램 아이콘을 회색으로, 누르면 안내 창 */
export type DeadLinkInfo = { link: string; title: string; description: string | null };

export const DEAD_LINK_PROMPT_EVENT = 'nl-dead-link-prompt';

let map = new Map<string, DeadLinkInfo>();
let version = 0;
const listeners = new Set<() => void>();

export function normalizeRoomLink(link: string | null | undefined): string {
  return (link ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^(www\.)?telegram\.me\//, 't.me/')
    .replace(/^www\./, '')
    .replace(/[/?#].*$/, (m) => (m.startsWith('/') ? m.replace(/[?#].*$/, '').replace(/\/+$/, '') : ''));
}

export function setDeadLinks(list: DeadLinkInfo[]): void {
  map = new Map(list.map((d) => [normalizeRoomLink(d.link), d]));
  version += 1;
  listeners.forEach((fn) => fn());
}

export function deadLinkInfo(link: string | null | undefined): DeadLinkInfo | null {
  if (!link || map.size === 0) return null;
  return map.get(normalizeRoomLink(link)) ?? null;
}

export function useIsDeadLink(link: string | null | undefined): boolean {
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => version,
  );
  return deadLinkInfo(link) != null;
}

export function openDeadLinkPrompt(info: DeadLinkInfo): void {
  window.dispatchEvent(new CustomEvent<DeadLinkInfo>(DEAD_LINK_PROMPT_EVENT, { detail: info }));
}
