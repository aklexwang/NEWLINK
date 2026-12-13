/** t.me/s/<아이디>?after=0 의 첫 글: 글 번호가 아주 작으면(=첫 글이 남아 있음) 그 날짜가 개설일 */
export function firstPostCreatedOn(html: string): Date | null {
  const m = html.match(
    /data-post="[^"/]+\/(\d+)"[\s\S]*?<time[^>]*datetime="([^"]+)"/,
  );
  if (!m) return null;
  const id = Number(m[1]);
  if (!Number.isFinite(id) || id > 3) return null;
  const d = new Date(m[2]);
  return Number.isNaN(d.getTime()) ? null : d;
}
