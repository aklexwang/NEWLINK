import { apiClient } from './client';
import { getAdminAuthHeaders } from '../utils/adminAccess';

/**
 * 별 (12/28) — umbra 시험 주소에서만 서버가 응답한다.
 * 기존 회원 주소에서는 404 라 아래 함수들이 모두 조용히 실패한다 (화면에도 안 나옴).
 */
export interface StarMe {
  enabled: boolean;
  balance: number;
  gainedDaily: number;
  gainedSignup: number;
  gainedChannel: number;
  gotToday: boolean;
  nextResetAt: string;
  dailyStars: number;
  betMin: number;
  betMax: number;
  giftThreshold: number;
  canRequestGift: boolean;
  giftRequested: boolean;
}

export interface StarPrediction {
  id: string;
  question: string;
  /** 보기 (2~6개) */
  options: string[];
  /** 보기별로 걸린 별 */
  totals: number[];
  closesAt: string;
  status: 'open' | 'settled' | 'void';
  closed: boolean;
  /** 정답 보기 번호 */
  answer: number | null;
  /** 폴리마켓에서 받아 둔 정답 보기 번호 (12/31, 어드민 목록에만) */
  sourceAnswer?: number | null;
  myBet: { side: number; amount: number; payout: number | null } | null;
}

export interface StarBetRow {
  telegramId: number;
  name: string | null;
  username: string | null;
  joinedAt: string | null;
  isRegistered: boolean;
  side: number;
  amount: number;
  payout: number | null;
  balanceNow: number;
  at: string;
}

export interface StarBetList {
  question: string;
  options: string[];
  answer: number | null;
  status: string;
  items: StarBetRow[];
}

export interface StarLedgerRow {
  id: string;
  delta: number;
  reason: 'daily' | 'signup' | 'admin' | 'bet' | 'win' | 'refund';
  memo: string | null;
  at: string;
}

export async function checkInStars(): Promise<StarMe | null> {
  try {
    const { data } = await apiClient.post<StarMe>('/stars/check-in');
    return data;
  } catch {
    return null;
  }
}

export async function getMyStars(): Promise<StarMe | null> {
  try {
    const { data } = await apiClient.get<StarMe>('/stars/me');
    return data;
  } catch {
    return null;
  }
}

export async function getStarHistory(): Promise<StarLedgerRow[]> {
  try {
    const { data } = await apiClient.get<StarLedgerRow[]>('/stars/history');
    return data;
  } catch {
    return [];
  }
}

export async function listStarPredictions(): Promise<StarPrediction[]> {
  const { data } = await apiClient.get<{ items: StarPrediction[] }>('/stars/predictions');
  return data.items;
}

export async function betStars(id: string, side: number, amount: number) {
  const { data } = await apiClient.post<StarMe>(`/stars/predictions/${id}/bet`, {
    side,
    amount,
  });
  return data;
}

export async function requestStarGift() {
  const { data } = await apiClient.post<StarMe>('/stars/gift-request');
  return data;
}

// ---------- 어드민 ----------

export interface StarSettings {
  enabled: boolean;
  resetHour: number;
  dailyStars: number;
  signupStars: number;
  channelJoinStars: number;
  betMin: number;
  betMax: number;
  giftThreshold: number;
}

/** 정산 봇 준비 상태 (12/31) */
export type SettleBotStatus = { ready: boolean; reason: string | null };

/** 회수한 달 (12/31) */
export type StarCollectedRow = {
  id: string;
  question: string;
  answer: string | null;
  /** 우리가 회수한 달 */
  collected: number;
  /** 우리가 보탠 달 */
  paid: number;
  at: string | null;
};

export type StarLedger = {
  items: StarCollectedRow[];
  collected: number;
  paid: number;
  net: number;
};

export async function listCollected() {
  const { data } = await apiClient.get<StarLedger>('/admin/stars/collected', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getSettleBotStatus() {
  const { data } = await apiClient.get<SettleBotStatus>('/admin/stars/settle-bot', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getStarSettings() {
  const { data } = await apiClient.get<StarSettings>('/admin/stars/settings', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function saveStarSettings(patch: Partial<StarSettings>) {
  const { data } = await apiClient.patch<StarSettings>('/admin/stars/settings', patch, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export interface StarMemberRow {
  telegramId: number;
  name: string | null;
  username: string | null;
  balance: number;
  lastDailyDay: string | null;
}

export async function listStarMembers(q?: string) {
  const { data } = await apiClient.get<{ items: StarMemberRow[] }>('/admin/stars/members', {
    params: q ? { q } : undefined,
    headers: getAdminAuthHeaders(),
  });
  return data.items;
}

export async function grantStars(telegramId: string | number, amount: number, memo?: string) {
  const { data } = await apiClient.post<{ ok: boolean; balance: number }>(
    '/admin/stars/grant',
    { telegramId, amount, memo },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function listAdminPredictions() {
  const { data } = await apiClient.get<{ items: StarPrediction[] }>('/admin/stars/predictions', {
    headers: getAdminAuthHeaders(),
  });
  return data.items;
}

export async function createPrediction(body: {
  question: string;
  options: string[];
  closesAt: string;
}) {
  const { data } = await apiClient.post('/admin/stars/predictions', body, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function settlePrediction(id: string, answer: number) {
  const { data } = await apiClient.post(
    `/admin/stars/predictions/${id}/settle`,
    { answer },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function voidPrediction(id: string) {
  const { data } = await apiClient.post(
    `/admin/stars/predictions/${id}/void`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function deletePrediction(id: string) {
  await apiClient.delete(`/admin/stars/predictions/${id}`, {
    headers: getAdminAuthHeaders(),
  });
}

export async function listPredictionBets(id: string) {
  const { data } = await apiClient.get<StarBetList>(`/admin/stars/predictions/${id}/bets`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

// 가져온 예감 거리 (12/30)
export interface StarDraftRow {
  id: string;
  source: string;
  sourceId: string;
  link: string;
  /** 한글(자동 번역). 번역이 안 됐으면 원문 */
  question: string;
  questionEn: string;
  translated: boolean;
  options: string[];
  prices: number[];
  closesAt: string | null;
  status: 'new' | 'used' | 'hidden';
  predictionId: string | null;
  resolvedIndex: number | null;
  resolvedAt: string | null;
}

export async function listStarDrafts(status: 'new' | 'used' | 'all' = 'new') {
  const { data } = await apiClient.get<{ items: StarDraftRow[] }>('/admin/stars/drafts', {
    params: { status },
    headers: getAdminAuthHeaders(),
  });
  return data.items;
}

export async function refreshStarDrafts() {
  const { data } = await apiClient.post<{ added: number; updated: number; total: number }>(
    '/admin/stars/drafts/refresh',
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function publishStarDraft(
  id: string,
  body: { question: string; options: string[]; closesAt: string },
) {
  const { data } = await apiClient.post(`/admin/stars/drafts/${id}/publish`, body, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function hideStarDraft(id: string) {
  await apiClient.post(`/admin/stars/drafts/${id}/hide`, {}, { headers: getAdminAuthHeaders() });
}

export interface StarGiftRow {
  id: string;
  telegramId: number;
  name: string | null;
  username: string | null;
  starsAtRequest: number;
  balanceNow: number;
  status: 'pending' | 'done' | 'rejected';
  memo: string | null;
  at: string;
  handledAt: string | null;
}

export async function listGiftRequests(status: 'pending' | 'all' = 'pending') {
  const { data } = await apiClient.get<{ items: StarGiftRow[] }>('/admin/stars/gift-requests', {
    params: { status },
    headers: getAdminAuthHeaders(),
  });
  return data.items;
}

export async function handleGiftRequest(id: string, action: 'done' | 'reject', memo?: string) {
  await apiClient.post(
    `/admin/stars/gift-requests/${id}/${action === 'done' ? 'done' : 'reject'}`,
    { memo },
    { headers: getAdminAuthHeaders() },
  );
}
