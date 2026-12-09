import { apiClient } from './client';
import type {
  ChannelDetail,
  ChannelEventItem,
  ChannelMediaMix,
  ChannelPostItem,
  ChannelStatsSeries,
  CompareStats,
  GroupConversation,
  WeeklyStats,
} from '../types/stats';

export type {
  ChannelDetail,
  ChannelEventItem,
  ChannelMediaMix,
  ChannelPostItem,
  ChannelStatsSeries,
} from '../types/stats';

/** 텔레그램 공식 공유 창(shareMessage)용 메시지 id 받기 */
export async function prepareChannelShare(id: string): Promise<string> {
  const { data } = await apiClient.post<{ id: string }>(`/channels/${id}/share-message`, undefined, { timeout: 8000 });
  return data.id;
}

export async function verifyChannelOwner(id: string): Promise<{
  id: string;
  isVerified: boolean;
  verifiedAt: string;
}> {
  const { data } = await apiClient.post(`/channels/${id}/verify`);
  return data;
}

export async function getChannelDetailByUsername(username: string): Promise<ChannelDetail> {
  const { data } = await apiClient.get<ChannelDetail>(
    `/channels/by-username/${encodeURIComponent(username)}/detail`,
  );
  return data;
}

export async function getChannelDetailById(id: string): Promise<ChannelDetail> {
  const { data } = await apiClient.get<ChannelDetail>(`/channels/${id}/detail`);
  return data;
}

export async function getChannelStats(id: string, range: 7 | 14 | 30 = 7): Promise<ChannelStatsSeries> {
  const { data } = await apiClient.get<ChannelStatsSeries>(`/channels/${id}/stats`, {
    params: { range: String(range) },
  });
  return data;
}

export async function getChannelPosts(id: string, limit = 20): Promise<ChannelPostItem[]> {
  const { data } = await apiClient.get<ChannelPostItem[]>(`/channels/${id}/posts`, {
    params: { limit },
  });
  return data;
}

export async function getChannelGroupConversation(id: string): Promise<GroupConversation> {
  const { data } = await apiClient.get<GroupConversation>(`/channels/${id}/group-messages`);
  return data;
}

export async function getChannelEvents(id: string, limit = 20): Promise<ChannelEventItem[]> {
  const { data } = await apiClient.get<ChannelEventItem[]>(`/channels/${id}/events`, {
    params: { limit },
  });
  return data;
}

export async function getChannelMediaMix(id: string): Promise<ChannelMediaMix> {
  const { data } = await apiClient.get<ChannelMediaMix>(`/channels/${id}/media-mix`);
  return data;
}

export interface HomeCard {
  id: string;
  title: string;
  username: string | null;
  link: string;
  avatarUrl: string | null;
  score?: number | null;
  memberCount?: number | null;
  category: string;
  linkType: 'channel' | 'group';
  grade?: string | null;
}

export interface HomeHeadlines {
  risingTitle: string | null;
  risingId: string | null;
  risingUsername: string | null;
  risingLink: string | null;
  firstSeenCount: number;
  rankUpCount: number;
  firstSeen: { id: string; title: string | null; username: string | null }[];
  rankUp: { id: string; title: string | null; username: string | null }[];
}

export interface HomeDashboard {
  week: string;
  topBy: 'score' | 'members';
  topChannels: HomeCard[];
  headlines: HomeHeadlines;
  promoted: HomeCard[];
}

export interface HomeFeedItem {
  id: string;
  title: string;
  username: string | null;
  link: string;
  avatarUrl: string | null;
  category: string;
  linkType: 'channel' | 'group';
  memberCount: number | null;
  growth7d: number | null;
  memberDelta7d?: number | null;
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | null;
  score: number | null;
  lastPostAt: string;
  activityKind?: 'post' | 'members';
  /** 채널의 최근 글 하나 (앞부분 200자) */
  latestPost?: {
    messageId: number;
    text: string | null;
    mediaType: string;
    views: number | null;
    postedAt: string;
  } | null;
}

export interface HomeFeedPage {
  items: HomeFeedItem[];
  nextCursor: string | null;
}

export async function getHomeDashboard(): Promise<HomeDashboard> {
  const { data } = await apiClient.get<HomeDashboard>('/stats/home');
  return data;
}

export async function getHomeFeed(params: {
  type?: 'channel' | 'all' | 'group';
  cursor?: string;
  limit?: number;
  /** 회원 피드 필터 */
  prefs?: FeedPrefs | null;
}): Promise<HomeFeedPage> {
  const { prefs, ...rest } = params;
  const query: Record<string, unknown> = { ...rest };
  if (prefs?.categories.length) query.categories = prefs.categories.join(',');
  if (prefs?.days) query.days = prefs.days;
  const { data } = await apiClient.get<HomeFeedPage>('/stats/feed', { params: query });
  return data;
}

export async function getWeeklyStats(week?: string): Promise<WeeklyStats> {
  const { data } = await apiClient.get<WeeklyStats>('/stats/weekly', {
    params: week ? { week } : undefined,
  });
  return data;
}

export async function getCompareStats(ids: string[]): Promise<CompareStats> {
  const { data } = await apiClient.get<CompareStats>('/stats/compare', {
    params: { ids: ids.join(',') },
  });
  return data;
}

/** 목록 카드 요약 (검색·즐겨찾기) */
export interface ChannelSummary {
  id: string;
  rank: number | null;
  rankTotal: number;
  score: number | null;
  grade: string | null;
  medianViews7d: number | null;
  viewRate: number | null;
  memberDelta7d: number | null;
  growth7d: number | null;
  posts7d: number | null;
  /** 지금까지 올린 글 수 추정(가장 큰 글 번호). 그룹은 null */
  postsApprox: number | null;
  collectedPosts: number;
  photos: number;
  videos: number;
  /** 이 채널을 언급·전달한 다른 방 수 */
  mentions: number;
  observedDays: number | null;
  sparkline14: (number | null)[];
}

export async function getChannelSummaries(ids: string[]): Promise<ChannelSummary[]> {
  if (ids.length === 0) return [];
  const { data } = await apiClient.get<ChannelSummary[]>('/stats/summaries', {
    params: { ids: ids.slice(0, 30).join(',') },
  });
  return data;
}

/** 홈 피드: 게시글 하나를 직접 그릴 정보 (아이폰용) */
export type PostPreview = {
  text: string;
  images: string[];
  hasVideo: boolean;
  views: number | null;
  postedAt: string | null;
};

export async function getPostPreview(channelId: string, messageId: number): Promise<PostPreview | null> {
  const { data } = await apiClient.get<PostPreview | null>(`/channels/${channelId}/post-preview`, {
    params: { m: messageId },
  });
  return data && typeof data === 'object' ? data : null;
}

/** 홈 피드 필터 (로그인 회원): 고른 카테고리만 · 최근 n일 (0=전체, 1=오늘) */
export type FeedPrefs = { categories: string[]; days: number };

export async function getFeedPrefs(): Promise<FeedPrefs> {
  const { data } = await apiClient.get<FeedPrefs>('/users/me/feed-prefs');
  return data;
}

export async function saveFeedPrefs(prefs: FeedPrefs): Promise<FeedPrefs> {
  const { data } = await apiClient.put<FeedPrefs>('/users/me/feed-prefs', prefs);
  return data;
}
