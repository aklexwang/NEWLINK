/**
 * 수상한 방문자 요청 기록 (12/16): 어드민이 지정한 텔레그램 ID 의 요청만 최근 1000건 메모리에 남긴다.
 * (무엇을 하는지 보려고 — 주소·시각·IP·브라우저·로그인 정보 발급 시각. 서버가 다시 켜지면 비워짐)
 */
export type WatchedRequest = {
  at: string;
  method: string;
  path: string;
  ip: string;
  ua: string;
  /** 텔레그램이 로그인 정보를 만든 시각 (오래된 것을 돌려쓰는지) */
  authDate: string | null;
};

const MAX = 1000;
const logs = new Map<number, WatchedRequest[]>();
export const watchedIds = new Set<number>([8838428032]);

export function noteWatched(id: number, r: WatchedRequest) {
  if (!watchedIds.has(id)) return;
  const list = logs.get(id) ?? [];
  list.push(r);
  if (list.length > MAX) list.splice(0, list.length - MAX);
  logs.set(id, list);
}

export function watchedLog(id: number): WatchedRequest[] {
  return [...(logs.get(id) ?? [])].reverse();
}

export function setWatched(id: number, on: boolean) {
  if (on) watchedIds.add(id);
  else {
    watchedIds.delete(id);
    logs.delete(id);
  }
  return [...watchedIds];
}
