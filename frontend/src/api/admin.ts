import { apiClient } from './client';
import type { CategoryItem } from '../types/categoryItem';
import type { ChannelPreview, PendingChannel } from '../types/channel';
import type { Channel } from '../types/channel';
import type { AdminUser } from '../types/user';
import { getAdminAuthHeaders } from '../utils/adminAccess';


/** 미니앱 방문자(비회원 포함) 최근 300명 */
export async function getAdminVisitors() {
  const { data } = await apiClient.get('/admin/users/visitors', { headers: getAdminAuthHeaders() });
  return data as {
    total: number;
    last7d: number;
    today: number;
    /** 오늘 접속 중 회원 / 비회원 (12/21) */
    todayMembers?: number;
    todayGuests?: number;
    items: Array<{
      telegramId: number;
      firstName: string | null;
      username: string | null;
      languageCode: string | null;
      isPremium: boolean;
      firstSeenAt: string;
      lastSeenAt: string;
      visitDays: number;
      isMember: boolean;
      isAdvertiser: boolean;
      isBlocked: boolean;
    }>;
  };
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  const { data } = await apiClient.get<AdminUser[]>('/admin/users', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function deleteAdminUser(telegramId: number) {
  const { data } = await apiClient.delete<{ ok: boolean; telegramId: number }>(
    `/admin/users/${telegramId}`,
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export type MemberActivityProfile = {
  total: number;
  firstAt: string | null;
  lastAt: string | null;
  categories: Array<{ name: string; share: number; score: number }>;
  keywords: Array<{ keyword: string; count: number }>;
  topRooms: Array<{ channelId: string; title: string; category: string; opens: number; views: number }>;
  hours: number[];
  privateShare: number;
  labels: string[];
  summary: string;
};

export type MemberActivityItem = {
  kind: 'search' | 'open' | 'view' | 'favorite' | 'category';
  at: string;
  keyword: string | null;
  category: string | null;
  channelId: string | null;
  title: string | null;
  link: string | null;
};

/** 회원 성향·활동 (최근 90일) */
export async function getAdminUserActivity(telegramId: number) {
  const { data } = await apiClient.get<{ profile: MemberActivityProfile | null; recent: MemberActivityItem[] }>(
    `/admin/users/${telegramId}/activity`,
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function getAdminUserAiSummary(telegramId: number) {
  const { data } = await apiClient.post<{ summary: string | null; reason?: string }>(
    `/admin/users/${telegramId}/activity/ai-summary`,
    {},
    { headers: getAdminAuthHeaders(), timeout: 60_000 },
  );
  return data;
}

export async function setAdminUserAdvertiser(telegramId: number, isAdvertiser: boolean) {
  const { data } = await apiClient.patch<{ ok: boolean; telegramId: number; isAdvertiser: boolean }>(
    `/admin/users/${telegramId}/advertiser`,
    { isAdvertiser },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function setAdminUserBlocked(telegramId: number, isBlocked: boolean) {
  const { data } = await apiClient.patch<{ ok: boolean; telegramId: number; isBlocked: boolean }>(
    `/admin/users/${telegramId}/block`,
    { isBlocked },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function importChannelAvatarFromTelegram(id: string): Promise<{
  avatarUrl: string | null;
  avatarApproved: boolean;
}> {
  const { data } = await apiClient.post<{ avatarUrl: string | null; avatarApproved: boolean }>(
    `/admin/channels/${id}/import-avatar`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function getChannelPreview(id: string): Promise<ChannelPreview> {
  const { data } = await apiClient.get<ChannelPreview>(`/admin/channels/${id}/preview`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}
export async function getPendingChannels(): Promise<PendingChannel[]> {
  const { data } = await apiClient.get<PendingChannel[]>('/admin/channels/pending', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getPendingChannelCount(): Promise<number> {
  const { data } = await apiClient.get<{ count: number }>('/admin/channels/pending-count', {
    headers: getAdminAuthHeaders(),
  });
  return data.count;
}

export interface AdminChannelListResponse {
  items: PendingChannel[];
  total: number;
  page: number;
  pageSize: number;
  categoryCounts?: Record<string, number>;
}

export interface AdminDashboard {
  channelCount: number;
  groupCount: number;
  memberVisible: number;
  memberHidden: number;
  /** 마약(어드민 전용) 카테고리 방 수 — 노출·숨김 어디에도 안 섞음 */
  memberAdminOnly?: number;
  /** 노출 조건은 통과했지만 같은 링크의 대표가 따로 있어 회원 화면에서 빠지는 수 */
  memberDuplicateExcess: number;
  /** 노출 중 성인 카테고리 안에서만 보이는 수 */
  memberAdultOnly?: number;
  /** 회원 화면 "전체" 숫자와 같은 값 (= 노출 - 중복) */
  memberListTotal: number;
  hiddenReasons: Record<string, number>;
  registered: {
    today: { auto: number; admin: number; report: number; total: number };
    last7d: { auto: number; admin: number; report: number; total: number };
  };
  /** 등록 경로별 공개 채널 / 비공개 채널 / 그룹 수 */
  registeredKinds?: Record<
    'today' | 'last7d',
    Record<'auto' | 'admin' | 'report', { channelPublic: number; channelPrivate: number; group: number }>
  >;
  /** 비공개(초대 링크) 방 수와 검사 대기 중인 초대 링크 수 */
  privateRooms?: { channel: number; group: number; queuedInvites: number };
  /** 비공개 입장요청 분류: 입장됨/대기/미입장/확인 전 */
  privateJoin?: { total: number; joined: number; pending: number; notJoined: number; unchecked: number };
  /** 링크 등록(어드민)으로 넣은 방과 그중 회원 화면 노출 수 */
  adminRegistered?: {
    today: { total: number; visible: number; hidden: number };
    last7d: { total: number; visible: number; hidden: number };
  };
  pendingCount: number;
  collectStatus: Record<string, number>;
  language: { ko: number; foreign: number; unknown: number };
  categories: Array<{ name: string; count: number }>;
  lastCollectRun: {
    mode: string;
    startedAt: string;
    finishedAt: string | null;
    processed: number;
    total: number;
    remaining?: number;
    status: string;
    /** 이번 수집에서 실제로 성공한 채널 수 / 실패 수 */
    succeeded?: number | null;
    failed?: number | null;
  } | null;
}

export async function getAdminDashboard(): Promise<AdminDashboard> {
  const { data } = await apiClient.get<AdminDashboard>('/admin/dashboard', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type AdminStatsRunKind = 'running' | 'completed' | 'budget' | 'interrupted';

export interface AdminStatsRun {
  id: string;
  mode: string;
  kind: AdminStatsRunKind;
  status: AdminStatsRunKind;
  processed: number;
  total: number;
  remaining: number;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number;
  durationLabel: string;
  endedReason: string | null;
  budgetNote: string | null;
}

export interface AdminSpeedReport {
  since: string;
  slowThresholdMs: number;
  totalRequests: number;
  slowRequests: number;
  slow: { route: string; count: number; slowCount: number; avgMs: number; p95Ms: number; maxMs: number; lastSlowAt: string | null }[];
}

type RumSummary = {
  n: number;
  p50: number | null;
  p90: number | null;
  over3s: number;
  byDevice: Record<string, { n: number; p50: number | null; p90: number | null }>;
};
export interface AdminRumReport {
  since: string;
  feedReady: RumSummary;
  tgOpen: RumSummary & { timeouts: number };
  errors: { message: string; count: number; lastAt: string; path: string; device: string }[];
}

export interface AdminStatsOps {
  speed?: AdminSpeedReport;
  rum?: AdminRumReport;
  mtproto: {
    enabled: boolean;
    requestsToday: number;
    resolvesToday: number;
    resolveDailyLimit: number;
    searchesToday: number;
    searchDailyLimit: number;
    /** 비공개 채널 자동 가입 (예전 서버면 없음) */
    invitesToday?: number;
    inviteDailyLimit?: number;
    joinsToday?: number;
    joinOutcomes?: Record<string, number>;
    dailyLimit?: number;
    specialReserve?: number;
    joinDailyLimit?: number;
    joinedTotal?: number;
    joinTotalMax?: number;
    lastError: string | null;
    countersFromMemory: boolean;
    floodWait: {
      startedAt: string | null;
      until: string | null;
      seconds: number | null;
    };
  };
  budgets: {
    lightMin: number;
    fullMin: number;
    discoveryMin: number;
    verifyRecheckMin: number;
  };
  discovery: { today: number; dailyMax: number };
  categoryAi: {
    configured: boolean;
    provider: string | null;
    model: string | null;
    today: number;
    dailyMax: number;
    stopped: boolean;
    stopReason: string | null;
  };
  /** t.me 전역 게이트 (오늘 429 수는 DB 에 저장되어 재시작해도 이어짐) */
  collectGate: {
    collectLimit: number;
    collectMax: number;
    gapMs: number;
    coolingRemainingMs: number;
    lockedToday: boolean;
    today: { ymd: string; tme429: number; bot429: number };
    active: { collect: number; preview: number; inspect: number };
    totalMax: number;
    run: AdminCollectGateRun | null;
    lastRun: AdminCollectGateRun | null;
  };
  /** 수집 큐 현황 (next_collect_at 기준) */
  queue: AdminCollectQueue;
  /** 미니앱 전용 문지기 상태 (예전 서버면 없음) */
  miniAppGate?: {
    mode: 'off' | 'watch' | 'block';
    since: string;
    signed: number;
    admin: number;
    unsigned: number;
    blocked: number;
    rateLimited: number;
    unsignedSamples?: Array<{ at: string; path: string; client: string }>;
  };
  /** 서버 설정 점검 경고 (예전 서버면 없음) */
  configWarnings?: Array<{ level: 'error' | 'warn'; text: string }>;
  /** 수집 실패 상태인 방의 이유별 수 (예전 서버면 없음) */
  failures?: {
    total: number;
    reasons: Array<{ reason: string; count: number; repeated: number }>;
  };
  /** 웹 미리보기 막힌 채널: 수집 계정 차례 대기 / 수집 계정으로 읽는 중 */
  previewBlocked?: { waiting: number; handled: number };
  running: boolean;
}

export type AdminCollectBand = 'hot' | 'normal' | 'quiet' | 'dormant';

export interface AdminCollectBandSummary {
  /** 이 구간의 채널 수 */
  count: number;
  /** 지금 수집 시각이 지난(밀린) 채널 수 */
  overdue: number;
  /** 지금부터 24시간 안에 수집될 것으로 예상되는 횟수 */
  expected24h: number;
}

export interface AdminCollectQueue {
  total: number;
  overdue: number;
  expected24h: number;
  bands: Record<AdminCollectBand, AdminCollectBandSummary>;
}

export interface AdminCollectGateRun {
  mode: string;
  startedAt: string;
  finishedAt: string | null;
  peakCollectInflight: number;
  tme429: number;
  bot429: number;
  cooldownMs: number;
  timeoutBackoffs: number;
}

export async function getAdminStatsRuns(limit = 30): Promise<AdminStatsRun[]> {
  const { data } = await apiClient.get<AdminStatsRun[]>('/admin/stats/runs', {
    params: { limit },
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getAdminStatsOps(): Promise<AdminStatsOps> {
  const { data } = await apiClient.get<AdminStatsOps>('/admin/stats/ops', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function startAdminLightCollect(): Promise<{
  started: boolean;
  runId: string | null;
  mode: string;
}> {
  const { data } = await apiClient.post(
    '/admin/stats/run',
    {},
    {
      params: { mode: 'light' },
      headers: getAdminAuthHeaders(),
    },
  );
  return data;
}

export async function getAdminChannels(params?: {
  status?: string;
  q?: string;
  category?: string;
  linkType?: 'channel' | 'group';
  collectStatus?: string;
  visibility?: 'visible' | 'hidden';
  autoRegistered?: string;
  language?: string;
  source?: string;
  memberPage?: string;
  hideReason?: string;
  createdFrom?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
  promoted?: string;
}): Promise<AdminChannelListResponse> {
  const { data } = await apiClient.get<AdminChannelListResponse>('/admin/channels/all', {
    headers: getAdminAuthHeaders(),
    params,
  });
  return data;
}

export async function getAdminPromotedChannelsPaged(q?: string): Promise<Channel[]> {
  const pageSize = 200;
  const items: Channel[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (items.length < total) {
    const result = await getAdminChannels({
      promoted: '1',
      q: q || undefined,
      sort: 'promo_order',
      page,
      pageSize,
    });
    total = result.total;
    items.push(...result.items);
    if (result.items.length < pageSize) break;
    page += 1;
  }
  return items;
}

export interface AdminChannelLookup {
  link: string;
  title: string;
  description: string;
  avatarUrl: string | null;
  memberCount: number | null;
  linkType: 'channel' | 'group' | null;
  language: string | null;
  result: AdminInspectItemResult;
  resultCaption: string;
  alreadyRegistered: boolean;
  /** 키워드 분류 추천 카테고리(확신이 낮으면 분류대기) */
  suggestedCategory?: string;
  existingChannelId: string | null;
  existingStatus: string | null;
  memberPageVisible: boolean | null;
  memberPageReason: string | null;
}

export async function lookupAdminChannel(link: string): Promise<AdminChannelLookup> {
  const { data } = await apiClient.get<AdminChannelLookup>('/admin/channels/lookup', {
    headers: getAdminAuthHeaders(),
    params: { link },
  });
  return data;
}

export async function registerAdminChannel(payload: {
  title: string;
  link: string;
  linkType?: 'channel' | 'group';
  category: string;
  description?: string;
  isPromoted?: boolean;
  /** 거절된 같은 링크 행이 있을 때, 새로 만들지 않고 그 행을 다시 활성화 */
  reactivateRejected?: boolean;
}): Promise<Channel> {
  const { data } = await apiClient.post<Channel>('/admin/channels/register', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type AdminInspectItemResult =
  | 'ok'
  | 'already_registered'
  | 'not_korean'
  | 'language_unknown'
  | 'too_small'
  | 'not_found'
  | 'invite_or_private'
  | 'invalid_format';

export type AdminInspectJobStatus = 'queued' | 'running' | 'completed' | 'interrupted';

export interface AdminInspectItemView {
  id: string;
  lineNo: number;
  rawInput: string;
  link: string | null;
  username: string | null;
  result: AdminInspectItemResult | null;
  title: string | null;
  memberCount: number | null;
  linkType: string | null;
  language: string | null;
  registeredChannelId: string | null;
  registeredThisJob?: boolean;
  memberPageVisible?: boolean | null;
  memberPageReason?: string | null;
  resultCaption?: string;
}

export interface AdminInspectJobView {
  id: string;
  status: AdminInspectJobStatus;
  processed: number;
  total: number;
  endedReason: string | null;
  category: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  items: AdminInspectItemView[];
}

export async function startAdminLinkInspect(payload: {
  text: string;
  category?: string;
}): Promise<{ jobId: string }> {
  const { data } = await apiClient.post<{ jobId: string }>('/admin/links/inspect', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getAdminLinkInspectJob(jobId: string): Promise<AdminInspectJobView> {
  const { data } = await apiClient.get<AdminInspectJobView>(`/admin/links/inspect/${jobId}`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

/** 등록을 마친 확인 목록 지우기 (등록된 채널은 그대로) */
export async function clearAdminLinkInspect(jobId: string): Promise<void> {
  await apiClient.delete(`/admin/links/inspect/${jobId}`, {
    headers: getAdminAuthHeaders(),
  });
}

export async function getLatestAdminLinkInspect(): Promise<AdminInspectJobView | null> {
  const { data } = await apiClient.get<AdminInspectJobView | null>('/admin/links/inspect/latest', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function resumeAdminLinkInspect(jobId: string): Promise<{ jobId: string }> {
  const { data } = await apiClient.post<{ jobId: string }>(
    `/admin/links/inspect/${jobId}/resume`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function registerAdminInspectMany(payload: {
  ids: string[];
  category?: string;
}): Promise<{ results: Array<{ id: string; ok: boolean; message?: string }> }> {
  const { data } = await apiClient.post<{
    results: Array<{ id: string; ok: boolean; message?: string }>;
  }>('/admin/links/register-many', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getPromotedChannels(q?: string): Promise<Channel[]> {
  const { data } = await apiClient.get<Channel[]>('/admin/promotions', {
    headers: getAdminAuthHeaders(),
    params: q ? { q } : undefined,
  });
  return data;
}

export async function updatePromotionOrder(ids: string[]): Promise<void> {
  await apiClient.patch('/admin/promotions/order', { ids }, { headers: getAdminAuthHeaders() });
}

export async function updateAdminChannel(
  id: string,
  payload: Partial<{
    title: string;
    category: string;
    linkType: 'channel' | 'group';
    status: string;
    isPromoted: boolean;
    promotedUntil: string | null;
    promotionClientTelegramId?: number | null;
    promotionClientName?: string | null;
    promotionTonAmount?: number | null;
    avatarUrl?: string | null;
    avatarApproved?: boolean;
    language?: 'ko' | 'foreign' | 'unknown';
    languageLocked?: boolean;
    titleLocked?: boolean;
    link?: string;
    isVisible?: boolean;
    categoryLocked?: boolean;
    illegalCleared?: boolean;
    impersonation?: boolean;
    savePhotos?: boolean;
  }>,
) {
  const { data } = await apiClient.patch(`/admin/channels/${id}`, payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function setAdminChannelsVisibility(
  ids: string[],
  isVisible: boolean,
): Promise<{ ok: boolean; updated: number; stillHidden?: Array<{ id: string; title: string; reason: string }> }> {
  const { data } = await apiClient.post<{ ok: boolean; updated: number; stillHidden?: Array<{ id: string; title: string; reason: string }> }>(
    '/admin/channels/visibility',
    { ids, isVisible },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function setAdminChannelsCategory(
  ids: string[],
  category: string,
): Promise<{ ok: boolean; updated: number }> {
  const { data } = await apiClient.post<{ ok: boolean; updated: number }>(
    '/admin/channels/category',
    { ids, category },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function collectAdminChannel(id: string): Promise<PendingChannel> {
  const { data } = await apiClient.post<PendingChannel>(
    `/admin/channels/${id}/collect`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function collectAdminChannels(
  ids: string[],
): Promise<{ results: Array<{ id: string; ok: boolean; message?: string }> }> {
  const { data } = await apiClient.post<{
    results: Array<{ id: string; ok: boolean; message?: string }>;
  }>('/admin/channels/collect', { ids }, { headers: getAdminAuthHeaders() });
  return data;
}

export type JoinRequestStatus = 'none' | 'pending' | 'approved' | 'unanswered';

export interface JoinRequestChannel {
  id: string;
  title: string;
  link: string;
  category: string | null;
  memberCount: number | null;
  joinRequestedAt: string | null;
  joinRequestStatus: JoinRequestStatus;
  /** 어느 수집 계정으로 요청했는지(@username 또는 '계정 N') */
  joinRequestAccount: string | null;
}

export interface JoinBudget {
  today: number;
  limit: number;
  auto: boolean;
}

/** 앱에서 직접 입장 요청한 방 → "요청함" 표시(서버는 텔레그램에 아무것도 안 보냄) */
export async function markAdminJoinRequested(
  id: string,
): Promise<{ ok: boolean; outcome: string }> {
  const { data } = await apiClient.post<{ ok: boolean; outcome: string }>(
    `/admin/channels/${id}/join-mark`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

/** "요청함" 표시 취소 */
export async function unmarkAdminJoinRequested(
  id: string,
): Promise<{ ok: boolean; outcome: string }> {
  const { data } = await apiClient.post<{ ok: boolean; outcome: string }>(
    `/admin/channels/${id}/join-unmark`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

/** 초대 링크로 방 등록(없으면) + "요청함" 표시 */
export async function markAdminJoinRequestedByLink(
  link: string,
): Promise<{ ok: boolean; outcome: string; channelId?: string }> {
  const { data } = await apiClient.post<{
    ok: boolean;
    outcome: string;
    channelId?: string;
  }>('/admin/channels/join-mark-by-link', { link }, { headers: getAdminAuthHeaders() });
  return data;
}

/** 오늘 입장 요청 사용량/한도 */
export async function getAdminJoinBudget(): Promise<JoinBudget> {
  const { data } = await apiClient.get<JoinBudget>(
    '/admin/channels/join-budget',
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

/** 승인 필요 비공개 방에 수동으로 입장 요청 */
export async function requestAdminChannelJoin(
  id: string,
): Promise<{ ok: boolean; outcome: string }> {
  const { data } = await apiClient.post<{ ok: boolean; outcome: string }>(
    `/admin/channels/${id}/join-request`,
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

/** 초대 링크만으로 입장 요청(없으면 자동 등록 후 요청) */
export async function requestAdminJoinByLink(
  link: string,
): Promise<{ ok: boolean; outcome: string; channelId?: string }> {
  const { data } = await apiClient.post<{
    ok: boolean;
    outcome: string;
    channelId?: string;
  }>(
    '/admin/channels/join-request-by-link',
    { link },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

/** 입장 요청한 방 목록 + 상태 */
export async function getAdminJoinRequests(): Promise<JoinRequestChannel[]> {
  const { data } = await apiClient.get<JoinRequestChannel[]>(
    '/admin/channels/join-requests',
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export interface JoinCandidateChannel {
  id: string;
  title: string;
  link: string;
  category: string | null;
  memberCount: number | null;
  /** 같은 방으로 추정돼 묶인 링크 수(1이면 묶인 것 없음) */
  linkCount?: number;
  /** 입장 요청(승인) 필요로 확인됨 = true, 확인 전 = null */
  requestNeeded?: boolean | null;
  links?: Array<{ id: string; link: string; memberCount: number | null }>;
}

/** 아직 요청 안 보낸 비공개 초대방 후보(회원수 많은순) */
export async function getAdminJoinCandidates(): Promise<JoinCandidateChannel[]> {
  const { data } = await apiClient.get<JoinCandidateChannel[]>(
    '/admin/channels/join-candidates',
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function deleteAdminChannel(id: string) {
  const { data } = await apiClient.delete(`/admin/channels/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function approveChannel(id: string, isPromoted = false, category?: string) {
  const { data } = await apiClient.patch(`/admin/channels/${id}/approve`, { isPromoted, category }, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function rejectChannel(id: string) {
  const { data } = await apiClient.patch(`/admin/channels/${id}/reject`, {}, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function rejectInvalidChannels(ids: string[]): Promise<{ rejected: number }> {
  const { data } = await apiClient.post<{ rejected: number }>(
    '/admin/channels/reject-invalid',
    { ids },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function recordReporterReward(
  id: string,
  payload: {
    amountTon?: number;
    amount?: number;
    wallet?: string;
    method?: 'tonconnect' | 'external';
    sendMethod?: 'tonconnect' | 'external' | 'manual_gift' | 'bot_gift';
    currency?: 'TON' | 'STARS' | 'USDT';
    memo?: string;
    force?: boolean;
    phase?: 'sending' | 'paid' | 'failed';
    payoutRecordId?: string;
    methodId?: string;
  },
): Promise<Channel & { payoutRecordId?: string; payoutRecordStatus?: string }> {
  const { data } = await apiClient.post<
    Channel & { payoutRecordId?: string; payoutRecordStatus?: string }
  >(`/admin/channels/${id}/reward`, payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type RewardSettings = {
  id: string;
  enabled: boolean;
  /** 마지막으로 활성/비활성을 바꾼 시각 */
  enabledChangedAt?: string | null;
  updatedAt: string;
};

export type RewardToggleLog = {
  id: string;
  enabled: boolean;
  changedAt: string;
  changedBy: string | null;
};

export async function getAdminRewardToggleHistory(): Promise<RewardToggleLog[]> {
  const { data } = await apiClient.get<RewardToggleLog[]>('/admin/rewards/settings/history', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type AdminPayoutMethod = {
  id: string;
  code: string;
  label: string;
  destinationKind: 'wallet_address' | 'telegram_account';
  network: string | null;
  currency: string;
  defaultAmount: number;
  enabled: boolean;
  sort: number;
};

export async function getAdminRewardSettings(): Promise<RewardSettings> {
  const { data } = await apiClient.get<RewardSettings>('/admin/rewards/settings', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function patchAdminRewardSettings(enabled: boolean): Promise<RewardSettings> {
  const { data } = await apiClient.patch<RewardSettings>(
    '/admin/rewards/settings',
    { enabled },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function getAdminPayoutMethods(): Promise<AdminPayoutMethod[]> {
  const { data } = await apiClient.get<AdminPayoutMethod[]>('/admin/rewards/methods', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function createAdminPayoutMethod(payload: {
  code: string;
  label: string;
  destinationKind: 'wallet_address' | 'telegram_account';
  network?: string;
  currency: string;
  defaultAmount?: number;
}): Promise<AdminPayoutMethod> {
  const { data } = await apiClient.post<AdminPayoutMethod>(
    '/admin/rewards/methods',
    payload,
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function patchAdminPayoutMethod(
  id: string,
  payload: { enabled?: boolean; defaultAmount?: number; label?: string },
): Promise<AdminPayoutMethod> {
  const { data } = await apiClient.patch<AdminPayoutMethod>(
    `/admin/rewards/methods/${id}`,
    payload,
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export type AdminPayoutRecord = {
  id: string;
  channelId: string;
  channelTitle?: string | null;
  telegramId: number | null;
  username: string | null;
  methodId: string | null;
  destinationKind: string;
  currency: string;
  amount: number;
  walletAddress: string | null;
  sendMethod: 'tonconnect' | 'external' | 'manual_gift' | 'bot_gift';
  status: 'sending' | 'paid' | 'failed' | 'void';
  txOrMemo: string | null;
  voidOrFailReason: string | null;
  createdAt: string;
  paidAt: string | null;
};

export type PendingPayoutItem = PendingChannel & {
  payoutStatus?: string;
};

export async function getAdminPendingPayouts(): Promise<{
  methods: AdminPayoutMethod[];
  items: PendingPayoutItem[];
}> {
  const { data } = await apiClient.get<{
    methods: AdminPayoutMethod[];
    items: PendingPayoutItem[];
  }>('/admin/rewards/pending-payouts', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getAdminPayoutRecords(params?: {
  status?: string;
  currency?: string;
  q?: string;
  from?: string;
  to?: string;
}): Promise<AdminPayoutRecord[]> {
  const { data } = await apiClient.get<AdminPayoutRecord[]>('/admin/rewards/records', {
    headers: getAdminAuthHeaders(),
    params,
  });
  return data;
}

export async function skipAdminPayout(
  channelId: string,
  payload: { reason: string; force?: boolean },
) {
  const { data } = await apiClient.post(`/admin/rewards/channels/${channelId}/skip`, payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function voidAdminPayoutRecord(id: string, reason: string) {
  const { data } = await apiClient.post(
    `/admin/rewards/records/${id}/void`,
    { reason },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function confirmAdminPayoutRecord(id: string, memo: string) {
  const { data } = await apiClient.post(
    `/admin/rewards/records/${id}/confirm`,
    { memo },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function failAdminPayoutRecord(id: string, reason?: string) {
  const { data } = await apiClient.post(
    `/admin/rewards/records/${id}/fail`,
    { reason },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function promoteChannel(id: string, promotedUntil?: string) {
  const body = promotedUntil ? { promotedUntil } : { durationDays: 7 };
  const { data } = await apiClient.patch(`/admin/channels/${id}/promote`, body, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getAdminCategories(): Promise<CategoryItem[]> {
  const { data } = await apiClient.get<CategoryItem[]>('/admin/categories', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function createCategory(payload: {
  name: string;
  emoji?: string;
  iconUrl?: string | null;
  sortOrder?: number;
}) {
  const { data } = await apiClient.post<CategoryItem>('/admin/categories', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

async function postFormData<T>(url: string, formData: FormData): Promise<T> {
  const { data } = await apiClient.post<T>(url, formData, {
    headers: getAdminAuthHeaders(),
    transformRequest: (payload, headers) => {
      if (payload instanceof FormData) {
        delete headers['Content-Type'];
      }
      return payload;
    },
  });
  return data;
}

export async function uploadCategoryIcon(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('icon', file);
  const data = await postFormData<{ iconUrl: string }>('/admin/categories/upload-icon', formData);
  return data.iconUrl;
}

export async function uploadChannelAvatar(file: File): Promise<string> {
  const formData = new FormData();
  formData.append('icon', file);
  const data = await postFormData<{ avatarUrl: string }>('/admin/channels/upload-avatar', formData);
  return data.avatarUrl;
}

export async function updateCategory(
  id: string,
  payload: Partial<{ name: string; emoji: string; iconUrl: string | null; sortOrder: number; isActive: boolean }>,
) {
  const { data } = await apiClient.patch<CategoryItem>(`/admin/categories/${id}`, payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function deleteCategory(id: string) {
  const { data } = await apiClient.delete(`/admin/categories/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type DiscoveryQueueFilter =
  | 'queued'
  | 'added'
  | 'not_korean'
  | 'too_small'
  | 'not_found'
  | 'invite_or_private'
  | 'already_registered'
  | 'all';

export interface DiscoveryQueueItem {
  username: string;
  result: string;
  resultLabel: string;
  source: string | null;
  sourceLabel: string;
  checkedAt: string;
  mentionCount: number;
  title: string | null;
  memberCount: number | null;
}

export interface DiscoveryQueueResponse {
  page: number;
  pageSize: number;
  total: number;
  items: DiscoveryQueueItem[];
}

export interface DiscoveryUsage {
  snowball: { today: number; dailyMax: number };
  keywordSearch: { today: number; dailyMax: number };
  resolve: { today: number; dailyMax: number };
  queuedInspect: { today: number; dailyMax: number };
}

export interface DiscoveryKeywordRow {
  id: string;
  word: string;
  category: string | null;
  enabled: boolean;
  sort: number;
  createdAt: string;
  lastSearchedAt: string | null;
  lastFoundCount: number | null;
  totalNewCount: number;
}

export async function getDiscoveryQueue(params: {
  filter?: DiscoveryQueueFilter;
  source?: string;
  page?: number;
}): Promise<DiscoveryQueueResponse> {
  const { data } = await apiClient.get<DiscoveryQueueResponse>('/admin/discovery/queue', {
    headers: getAdminAuthHeaders(),
    params,
  });
  return data;
}

export async function getDiscoveryUsage(): Promise<DiscoveryUsage> {
  const { data } = await apiClient.get<DiscoveryUsage>('/admin/discovery/usage', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function registerDiscoveryUsernames(payload: {
  usernames: string[];
  category?: string;
}) {
  const { data } = await apiClient.post<{
    results: Array<{ username: string; ok: boolean; message?: string }>;
  }>('/admin/discovery/register', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function discardDiscoveryUsernames(usernames: string[]) {
  const { data } = await apiClient.post<{ count: number }>(
    '/admin/discovery/discard',
    { usernames },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function getDiscoveryKeywords(sort?: string): Promise<DiscoveryKeywordRow[]> {
  const { data } = await apiClient.get<DiscoveryKeywordRow[]>('/admin/discovery/keywords', {
    headers: getAdminAuthHeaders(),
    params: sort ? { sort } : undefined,
  });
  return data;
}

export async function createDiscoveryKeyword(payload: { word: string; category?: string }) {
  const { data } = await apiClient.post<DiscoveryKeywordRow>('/admin/discovery/keywords', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function updateDiscoveryKeyword(
  id: string,
  payload: { enabled?: boolean; sort?: number; word?: string; category?: string },
) {
  const { data } = await apiClient.patch<DiscoveryKeywordRow>(
    `/admin/discovery/keywords/${id}`,
    payload,
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function deleteDiscoveryKeyword(id: string) {
  const { data } = await apiClient.delete<{ ok: boolean }>(`/admin/discovery/keywords/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function reorderDiscoveryKeywords(ids: string[]) {
  const { data } = await apiClient.post<DiscoveryKeywordRow[]>(
    '/admin/discovery/keywords/reorder',
    { ids },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

// ── 검색 금지어 · 검색 인사이트 · 텔레그램 이동 수 ─────────────────

export type SearchTermKind = 'block' | 'allow';

export interface SearchTermRow {
  id: string;
  kind: SearchTermKind;
  term: string;
  termNormalized: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
  /** 예외어가 효과 없을 때 서버가 주는 안내 */
  warning?: string;
}

export type AnalyticsRange = 'today' | '7d' | '30d';

export interface SearchInsightRow {
  query: string;
  sample: string;
  searchCount: number;
  zeroCount: number;
  blockedCount: number;
}

export interface SearchInsights {
  range: AnalyticsRange;
  from: string;
  to: string;
  totals: { searchCount: number; zeroCount: number; blockedCount: number };
  popular: SearchInsightRow[];
  zero: SearchInsightRow[];
  blocked: SearchInsightRow[];
}

export interface OpenRankingRow {
  channelId: string;
  title: string;
  link: string;
  category: string;
  opens: number;
}

export interface OpenRanking {
  range: AnalyticsRange;
  from: string;
  to: string;
  items: OpenRankingRow[];
}

export interface ChannelOpenSummary {
  channelId: string;
  today: number;
  last7d: number;
  last30d: number;
  daily: Array<{ date: string; count: number }>;
}

export async function getSearchTerms(): Promise<SearchTermRow[]> {
  const { data } = await apiClient.get<{ items: SearchTermRow[] }>('/admin/search/terms', {
    headers: getAdminAuthHeaders(),
  });
  return data.items;
}

export async function createSearchTerm(payload: { kind: SearchTermKind; term: string }) {
  const { data } = await apiClient.post<SearchTermRow>('/admin/search/terms', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function updateSearchTerm(id: string, payload: { enabled?: boolean; term?: string }) {
  const { data } = await apiClient.patch<SearchTermRow>(`/admin/search/terms/${id}`, payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function deleteSearchTerm(id: string) {
  const { data } = await apiClient.delete<{ ok: boolean }>(`/admin/search/terms/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getSearchInsights(range: AnalyticsRange): Promise<SearchInsights> {
  const { data } = await apiClient.get<SearchInsights>('/admin/search/insights', {
    headers: getAdminAuthHeaders(),
    params: { range },
  });
  return data;
}

/** 이 검색어를 누가 검색했는지 (12/16, 그 전 검색은 기록 없음) */
export interface SearchSearcher {
  at: string;
  telegramId: number | null;
  name: string | null;
  username: string | null;
  resultCount: number;
  blocked: boolean;
}
export async function getSearchSearchers(q: string, range: AnalyticsRange) {
  const { data } = await apiClient.get<{ query: string; items: SearchSearcher[]; members: number; guests: number }>(
    '/admin/search/insights/searchers',
    { headers: getAdminAuthHeaders(), params: { q, range } },
  );
  return data;
}

/** 검색 인사이트 초기화: 검색어 통계·원본·글 검색 기록 모두 삭제 */
export async function resetSearchInsights() {
  const { data } = await apiClient.delete<{ ok: boolean; logs: number; daily: number; posts: number }>(
    '/admin/search/insights',
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function getOpenRanking(range: AnalyticsRange, limit = 50): Promise<OpenRanking> {
  const { data } = await apiClient.get<OpenRanking>('/admin/opens/ranking', {
    headers: getAdminAuthHeaders(),
    params: { range, limit },
  });
  return data;
}

export async function getChannelOpenSummary(channelId: string): Promise<ChannelOpenSummary> {
  const { data } = await apiClient.get<ChannelOpenSummary>(`/admin/opens/channel/${channelId}`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}
export type QuickPreview = {
  description: string;
  posts: Array<{ postedAt: string; views: number | null; mediaType: string; text: string | null }>;
  note: string | null;
};

/** 카테고리 판단용: 소개글 + 최근 공개 글 (서버에 저장하지 않음) */
export async function getChannelQuickPreview(id: string): Promise<QuickPreview> {
  const { data } = await apiClient.get<QuickPreview>(`/admin/channels/${id}/quick-preview`, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export type ServerLevel = 'ok' | 'warn' | 'danger';
export interface ServerStatus {
  checkedAt: string;
  db: {
    usedMb: number;
    limitMb: number;
    percent: number;
    level: ServerLevel;
    growthMbPerDay: number | null;
    daysUntilFull: number | null;
    tables: Array<{ name: string; mb: number; rows: number }>;
    history: Array<{ d: string; mb: number }>;
  };
  memory: { usedMb: number; heapMb: number; limitMb: number; percent: number; level: ServerLevel };
  server: { startedAt: string; uptimeHours: number; node: string; load1m: number };
  plan: { web: string; db: string };
}

/** Render 가 직접 알려 주는 요금제·용량·전송량 (12/31) */
export interface RenderStatus {
  connected: boolean;
  note: string | null;
  services: Array<{
    id: string | null;
    name: string | null;
    type: string | null;
    plan: string | null;
    region: string | null;
    suspended: string | null;
  }>;
  databases: Array<{
    id: string | null;
    name: string | null;
    plan: string | null;
    status: string | null;
    version: string | null;
    storageGb: number | null;
  }>;
  bandwidth: { since: string; gb: number; unit: string; points: number } | null;
}

export async function getRenderStatus(): Promise<RenderStatus> {
  const { data } = await apiClient.get<RenderStatus>('/admin/server-status/render', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getServerStatus(): Promise<ServerStatus> {
  const { data } = await apiClient.get<ServerStatus>('/admin/server-status', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export interface FeedFilterSettings {
  excludeCategories: string[];
  adWords: string[];
  minHits: number;
  /** 홈 피드에서 숨길 키워드 (고른 방 포함) */
  blockWords: string[];
}

export async function getFeedFilter(): Promise<FeedFilterSettings> {
  const { data } = await apiClient.get<FeedFilterSettings>('/admin/feed-filter', { headers: getAdminAuthHeaders() });
  return data;
}

export async function saveFeedFilter(input: FeedFilterSettings): Promise<FeedFilterSettings> {
  const { data } = await apiClient.put<FeedFilterSettings>('/admin/feed-filter', input, { headers: getAdminAuthHeaders() });
  return data;
}

export interface AdminRegisterRun {
  id: string;
  jobId: string;
  total: number;
  done: number;
  ok: number;
  fail: number;
  running: boolean;
  startedAt: string;
  finishedAt: string | null;
}

/** 서버에서 혼자 끝까지 등록 시작 (화면을 떠나도 계속) */
export async function startAdminRegister(payload: { jobId: string; ids: string[]; category?: string }): Promise<AdminRegisterRun> {
  const { data } = await apiClient.post<AdminRegisterRun>('/admin/links/register-start', payload, {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function getAdminRegisterStatus(): Promise<AdminRegisterRun | null> {
  const { data } = await apiClient.get<AdminRegisterRun | null>('/admin/links/register-status', {
    headers: getAdminAuthHeaders(),
  });
  return data || null;
}

/** 등록이 끝나면 어드민 어디서든 알려 주려고 지켜볼 등록 번호 */
export const REGISTER_WATCH_KEY = 'nl-register-watch';

/** 보안 설정: 관리자 Google OTP */
export interface AdminSecurityMonitor {
  signedOk: number;
  adminOk: number;
  outsideBlocked: number;
  rateLimited: number;
  scanCount: number;
  injectionCount: number;
  samples: Array<{
    at: string;
    path: string;
    client: string;
    kind: 'scan' | 'injection' | 'scrape';
  }>;
  loginFailures: Array<{
    ip: string;
    failures: number;
    locked: boolean;
    updatedAt: number;
  }>;
  loginFailureTotal: number;
}

export async function getAdminSecurityMonitor(): Promise<AdminSecurityMonitor> {
  const { data } = await apiClient.get<AdminSecurityMonitor>(
    '/admin/security/monitor',
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export type AdminOtpStatus = { registered: boolean; forcedOff: boolean; backupLeft: number };

export async function getAdminOtpStatus(): Promise<AdminOtpStatus> {
  const { data } = await apiClient.get<AdminOtpStatus>('/admin/security/otp', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

export async function startAdminOtpSetup(): Promise<{ secret: string; otpauthUrl: string }> {
  const { data } = await apiClient.post<{ secret: string; otpauthUrl: string }>(
    '/admin/security/otp/setup',
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function confirmAdminOtpSetup(code: string): Promise<{ ok: boolean; backupCodes?: string[] }> {
  const { data } = await apiClient.post<{ ok: boolean; backupCodes?: string[] }>('/admin/security/otp/confirm',
    { code },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export async function disableAdminOtp(code: string): Promise<{ ok: boolean }> {
  const { data } = await apiClient.post<{ ok: boolean }>('/admin/security/otp/disable',
    { code },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

export interface AdminFeedRoom {
  id: string;
  title: string;
  username: string | null;
  link: string;
  avatarUrl: string | null;
  category: string;
  memberCount: number | null;
  feedPicked: boolean;
  /** 다시 올리기 분 (null 이면 끔) */
  feedBumpMinutes?: number | null;
  linkType?: 'channel' | 'group';
  /** 고른 방인데 수집이 막혔을 때 그 이유 (12/21: 텔레그램 알림 대신 여기에 표시) */
  collectWarning?: string | null;
  latestPost: { text: string | null; mediaType: string; postedAt: string } | null;
}

/** 홈 피드 방 고르기: 검색·카테고리 (picked=true 면 고른 방만) */
export async function getAdminFeedRooms(params: {
  q?: string;
  category?: string;
  picked?: boolean;
  limit?: number;
}): Promise<{ pickedTotal: number; total: number; items: AdminFeedRoom[] }> {
  const { data } = await apiClient.get('/admin/feed-filter/rooms', {
    headers: getAdminAuthHeaders(),
    params: {
      q: params.q || undefined,
      category: params.category || undefined,
      picked: params.picked ? '1' : undefined,
      limit: params.limit,
    },
  });
  return data;
}

/** 고른 방 다시 올리기: N분마다 최신 글을 홈 피드 맨 위로 (null 이면 끔) */
export async function setAdminFeedBump(id: string, minutes: number | null): Promise<number | null> {
  const { data } = await apiClient.put(
    `/admin/feed-filter/rooms/${id}/bump`,
    { minutes: minutes ?? 0 },
    { headers: getAdminAuthHeaders() },
  );
  return (data as { feedBumpMinutes: number | null }).feedBumpMinutes;
}

export async function setAdminFeedPicked(id: string, picked: boolean): Promise<void> {
  await apiClient.put(`/admin/feed-filter/rooms/${id}`, { picked }, { headers: getAdminAuthHeaders() });
}

/** 날짜별 방문자·신규 방문자·가입 (최근 n일). visitors 가 null 이면 그날은 기록 전 */
export async function getAdminVisitorsDaily(days = 30) {
  const { data } = await apiClient.get('/admin/users/visitors/daily', {
    headers: getAdminAuthHeaders(),
    params: { days },
  });
  return data as Array<{ day: string; visitors: number | null; newVisitors: number; signups: number }>;
}

/** 한 사람의 접속 IP 기록 (바뀐 IP 전부, 최근 순) */
export async function getAdminVisitorIps(telegramId: number) {
  const { data } = await apiClient.get(`/admin/users/visitors/${telegramId}/ips`, { headers: getAdminAuthHeaders() });
  return data as Array<{
    ip: string;
    country: string | null;
    city: string | null;
    firstSeenAt: string;
    lastSeenAt: string;
    visitDays: number;
    lat?: number | null;
    lng?: number | null;
    radiusKm?: number | null;
    sharedWith: { telegramId: number; firstName: string | null; username: string | null }[];
  }>;
}

export type AdminSubAccount = {
  id: string;
  username: string;
  memo: string | null;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  lastLoginIp: string | null;
  otpRegistered?: boolean;
};

export async function getAdminAccounts() {
  const { data } = await apiClient.get<AdminSubAccount[]>('/admin/accounts', { headers: getAdminAuthHeaders() });
  return data;
}
export async function createAdminAccount(body: { username: string; password: string; memo?: string }) {
  const { data } = await apiClient.post('/admin/accounts', body, { headers: getAdminAuthHeaders() });
  return data;
}
export async function updateAdminAccount(
  id: string,
  body: { isActive?: boolean; memo?: string; password?: string; resetOtp?: boolean },
) {
  const { data } = await apiClient.patch(`/admin/accounts/${id}`, body, { headers: getAdminAuthHeaders() });
  return data;
}
export async function deleteAdminAccount(id: string) {
  const { data } = await apiClient.delete(`/admin/accounts/${id}`, { headers: getAdminAuthHeaders() });
  return data;
}

/** 하위 어드민 본인: 내 정보·OTP 등록 */
export async function getAdminMe() {
  const { data } = await apiClient.get<{ tier: 'owner' | 'sub'; username?: string; otpRegistered?: boolean }>(
    '/admin/accounts/me',
    { headers: getAdminAuthHeaders() },
  );
  return data;
}
export async function startSubOtpSetup() {
  const { data } = await apiClient.post<{ secret: string; otpauthUrl: string }>(
    '/admin/accounts/me/otp/setup',
    {},
    { headers: getAdminAuthHeaders() },
  );
  return data;
}
export async function confirmSubOtpSetup(code: string) {
  const { data } = await apiClient.post<{ ok: boolean }>(
    '/admin/accounts/me/otp/confirm',
    { code },
    { headers: getAdminAuthHeaders() },
  );
  return data;
}

/** 날짜별 검색: 그날 방문한 사람 + 그날 가입한 회원 (주 관리자만) */
export async function getAdminVisitorsByDay(day: string) {
  const { data } = await apiClient.get('/admin/users/visitors/by-day', {
    params: { day },
    headers: getAdminAuthHeaders(),
  });
  return data;
}

/** 방문 체크에서 뺀 관리자 (주 관리자만) */
export async function getAdminVisitorsExcluded() {
  const { data } = await apiClient.get('/admin/users/visitors/excluded', { headers: getAdminAuthHeaders() });
  return data as { items: { id: number; name: string | null }[] };
}

/** 이 사람을 방문 체크에서 빼기(on=true) / 다시 넣기(on=false) */
/** 방문자 차단/해제 (비회원도, 12/17) */
export async function setAdminVisitorBlocked(telegramId: number, blocked: boolean) {
  const { data } = await apiClient.put(
    `/admin/users/visitors/${telegramId}/block`,
    { blocked },
    { headers: getAdminAuthHeaders() },
  );
  return data as { ok: boolean; blocked: boolean };
}

export async function setAdminVisitorExcluded(telegramId: number, on: boolean) {
  const { data } = await apiClient.post(
    `/admin/users/visitors/${telegramId}/exclude`,
    { on },
    { headers: getAdminAuthHeaders() },
  );
  return data as { items: { id: number; name: string | null }[] };
}

/** 금일 접속자 (주 관리자만) */
export async function getAdminVisitorsToday() {
  const { data } = await apiClient.get('/admin/users/visitors/today', { headers: getAdminAuthHeaders() });
  return data;
}

export type AdminDeadLinkRoom = {
  id: string;
  title: string;
  link: string;
  category: string | null;
  memberCount: number | null;
  feedPicked: boolean;
  inviteDeadAt: string;
  shownToMembers: boolean;
  adminHidden: boolean;
};

/** 초대링크가 죽은 방 (새 링크 필요) */
export async function getAdminDeadLinks() {
  const { data } = await apiClient.get<{ total: number; items: AdminDeadLinkRoom[] }>('/admin/channels/dead-links', {
    headers: getAdminAuthHeaders(),
  });
  return data;
}

/** 글 검색(방 안 글 속 이름·단어) 통계 */
export type PostSearchInsights = {
  days: number;
  total: number;
  today: number;
  avgMs: number;
  maxMs: number;
  zero: number;
  top: { query: string; count: number; avgResults: number; lastAt: string }[];
  zeroQueries: { query: string; count: number; lastAt: string }[];
  recent: { query: string; resultCount: number; tookMs: number; at: string }[];
};

export async function getPostSearchInsights(days = 7): Promise<PostSearchInsights | null> {
  const { data } = await apiClient.get<PostSearchInsights | null>('/admin/search/post-insights', {
    params: { days },
    headers: getAdminAuthHeaders(),
  });
  return data;
}
