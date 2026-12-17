/** 차단 목록이 바뀌었으니 미니앱 문지기가 다음 요청 때 바로 다시 읽게 하는 표시 (12/17) */
let dirty = false;
export function markBlockedDirty() {
  dirty = true;
}
export function takeBlockedDirty(): boolean {
  const was = dirty;
  dirty = false;
  return was;
}
