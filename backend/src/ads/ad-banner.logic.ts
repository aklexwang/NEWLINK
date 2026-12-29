/** 배너 권장 크기·제한 */
export const BANNER_WIDTH = 1200;
export const BANNER_HEIGHT = 400;
export const BANNER_MAX_BYTES = 1024 * 1024;
/** 영상 배너로 저장하는 최대 크기 (12/28) */
export const BANNER_VIDEO_MAX_BYTES = 2 * 1024 * 1024;
/** 올릴 때 받아 주는 원본 크기 (움직이는 GIF·영상은 서버가 줄여 준다) */
export const BANNER_UPLOAD_MAX_BYTES = 80 * 1024 * 1024;
/** 그림만 올릴 때 받아 주는 원본 크기 */
export const BANNER_IMAGE_UPLOAD_MAX_BYTES = 8 * 1024 * 1024;
export const BANNER_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
] as const;

/** 넘김 간격(초) 고를 수 있는 값 */
export const BANNER_ROTATE_CHOICES = [1, 2, 3, 5, 7, 10] as const;
export const BANNER_ROTATE_DEFAULT = 3;
export const BANNER_ROTATE_KEY = 'banner_rotate_seconds';

export function parseRotateSeconds(raw: unknown): number {
  const n = Number(raw);
  return (BANNER_ROTATE_CHOICES as readonly number[]).includes(n)
    ? n
    : BANNER_ROTATE_DEFAULT;
}

/** 지금 보여 줄 배너인지: 켜져 있고, 시작일 이후, 종료일 이전 */
export function isBannerLive(
  banner: { isActive: boolean; startsAt: Date | null; endsAt: Date | null },
  now = new Date(),
): boolean {
  if (!banner.isActive) return false;
  const t = now.getTime();
  if (banner.startsAt && banner.startsAt.getTime() > t) return false;
  if (banner.endsAt && banner.endsAt.getTime() <= t) return false;
  return true;
}

/** 텔레그램 링크만 허용(t.me / telegram.me), https 로 맞춘다 */
export function normalizeBannerLink(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let text = raw.trim();
  if (!text) return null;
  if (text.startsWith('@')) text = `https://t.me/${text.slice(1)}`;
  if (!/^https?:\/\//i.test(text)) text = `https://${text}`;
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase();
    if (!['t.me', 'telegram.me', 'telegram.dog', 'www.t.me'].includes(host))
      return null;
    if (url.pathname.length <= 1) return null;
    return `https://t.me${url.pathname}${url.search}`;
  } catch {
    return null;
  }
}

/** 이미지 파일 앞부분으로 실제 종류 확인(확장자 위조 방지) */
export function sniffImageMime(
  data: Buffer,
): (typeof BANNER_MIMES)[number] | null {
  if (
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff
  )
    return 'image/jpeg';
  if (
    data.length >= 8 &&
    data
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString('ascii') === 'RIFF' &&
    data.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // GIF87a / GIF89a
  if (data.length >= 6 && data.subarray(0, 3).toString('ascii') === 'GIF') {
    const v = data.subarray(3, 6).toString('ascii');
    if (v === '87a' || v === '89a') return 'image/gif';
  }
  // mp4 / mov 계열: 앞쪽 박스에 ftyp (12/28 영상 배너)
  if (
    data.length >= 12 &&
    data.subarray(4, 8).toString('ascii') === 'ftyp' &&
    !/^qt  $/.test(data.subarray(8, 12).toString('ascii'))
  ) {
    return 'video/mp4';
  }
  return null;
}

/** "2026-11-30" → 그날 KST 시작(00:00) / 끝(다음날 00:00). 빈 값 → null */
export function kstDateBoundary(raw: unknown, end: boolean): Date | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.trim()))
    return null;
  const base = new Date(`${raw.trim()}T00:00:00+09:00`);
  if (!Number.isFinite(base.getTime())) return null;
  return end ? new Date(base.getTime() + 86_400_000) : base;
}

/** 배너 자리: 홈 / 카테고리 메인 / 카테고리별 */
export const BANNER_PLACEMENT_HOME = 'home';
export const BANNER_PLACEMENT_CATEGORY_MAIN = 'category:all';
/** 즐겨찾기 화면 맨 위 (12/16) */
export const BANNER_PLACEMENT_FAVORITES = 'favorites';
/** 홈 검색 결과 맨 위 (12/18) */
export const BANNER_PLACEMENT_SEARCH = 'search';
/** 별놀이 화면 맨 위 (12/29) */
export const BANNER_PLACEMENT_STARS = 'stars';

/** "마사지, 스파" → ['마사지','스파'] (소문자·공백 제거, 최대 20개) */
export function parseBannerKeywords(raw: unknown): string[] {
  if (typeof raw !== 'string') return [];
  return [
    ...new Set(
      raw
        .split(/[,\n]/)
        .map((w) => w.trim().toLowerCase().replace(/\s+/g, ''))
        .filter((w) => w.length >= 1 && w.length <= 30),
    ),
  ].slice(0, 20);
}

/** 검색 결과 배너 고르기: 검색어에 단어가 들어 있는 광고 먼저. 단어 없는 광고는 모든 검색에 */
export function pickSearchBanners<T extends { keywords?: string | null }>(
  live: T[],
  query: string | null | undefined,
): T[] {
  const q = (query ?? '').toLowerCase().replace(/\s+/g, '');
  const matched: T[] = [];
  const general: T[] = [];
  for (const b of live) {
    const words = parseBannerKeywords(b.keywords ?? '');
    if (words.length === 0) general.push(b);
    else if (q && words.some((w) => q.includes(w))) matched.push(b);
  }
  return matched.length > 0 ? matched : general;
}

export function normalizeBannerPlacement(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '')
    return BANNER_PLACEMENT_HOME;
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  if (
    v === BANNER_PLACEMENT_HOME ||
    v === BANNER_PLACEMENT_FAVORITES ||
    v === BANNER_PLACEMENT_SEARCH ||
    v === BANNER_PLACEMENT_STARS
  )
    return v;
  const m = /^category:(.{1,48})$/.exec(v);
  return m ? `category:${m[1].trim()}` : null;
}

/**
 * 카테고리 화면에 보일 배너 고르기.
 * 그 카테고리 광고 → 없으면 카테고리 메인 광고. (홈 광고는 3:1 이라 얇은 카테고리 자리에 맞지 않아 쓰지 않음)
 */
export function pickCategoryBanners<T extends { placement: string }>(
  live: T[],
  category: string | null | undefined,
): T[] {
  const cat = (category ?? '').trim();
  if (cat && cat !== 'all') {
    const own = live.filter((b) => b.placement === `category:${cat}`);
    if (own.length > 0) return own;
  }
  // 홈 광고(3:1)는 얇은 카테고리 자리에 맞지 않아 쓰지 않는다
  return live.filter((b) => b.placement === BANNER_PLACEMENT_CATEGORY_MAIN);
}

/**
 * 초 단위 판매: 자리(홈 배너 / 카테고리 배너)마다 한 바퀴 총 노출시간을 정하고,
 * 광고마다 몇 초씩 보여 줄지 판다. 팔린 초의 합이 한 바퀴 길이가 된다(남은 초는 버림).
 */
export type BannerSlot = 'home' | 'category' | 'favorites' | 'search' | 'stars';
export const BANNER_SLOTS: BannerSlot[] = [
  'home',
  'category',
  'favorites',
  'search',
  'stars',
];
export const BANNER_SLOT_TOTAL_DEFAULT = 60;
export const BANNER_SLOT_TOTAL_MAX = 3600;
export const BANNER_SECONDS_DEFAULT = 5;
export const BANNER_SECONDS_MAX = 600;

export function bannerSlotOf(placement: string | null | undefined): BannerSlot {
  const p = placement || BANNER_PLACEMENT_HOME;
  if (p === BANNER_PLACEMENT_HOME) return 'home';
  if (p === BANNER_PLACEMENT_FAVORITES) return 'favorites';
  if (p === BANNER_PLACEMENT_SEARCH) return 'search';
  if (p === BANNER_PLACEMENT_STARS) return 'stars';
  return 'category';
}

export function slotTotalKey(slot: BannerSlot) {
  return `banner_slot:${slot}:total`;
}
export function slotPriceKey(slot: BannerSlot) {
  return `banner_slot:${slot}:price`;
}

/** 광고 하나의 노출 초 (1~600 정수) */
export function parseBannerSeconds(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  const s = Math.round(n);
  return s >= 1 && s <= BANNER_SECONDS_MAX ? s : null;
}

/** 자리 한 바퀴 총 노출시간 (초) */
export function parseSlotTotal(raw: unknown): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 1 && n <= BANNER_SLOT_TOTAL_MAX
    ? n
    : BANNER_SLOT_TOTAL_DEFAULT;
}

/** 1초당 한 달 단가 (USDT, 0 이상) */
export function parseSlotPrice(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0;
}

/** 시간을 차지하는 광고: 켜져 있고 아직 끝나지 않은 것 (예약된 광고 포함) */
export function holdsSeconds(
  banner: { isActive: boolean; endsAt: Date | null },
  now = new Date(),
): boolean {
  return (
    banner.isActive &&
    (!banner.endsAt || banner.endsAt.getTime() > now.getTime())
  );
}

/** 자리에서 이미 팔린 초 합계 (excludeId 는 빼고) */
export function usedSlotSeconds(
  rows: {
    id: string;
    placement: string;
    isActive: boolean;
    endsAt: Date | null;
    displaySeconds: number;
  }[],
  slot: BannerSlot,
  now = new Date(),
  excludeId?: string,
): number {
  return rows
    .filter(
      (r) =>
        r.id !== excludeId &&
        bannerSlotOf(r.placement) === slot &&
        holdsSeconds(r, now),
    )
    .reduce((sum, r) => sum + (r.displaySeconds || 0), 0);
}
