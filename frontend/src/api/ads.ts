import { API_BASE, apiClient, gateHeaders } from "./client";
import { getAdminAuthHeaders } from "../utils/adminAccess";

export type PublicBanner = {
  id: string;
  title: string;
  link: string | null;
  imageUrl: string;
  /** 영상 배너면 true (12/28) */
  isVideo?: boolean;
  /** 영상이 안 돌 때 대신 보여 줄 첫 장면 사진 (12/30) */
  posterUrl?: string | null;
  /** 한 바퀴에서 이 광고를 보여 주는 초 */
  seconds?: number;
};

export type AdminBanner = PublicBanner & {
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  /** home | category:all | category:<카테고리 이름> */
  placement: string;
  isActive: boolean;
  clicks: number;
  /** 받은 광고비(USDT)·받은 날 */
  paidUsdt: number | null;
  paidOn: string | null;
  /** 누적 노출 수 */
  impressions: number;
  /** 연결된 광고회원 */
  advertiserTelegramId: number | null;
  advertiserName: string | null;
  /** 마지막 노출일까지 남은 날 (끝없으면 null) */
  daysLeft: number | null;
  live: boolean;
  createdAt: string;
  /** 노출 초 · 자리(home|category) · 시간을 차지하는지(켜져 있고 안 끝남) */
  displaySeconds: number;
  slot: BannerSlot;
  holdsSeconds: boolean;
  /** 검색 결과 배너: 쉼표로 나눈 단어 (비우면 모든 검색) */
  keywords?: string;
};

export type BannerSlot = "home" | "category" | "favorites" | "search" | "stars";
export type BannerSlotInfo = {
  totalSeconds: number;
  pricePerSecond: number;
  usedSeconds: number;
};

/** 권장 배너 크기(픽셀). 서버 ad-banner.logic 과 같음 */
export const BANNER_SIZE = { width: 1200, height: 400, maxMb: 1, uploadMaxMb: 8, videoMaxMb: 80 };
export const BANNER_ROTATE_CHOICES = [1, 2, 3, 5, 7, 10];

/** 회원 화면 배너. 카테고리 화면은 { place: 'category', category } (그 카테고리 → 카테고리 메인 → 홈 순) */
export async function getBanners(
  opts: {
    place?: "home" | "category" | "favorites" | "search" | "stars";
    category?: string;
    q?: string;
  } = {},
): Promise<{ rotateSeconds: number; banners: PublicBanner[] }> {
  const params: Record<string, string> = {};
  if (opts.place === "category") {
    params.place = "category";
    if (opts.category) params.category = opts.category;
  }
  if (opts.place === "favorites") params.place = "favorites";
  // 별놀이 배너 (12/29)
  if (opts.place === "stars") params.place = "stars";
  if (opts.place === "search") {
    params.place = "search";
    if (opts.q) params.q = opts.q.slice(0, 60);
  }
  const { data } = await apiClient.get("/ads/banners", { params });
  return data;
}

/** 광고 자리 이름 */
export function bannerPlacementLabel(placement: string | undefined): string {
  if (!placement || placement === "home") return "홈";
  if (placement === "favorites") return "즐겨찾기";
  if (placement === "search") return "검색 결과";
  if (placement === "category:all") return "카테고리 메인";
  return `카테고리 · ${placement.slice("category:".length)}`;
}

/** 배너 클릭 기록. 이동을 막지 않게 기다리지 않는다 */
export function trackBannerClick(id: string): void {
  try {
    void fetch(`${API_BASE}/ads/banners/${encodeURIComponent(id)}/click`, {
      method: "POST",
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* 기록 실패는 무시 */
  }
}

export async function getAdminBanners(): Promise<{
  rotateSeconds: number;
  slots: Record<BannerSlot, BannerSlotInfo>;
  banners: AdminBanner[];
}> {
  const { data } = await apiClient.get("/admin/ad-banners", {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type BannerForm = {
  title?: string;
  link?: string;
  startsOn?: string;
  endsOn?: string;
  sortOrder?: number;
  placement?: string;
  isActive?: boolean;
  paidUsdt?: string;
  paidOn?: string;
  /** 광고회원 텔레그램 ID, 빈 문자열이면 연결 해제 */
  advertiserTelegramId?: string;
  /** 노출 초 (1~600) */
  displaySeconds?: number;
  /** 검색 결과 배너 단어 */
  keywords?: string;
  image?: File | null;
};

function toFormData(form: BannerForm): FormData {
  const data = new FormData();
  if (form.title !== undefined) data.append("title", form.title);
  if (form.link !== undefined) data.append("link", form.link);
  if (form.startsOn !== undefined) data.append("startsOn", form.startsOn);
  if (form.endsOn !== undefined) data.append("endsOn", form.endsOn);
  if (form.sortOrder !== undefined)
    data.append("sortOrder", String(form.sortOrder));
  if (form.isActive !== undefined)
    data.append("isActive", String(form.isActive));
  if (form.placement !== undefined) data.append("placement", form.placement);
  if (form.paidUsdt !== undefined) data.append("paidUsdt", form.paidUsdt);
  if (form.paidOn !== undefined) data.append("paidOn", form.paidOn);
  if (form.advertiserTelegramId !== undefined)
    data.append("advertiserTelegramId", form.advertiserTelegramId);
  if (form.displaySeconds !== undefined)
    data.append("displaySeconds", String(form.displaySeconds));
  if (form.keywords !== undefined) data.append("keywords", form.keywords);
  if (form.image) data.append("image", form.image);
  return data;
}

/** 기본 JSON 헤더를 쓰면 axios가 FormData를 JSON으로 바꿔 파일이 빠진다 → multipart로 명시. */
function multipartHeaders() {
  return { ...getAdminAuthHeaders(), "Content-Type": "multipart/form-data" };
}

export async function createAdminBanner(form: BannerForm): Promise<void> {
  await apiClient.post("/admin/ad-banners", toFormData(form), {
    headers: multipartHeaders(),
  });
}

export async function updateAdminBanner(
  id: string,
  form: BannerForm,
): Promise<void> {
  await apiClient.patch(`/admin/ad-banners/${id}`, toFormData(form), {
    headers: multipartHeaders(),
  });
}

export async function deleteAdminBanner(id: string): Promise<void> {
  await apiClient.delete(`/admin/ad-banners/${id}`, {
    headers: getAdminAuthHeaders(),
  });
}

/** 자리별 총 노출시간·1초당 한 달 단가 저장 */
export async function setBannerSlot(
  slot: BannerSlot,
  input: { totalSeconds?: number; pricePerSecond?: number },
): Promise<void> {
  await apiClient.put(
    "/admin/ad-banners/settings/slot",
    { slot, ...input },
    { headers: getAdminAuthHeaders() },
  );
}

/** 광고비 계산: 초 × 1초당 한 달 단가 × 개월 (기간이 없으면 1개월) */
export function bannerCost(
  seconds: number,
  pricePerSecond: number,
  startsAt: string | null,
  endsAt: string | null,
): { months: number; amount: number } {
  let months = 1;
  if (startsAt && endsAt) {
    const days =
      (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 86_400_000;
    if (days > 0) months = Math.round((days / 30) * 10) / 10;
  }
  return {
    months,
    amount: Math.round(seconds * pricePerSecond * months * 100) / 100,
  };
}

export async function setBannerRotateSeconds(seconds: number): Promise<number> {
  const { data } = await apiClient.put(
    "/admin/ad-banners/settings/rotate",
    { seconds },
    { headers: getAdminAuthHeaders() },
  );
  return data.rotateSeconds;
}

/** 광고 노출 기록: 같은 광고는 이 브라우저에서 하루 한 번만 센다 */
export function trackAdImpressions(
  kind: "banner" | "rank",
  ids: string[],
): void {
  const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  const fresh = ids.filter((id) => {
    const key = `tl-ad-seen:${kind}:${id}:${day}`;
    try {
      if (sessionStorage.getItem(key)) return false;
      sessionStorage.setItem(key, "1");
    } catch {
      /* 저장 못 하면 그냥 보낸다 */
    }
    return true;
  });
  if (fresh.length === 0) return;
  try {
    void fetch(`${API_BASE}/ads/impressions`, {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json", ...gateHeaders() },
      body: JSON.stringify(
        kind === "banner" ? { banners: fresh } : { rank: fresh },
      ),
    }).catch(() => undefined);
  } catch {
    /* 기록 실패는 무시 */
  }
}

export type AdDailyRow = { day: string; impressions: number; clicks: number };

export async function getAdDaily(
  kind: "banner" | "rank",
  id: string,
): Promise<AdDailyRow[]> {
  const { data } = await apiClient.get<AdDailyRow[]>(
    `/admin/ad-stats/${kind}/${id}`,
    {
      headers: getAdminAuthHeaders(),
    },
  );
  return data;
}

/** 홈 한 줄 광고 (한 번에 하나, 흐르는 글) */
export type PublicTextAd = {
  id: string;
  text: string;
  link: string | null;
  /** 글 색상 (12/31) — 없으면 흰색 */
  color?: string | null;
};

export async function getTextAd(): Promise<PublicTextAd | null> {
  const { data } = await apiClient.get<{ item: PublicTextAd | null }>(
    "/ads/text",
  );
  return data.item ?? null;
}

export function trackTextAdClick(id: string): void {
  try {
    void fetch(`${API_BASE}/ads/text/${encodeURIComponent(id)}/click`, {
      method: "POST",
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* 기록 실패는 무시 */
  }
}

export type AdminTextAd = {
  id: string;
  text: string;
  link: string | null;
  /** 글 색상 (12/31) — 없으면 흰색 */
  color?: string | null;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  isActive: boolean;
  clicks: number;
  paidUsdt: number | null;
  paidOn: string | null;
  live: boolean;
  daysLeft: number | null;
};

export type TextAdForm = {
  text?: string;
  link?: string;
  /** 글 색상 (12/31) */
  color?: string;
  startsOn?: string;
  endsOn?: string;
  sortOrder?: number;
  isActive?: boolean;
  paidUsdt?: string;
  paidOn?: string;
};

export async function getAdminTextAds(): Promise<AdminTextAd[]> {
  const { data } = await apiClient.get<AdminTextAd[]>("/admin/text-ads", {
    headers: getAdminAuthHeaders(),
  });
  return data;
}
export async function createAdminTextAd(form: TextAdForm): Promise<void> {
  await apiClient.post("/admin/text-ads", form, {
    headers: getAdminAuthHeaders(),
  });
}
export async function updateAdminTextAd(
  id: string,
  form: TextAdForm,
): Promise<void> {
  await apiClient.patch(`/admin/text-ads/${id}`, form, {
    headers: getAdminAuthHeaders(),
  });
}
export async function deleteAdminTextAd(id: string): Promise<void> {
  await apiClient.delete(`/admin/text-ads/${id}`, {
    headers: getAdminAuthHeaders(),
  });
}

/** 홈 피드 광고 (피드 글 사이, 12/16) */
export type FeedAdKind = "chips" | "card" | "banner";
export type FeedAdChip = { emoji: string; label: string; link: string | null };
export type PublicFeedAd = {
  id: string;
  kind: FeedAdKind;
  title: string;
  text: string | null;
  link: string | null;
  items: FeedAdChip[];
  imageUrl: string | null;
};

export async function getFeedAds(): Promise<{
  interval: number;
  items: PublicFeedAd[];
}> {
  const { data } = await apiClient.get<{
    interval: number;
    items: PublicFeedAd[];
  }>("/ads/feed");
  return { interval: data.interval || 5, items: data.items ?? [] };
}

export function trackFeedAdClick(id: string): void {
  try {
    void fetch(`${API_BASE}/ads/feed/${encodeURIComponent(id)}/click`, {
      method: "POST",
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    /* 기록 실패는 무시 */
  }
}

export type AdminFeedAd = PublicFeedAd & {
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
  isActive: boolean;
  clicks: number;
  paidUsdt: number | null;
  paidOn: string | null;
  live: boolean;
  daysLeft: number | null;
};

export type FeedAdForm = {
  kind?: FeedAdKind;
  title?: string;
  text?: string;
  link?: string;
  items?: FeedAdChip[];
  startsOn?: string;
  endsOn?: string;
  sortOrder?: number;
  isActive?: boolean;
  paidUsdt?: string;
  paidOn?: string;
  image?: File | null;
  removeImage?: boolean;
};

function feedAdFormData(form: FeedAdForm): FormData {
  const data = new FormData();
  (
    [
      "kind",
      "title",
      "text",
      "link",
      "startsOn",
      "endsOn",
      "paidUsdt",
      "paidOn",
    ] as const
  ).forEach((k) => {
    const v = form[k];
    if (v !== undefined) data.append(k, v);
  });
  if (form.items !== undefined)
    data.append("items", JSON.stringify(form.items));
  if (form.sortOrder !== undefined)
    data.append("sortOrder", String(form.sortOrder));
  if (form.isActive !== undefined)
    data.append("isActive", String(form.isActive));
  if (form.removeImage) data.append("removeImage", "true");
  if (form.image) data.append("image", form.image);
  return data;
}

export async function getAdminFeedAds(): Promise<{
  interval: number;
  items: AdminFeedAd[];
}> {
  const { data } = await apiClient.get<{
    interval: number;
    items: AdminFeedAd[];
  }>("/admin/feed-ads", {
    headers: getAdminAuthHeaders(),
  });
  return data;
}
export async function createAdminFeedAd(form: FeedAdForm): Promise<void> {
  await apiClient.post("/admin/feed-ads", feedAdFormData(form), {
    headers: multipartHeaders(),
  });
}
export async function updateAdminFeedAd(
  id: string,
  form: FeedAdForm,
): Promise<void> {
  await apiClient.patch(`/admin/feed-ads/${id}`, feedAdFormData(form), {
    headers: multipartHeaders(),
  });
}
export async function deleteAdminFeedAd(id: string): Promise<void> {
  await apiClient.delete(`/admin/feed-ads/${id}`, {
    headers: getAdminAuthHeaders(),
  });
}
export async function setFeedAdInterval(interval: number): Promise<number> {
  const { data } = await apiClient.put<{ interval: number }>(
    "/admin/feed-ads/settings/interval",
    { interval },
    { headers: getAdminAuthHeaders() },
  );
  return data.interval;
}

/** 우리 텔레링크 제휴문의 배너(@Kplay33 로 연결된 배너): 앱 안 제휴문의 화면으로 */
/** 우리 광고(제휴문의 연결)로 쓰는 링크 — 누르면 앱 안 제휴 문의 창 */
export const HOUSE_AD_LINK = "https://t.me/Kplay33";

export function isHouseAdBanner(link: string | null | undefined): boolean {
  return /t(elegram)?\.me\/kplay33\b/i.test(link ?? "");
}

export const AD_INQUIRY_PRODUCTS = [
  "홈 배너",
  "카테고리 배너",
  "카테고리 상위 노출",
  "한 줄 문구",
  "기타 제휴",
] as const;

/** 제휴문의 처리 상태 */
export const AD_INQUIRY_STATUSES = [
  { id: "new", label: "새 문의", tone: "bg-sky-100 text-sky-800" },
  { id: "contacted", label: "연락함", tone: "bg-indigo-100 text-indigo-800" },
  { id: "negotiating", label: "협의 중", tone: "bg-amber-100 text-amber-800" },
  {
    id: "contracted",
    label: "계약 완료",
    tone: "bg-emerald-100 text-emerald-800",
  },
  { id: "hold", label: "보류", tone: "bg-zinc-200 text-zinc-700" },
  { id: "closed", label: "종료", tone: "bg-rose-100 text-rose-800" },
] as const;
export type AdInquiryStatus = (typeof AD_INQUIRY_STATUSES)[number]["id"];

export async function submitAdInquiry(input: {
  products: string[];
  channelLink: string;
  contact: string;
  message: string;
}): Promise<void> {
  await apiClient.post("/ad-inquiries", input);
}

export type AdminAdInquiry = {
  id: string;
  telegramId: string;
  username: string | null;
  displayName: string | null;
  products: string[];
  channelLink: string | null;
  contact: string;
  message: string;
  status: AdInquiryStatus;
  adminMemo: string | null;
  createdAt: string;
};

export async function getAdminAdInquiries(): Promise<AdminAdInquiry[]> {
  const { data } = await apiClient.get<AdminAdInquiry[]>(
    "/admin/ad-inquiries",
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function updateAdminAdInquiry(
  id: string,
  body: { status?: AdInquiryStatus; memo?: string },
): Promise<void> {
  await apiClient.patch(`/admin/ad-inquiries/${id}`, body, {
    headers: getAdminAuthHeaders(),
  });
}

export async function deleteAdminAdInquiry(id: string): Promise<void> {
  await apiClient.delete(`/admin/ad-inquiries/${id}`, {
    headers: getAdminAuthHeaders(),
  });
}
