import { useMemo, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRankingCategories } from '../api/ranking';
import { getBanners, type PublicBanner } from '../api/ads';
import { BannerCarousel } from '../components/BannerCarousel';
import { useRankingInfiniteList } from '../hooks/useRankingInfiniteList';
import { useRankAds } from '../hooks/useRankAds';
import { mergeRankAds } from '../utils/mergeRankAds';
import { AdultConfirmDialog, hasConfirmedAdult } from '../components/AdultConfirmDialog';
import { RankingCategoryPicker } from '../components/RankingCategoryPicker';
import { ChannelCard } from '../components/ChannelCard';
import { trackRankAdClick } from '../api/ranking';
import { useMyFavorites } from '../hooks/useMyFavorites';
import { useAuth } from '../providers/AuthProvider';
import { openLoginPrompt } from '../utils/loginPrompt';
import type { Channel } from '../types/channel';
import type { RankingChannel } from '../types/ranking';
import type { RankingCategoryItem } from '../types/ranking';
import type { RankingSort } from '../types/stats';

const SORT_CHIPS: { id: RankingSort; label: string }[] = [
  { id: 'score', label: '종합' },
  { id: 'members', label: '회원 수' },
  { id: 'viewRate', label: '조회율' },
  { id: 'rising', label: '급상승' },
  { id: 'growth24h', label: '24시간' },
  { id: 'growth7d', label: '7일' },
  { id: 'growth30d', label: '30일' },
  { id: 'activity', label: '활동' },
  { id: 'newest', label: '신규' },
];

/** 정렬 칸(종합·회원 수·조회율…) 숨김. 다시 보이려면 true (숨긴 동안은 종합 순) */
const SHOW_SORT_CHIPS = false;

const SORT_IDS = new Set(SORT_CHIPS.map((c) => c.id));

function parseSort(raw: string | null): RankingSort {
  if (raw && SORT_IDS.has(raw as RankingSort)) return raw as RankingSort;
  // 기본: 종합 순
  return 'score';
}

function parseType(raw: string | null): 'channel' | 'group' | undefined {
  if (raw === 'channel' || raw === 'group') return raw;
  return undefined;
}

export function CategoriesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = parseSort(searchParams.get('sort'));
  const type = parseType(searchParams.get('type'));
  const category = searchParams.get('category') || 'all';
  // 카테고리 광고: 고른 카테고리 광고 → 없으면 카테고리 메인 광고 → 없으면 홈 광고
  useEffect(() => {
    let cancelled = false;
    getBanners({ place: 'category', category })
      .then((data) => {
        if (!cancelled) setBannerAds(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [category]);

  const [categories, setCategories] = useState<RankingCategoryItem[]>([]);
  // 카테고리 화면 배너 광고(카테고리 선택 상자 바로 아래)
  const [bannerAds, setBannerAds] = useState<{ rotateSeconds: number; banners: PublicBanner[] } | null>(null);

  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [adultOpen, setAdultOpen] = useState(
    () => (searchParams.get('category') || '') === '성인' && !hasConfirmedAdult(),
  );

  const patchParams = useCallback(
    (patch: { sort?: RankingSort; type?: 'channel' | 'group' | ''; category?: string }) => {
      const next = new URLSearchParams(searchParams);
      if (patch.sort) next.set('sort', patch.sort);
      if (patch.category !== undefined) {
        if (!patch.category || patch.category === 'all') next.delete('category');
        else next.set('category', patch.category);
      }
      if (patch.type !== undefined) {
        if (!patch.type) next.delete('type');
        else next.set('type', patch.type);
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    setCategoriesLoading(true);
    getRankingCategories()
      .then(setCategories)
      .catch(() => setCategories([]))
      .finally(() => setCategoriesLoading(false));
  }, []);

  const listCategory = category === '성인' && !hasConfirmedAdult() ? 'all' : category;
  const { channels, isLoading, loadingMore, error, sentinelRef } = useRankingInfiniteList({
    category: listCategory,
    sort,
    type,
  });
  const rankAds = useRankAds(listCategory, type);
  const rows = useMemo(() => mergeRankAds(channels, rankAds), [channels, rankAds]);
  const { favoriteIds, toggleFavorite } = useMyFavorites();
  const { status: authStatus } = useAuth();
  const onToggleFavorite = useCallback(
    (id: string) => {
      if (authStatus === 'loading') return;
      if (authStatus !== 'authenticated') {
        openLoginPrompt({
          reason: '로그인하면 즐겨찾기가 저장돼요',
          onSuccess: async () => {
            await toggleFavorite(id).catch(() => undefined);
          },
        });
        return;
      }
      void toggleFavorite(id).catch(() => undefined);
    },
    [authStatus, toggleFavorite],
  );

  return (
    <div className="flex min-h-[calc(100dvh-68px)] flex-col">
      {/* 배너 광고: 맨 위, 홈 배너와 같은 크기 */}
      {bannerAds && bannerAds.banners.length > 0 ? (
        <div className="px-4 pt-3 pb-0">
          <BannerCarousel banners={bannerAds.banners} rotateSeconds={bannerAds.rotateSeconds} />
        </div>
      ) : (
        <div className="pt-1" />
      )}

      {categoriesLoading ? (
        <div className="border-b border-nl-line bg-tg-bg px-4 py-3">
          <div className="h-16 animate-pulse rounded-2xl bg-tg-secondary" />
        </div>
      ) : categories.length === 0 ? (
        <p className="px-4 py-3 text-sm text-tg-hint">표시할 카테고리가 없습니다.</p>
      ) : (
        <RankingCategoryPicker
          categories={categories}
          selected={category}
          onSelect={(id) => {
            if (id === '성인' && !hasConfirmedAdult()) {
              setAdultOpen(true);
              return;
            }
            patchParams({ category: id, sort: 'score' });
          }}
        />
      )}

      <div className="px-4 pt-3">
        <div className="flex rounded-full bg-black/[0.05] p-0.5 dark:bg-white/[0.05]">
          {(
            [
              { id: '', label: '전체' },
              { id: 'channel', label: '채널' },
              { id: 'group', label: '그룹' },
            ] as const
          ).map((item) => {
            const active = (type ?? '') === item.id;
            return (
              <button
                key={item.id || 'all'}
                type="button"
                onClick={() => patchParams({ type: item.id })}
                className={`flex-1 rounded-full py-1.5 text-[13px] font-semibold ${
                  active ? 'bg-nl-card text-tg-text shadow-sm ring-1 ring-nl-line dark:bg-nl-elev dark:ring-white/10' : 'text-tg-hint'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
      <AdultConfirmDialog
        open={adultOpen}
        onCancel={() => setAdultOpen(false)}
        onConfirm={() => {
          setAdultOpen(false);
          patchParams({ category: '성인', sort: 'score' });
        }}
      />

      {SHOW_SORT_CHIPS && (
      <div className="scrollbar-none flex gap-1.5 overflow-x-auto px-4 py-2">
        {SORT_CHIPS.map((chip) => {
          const active = sort === chip.id;
          return (
            <button
              key={chip.id}
              type="button"
              onClick={() => patchParams({ sort: chip.id })}
              className={`shrink-0 rounded-full px-3 py-1 text-[12px] font-semibold ${
                active ? 'bg-nl-accent/15 text-nl-accent ring-1 ring-nl-accent/30' : 'bg-tg-secondary text-tg-hint'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
      )}

      <div className="min-h-0 flex-1 bg-tg-bg">
        {isLoading ? (
          <div className="flex flex-col items-center gap-3 px-4 py-8">
            <div className="flex w-full flex-col gap-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-tg-secondary" />
              ))}
            </div>
            <p className="text-xs text-tg-hint">목록을 불러오는 중...</p>
          </div>
        ) : error ? (
          <p className="px-4 py-8 text-center text-sm text-tg-hint">{error}</p>
        ) : (
          <div className="flex flex-col px-4 pt-1 pb-6">
            {/* 검색 결과와 같은 카드 */}
            {rows.map((row) => (
              <div
                key={row.adId ? `ad-${row.adId}` : row.channel.id}
                onClickCapture={() => {
                  if (row.adId) trackRankAdClick(row.adId);
                }}
              >
                <ChannelCard
                  channel={toCardChannel(row.channel, Boolean(row.adId))}
                  emoji=""
                  favorited={favoriteIds.has(row.channel.id)}
                  onToggleFavorite={onToggleFavorite}
                />
              </div>
            ))}
            {loadingMore && (
              <p className="px-4 py-3 text-center text-xs text-tg-hint">더 불러오는 중...</p>
            )}
            <div ref={sentinelRef} className="h-4" />
          </div>
        )}
      </div>
    </div>
  );
}

/** 순위 목록 항목 → 검색 카드가 쓰는 모양 */
function toCardChannel(c: RankingChannel, isAd: boolean): Channel {
  return {
    id: c.id,
    title: c.title,
    link: c.link,
    linkType: c.linkType,
    category: c.category,
    description: '',
    recommendCount: c.recommendCount,
    status: 'active',
    isPromoted: isAd,
    promotedUntil: null,
    avatarUrl: c.avatarUrl,
    isVerified: c.isVerified,
    createdAt: '',
    username: c.username ? c.username.replace(/^@/, '') : null,
    memberCount: c.participantsCount,
    createdOn: c.createdOn ?? null,
    posts7d: c.posts7d ?? null,
  } as Channel;
}
