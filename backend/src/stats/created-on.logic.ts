/**
 * t.me/<아이디>/1?embed=1 (채널의 1번 글): 남아 있으면 그 날짜가 개설일.
 * 1번 글이 지워졌으면 텔레그램이 오류 상자를 주므로 모름(null).
 */
export function firstPostCreatedOn(html: string): Date | null {
  if (/tgme_widget_message_error/.test(html)) return null;
  const m = html.match(/<time[^>]*datetime="([^"]+)"/);
  if (!m) return null;
  const d = new Date(m[1]);
  return Number.isNaN(d.getTime()) ? null : d;
}
