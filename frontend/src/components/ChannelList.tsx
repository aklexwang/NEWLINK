import type { ReactNode } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { getChannelSummaries, type ChannelSummary } from '../api/stats';
import type { Channel } from '../types/channel';
import { ChannelCard } from './ChannelCard';
import { RankingChannelCard } from './RankingChannelCard';
import type { RankingChannel } from '../types/ranking';
import { resolveMediaUrl } from '../utils/mediaUrl';
import { SectionHeader } from './SectionHeader';

interface CategoryChip {
  id: string;
  label: string;
  emoji: string;
  iconUrl?: string | null;
}

interface ChannelListProps {
  channels: Channel[];
  isLoading: boolean;
  recommendedIds: Set<string>;
  favoriteIds?: Set<string>;
  categoryEmojis: CategoryChip[];
  onRecommend: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
  sectionTitle: string;
  /** 제목 줄 오른쪽 끝 */
  sectionRight?: React.ReactNode;
  emptyMessage: string;
  /** 제목 옆에 보여 줄 전체 개수 (검색 결과 등) */
  totalCount?: number;
  /** 목록 아래 (예: 더 보기 버튼) */
  footer?: ReactNode;
  /** 금지어 검색이면 빨간 카드로 안내 */
  emptyBlocked?: boolean;
  /** 즐겨찾기 목록이면 별 대신 [해제] */
  removeMode?: boolean;
  /** 결과가 없을 때 안내 아래에 보여 줄 것 (예: 이 방 제보하기) */
  emptyAction?: ReactNode;
  /** 'ranking': 카테고리·랭킹과 같은 스레드형 줄 (RankingChannelCard) */
  cardStyle?: 'card' | 'ranking';
}

function getCategoryMeta(categoryEmojis: CategoryChip[], category: string) {
  const found = categoryEmojis.find((c) => c.id === category);
  return {
    emoji: found?.emoji ?? '📁',
    iconUrl: found?.iconUrl ?? null,
  };
}

export function ChannelList({
  channels,
  isLoading,
  recommendedIds,
  favoriteIds,
  categoryEmojis,
  onRecommend,
  onToggleFavorite,
  sectionTitle,
  sectionRight,
  emptyMessage,
  totalCount,
  footer,
  emptyBlocked = false,
  removeMode = false,
  emptyAction,
  cardStyle = 'card',
}: ChannelListProps) {
  // 카드마다 순위·추이·글 수를 보여 주려고 목록 전체 요약을 한 번에 불러온다
  // 서버는 한 번에 30개까지라 [더 보기]로 늘어난 목록은 30개씩 나눠 부른다
  const idsKey = useMemo(() => channels.map((c) => c.id).slice(0, 300).join(','), [channels]);
  const [summaries, setSummaries] = useState<Map<string, ChannelSummary>>(new Map());
  useEffect(() => {
    if (!idsKey) return;
    let cancelled = false;
    const ids = idsKey.split(',');
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
    Promise.all(chunks.map((chunk) => getChannelSummaries(chunk).catch(() => [] as ChannelSummary[])))
      .then((lists) => lists.flat())
      .then((items) => {
        if (cancelled) return;
        setSummaries((prev) => {
          const next = new Map(prev);
          for (const item of items) next.set(item.id, item);
          return next;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  if (isLoading) {
    return (
      <div className="px-4 py-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 py-3">
            <div className="h-12 w-12 animate-pulse rounded-[14px] bg-tg-secondary" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-2/3 animate-pulse rounded bg-tg-secondary" />
              <div className="h-3 w-1/3 animate-pulse rounded bg-tg-secondary" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="pb-4">
      {sectionTitle && <SectionHeader title={sectionTitle} showChevron={false} count={totalCount} right={sectionRight} />}
      {channels.length === 0 ? (
        emptyBlocked ? (
          <div className="px-4 pb-8 pt-2">
            <div className="flex items-center gap-3 rounded-[20px] bg-nl-card px-5 py-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] ring-1 ring-red-500/30">
              <span className="text-2xl" aria-hidden>
                🚫
              </span>
              <p className="text-[15px] font-bold text-red-500">{emptyMessage}</p>
            </div>
          </div>
        ) : (
          <div className="px-4 pb-8 pt-2">
            <p className="text-center text-sm text-tg-hint">{emptyMessage}</p>
            {emptyAction}
          </div>
        )
      ) : (
        cardStyle === 'ranking' ? (
          <div className="flex flex-col px-4">
            {channels.map((channel) => {
              const summary = summaries.get(channel.id);
              const row: RankingChannel = {
                id: channel.id,
                title: channel.title,
                username: channel.username ?? null,
                link: channel.link,
                avatarUrl: channel.avatarUrl ?? null,
                participantsCount: channel.memberCount ?? 0,
                recommendCount: channel.recommendCount,
                category: channel.category,
                linkType: channel.linkType,
                score: summary?.score ?? channel.score ?? null,
                grade: (summary?.grade as RankingChannel['grade']) ?? null,
                viewRate: summary?.viewRate ?? null,
                posts7d: summary?.posts7d ?? null,
                growth7d: summary?.growth7d ?? null,
                memberDelta7d: summary?.memberDelta7d ?? null,
                isVerified: channel.isVerified,
                impersonation: channel.impersonation,
                badges: [],
                sparkline14: summary?.sparkline14 ?? [],
              };
              return (
                <RankingChannelCard
                  key={channel.id}
                  rank={null}
                  channel={row}
                  avatarUrl={resolveMediaUrl(channel.avatarUrl ?? null)}
                  onOpen={() => undefined}
                  onRemoveFavorite={
                    removeMode && onToggleFavorite ? () => onToggleFavorite(channel.id) : undefined
                  }
                />
              );
            })}
          </div>
        ) : (
        // 카드 상자 없이 검정 바탕 + 아래 줄로 구분 (게시글 검색 결과와 같은 모양)
        <div className="px-4">
          {channels.map((channel) => {
            const meta = getCategoryMeta(categoryEmojis, channel.category);
            return (
              <ChannelCard
                key={channel.id}
                channel={channel}
                summary={summaries.get(channel.id)}
                emoji={meta.emoji}
                iconUrl={meta.iconUrl}
                recommended={recommendedIds.has(channel.id)}
                favorited={favoriteIds?.has(channel.id) ?? false}
                onRecommend={onRecommend}
                onToggleFavorite={onToggleFavorite}
                showFavorite={Boolean(onToggleFavorite)}
                removeMode={removeMode}
              />
            );
          })}
        </div>
        )
      )}
      {footer}
    </div>
  );
}
