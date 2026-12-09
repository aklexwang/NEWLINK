/** 글 검색 도우미 (테스트하기 쉽게 따로) */

export function normalizePostQuery(raw: string): string {
  return (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
}

export function postQueryLength(q: string): number {
  return [...q.replace(/\s/g, '')].length;
}

/** LIKE 특수문자 이스케이프 */
/** LIKE 특수문자 이스케이프 */
export function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

/** 검색어 주변 글만 잘라 보여준다 (앞 40자 · 뒤 120자) */
export function makeSnippet(text: string, q: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  const i = flat.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return flat.slice(0, 160);
  const start = Math.max(0, i - 40);
  const end = Math.min(flat.length, i + q.length + 120);
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`;
}
