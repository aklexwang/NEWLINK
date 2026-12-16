import type { LinkType } from './channel';
import type { ChannelBadge, ChannelGrade } from './stats';

export interface RankingChannel {
  id: string;
  title: string;
  username: string | null;
  link: string;
  avatarUrl: string | null;
  participantsCount: number;
  recommendCount: number;
  category: string;
  linkType: LinkType;
  source?: 'database' | 'telegram' | 'tgstat';
  score?: number | null;
  grade?: ChannelGrade | null;
  viewRate?: number | null;
  /** 채널: 7일 글 수 · 그룹: 7일 대화(메시지) 수 */
  posts7d?: number | null;
  growth7d?: number | null;
  memberDelta7d?: number | null;
  isVerified?: boolean;
  impersonation?: boolean;
  badges?: ChannelBadge[];
  sparkline14?: (number | null)[];
  /** 개설일 */
  createdOn?: string | null;
}

export interface RankingCategoryItem {
  id: string;
  name: string;
  emoji: string;
  iconUrl?: string | null;
  count: number;
}

export interface RankingStatus {
  source: 'database' | 'tgstat';
  label: string;
  hint?: string;
}
