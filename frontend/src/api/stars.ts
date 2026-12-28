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
  optionA: string;
  optionB: string;
  closesAt: string;
  status: 'open' | 'settled' | 'void';
  closed: boolean;
  answer: 'a' | 'b' | null;
  totalA: number;
  totalB: number;
  myBet: { side: 'a' | 'b'; amount: number; payout: number | null } | null;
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

export async function betStars(id: string, side: 'a' | 'b', amount: number) {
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
  betMin: number;
  betMax: number;
  giftThreshold: number;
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

export async function grantStars(telegramId: number, amount: number, memo?: string) {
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
  optionA: string;
  optionB: string;
  closesAt: string;
}) {
  const { data } = await apiClient.post('/admin/stars/predictions', body, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function settlePrediction(id: string, answer: 'a' | 'b') {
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
