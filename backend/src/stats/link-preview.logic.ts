import { load } from 'cheerio';
import { isIP } from 'net';

/** 글 속 링크의 미리보기 카드 (텔레그램 앱처럼 기사 사진·제목) */
export type LinkPreview = {
  url: string;
  image: string;
  /** 대표 사진 없으면 '' */
  title: string | null;
  description?: string | null;
  site: string;
};

/** 글에서 첫 번째 http(s) 링크 (t.me 링크는 빼고) */
export function firstExternalUrl(
  text: string | null | undefined,
): string | null {
  const re = /https?:\/\/[^\s<>"'）)\]]+/gi;
  for (const m of (text ?? '').matchAll(re)) {
    const raw = m[0].replace(/[.,!?…]+$/, '');
    try {
      const u = new URL(raw);
      if (!/^https?:$/.test(u.protocol)) continue;
      if (/(^|\.)(t\.me|telegram\.me|telegram\.org)$/i.test(u.hostname))
        continue;
      return u.toString();
    } catch {
      continue;
    }
  }
  return null;
}

/** 내부망·자기 자신 주소인지 (서버가 대신 열면 안 되는 곳) */
export function isPrivateAddress(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (v === 6) {
    const x = ip.toLowerCase();
    if (x === '::1' || x === '::') return true;
    if (x.startsWith('fc') || x.startsWith('fd') || x.startsWith('fe80'))
      return true;
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return false;
  }
  return true;
}

/** 기사 HTML → 대표 사진·제목 (og:image / twitter:image) */
export function parseLinkPreviewHtml(
  html: string,
  pageUrl: string,
): LinkPreview | null {
  const $ = load(html);
  const meta = (...names: string[]) => {
    for (const n of names) {
      const v =
        $(`meta[property="${n}"]`).attr('content') ??
        $(`meta[name="${n}"]`).attr('content');
      if (v && v.trim()) return v.trim();
    }
    return null;
  };
  const rawImage = meta(
    'og:image',
    'og:image:url',
    'og:image:secure_url',
    'twitter:image',
    'twitter:image:src',
  );
  // 대표 사진이 없는 글(클리앙 등)은 제목·요약만 있는 카드 (텔레그램 앱과 같게)
  let image = '';
  if (rawImage) {
    try {
      const u = new URL(rawImage, pageUrl);
      if (u.protocol === 'http:') u.protocol = 'https:';
      if (u.protocol === 'https:') image = u.toString();
    } catch {
      image = '';
    }
  }
  const title =
    (meta('og:title', 'twitter:title') ?? $('title').first().text() ?? '')
      .trim()
      .slice(0, 200) || null;
  const description =
    (meta('og:description', 'twitter:description', 'description') ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 300) || null;
  if (!image && !title) return null;
  let site: string;
  try {
    site =
      meta('og:site_name') ?? new URL(pageUrl).hostname.replace(/^www\./, '');
  } catch {
    site = '';
  }
  return {
    url: pageUrl,
    image,
    title,
    description,
    site: site.slice(0, 60),
  };
}
