import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getRankingCategories } from '../api/ranking';
import { useRankingInfiniteList } from '../hooks/useRankingInfiniteList';
import { useRankAds } from '../hooks/useRankAds';
import { mergeRankAds } from '../utils/mergeRankAds';
import { RankingCategoryPicker } from '../components/RankingCategoryPicker';
import { HomeBanner } from '../components/HomeBanner';
import { RankingChannelCard } from '../components/RankingChannelCard';
import type { RankingCategoryItem } from '../types/ranking';
import type { RankingSort } from '../types/stats';
import { resolveMediaUrl } from '../utils/mediaUrl';
import { AdultConfirmDialog, hasConfirmedAdult } from '../components/AdultConfirmDialog';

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

const SORT_IDS = new Set(SORT_CHIPS.map((c) => c.id));

function parseSort(raw: string | null): RankingSort {
  if (raw && SORT_IDS.has(raw as RankingSort)) return raw as RankingSort;
  return 'score';
}

function parseType(raw: string | null): 'channel' | 'group' | undefined {
  if (raw === 'channel' || raw === 'group') return raw;
  return undefined;
}

export function RankingPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const sort = parseSort(searchParams.get('sort'));
  const type = parseType(searchParams.get('type'));
  const category = searchParams.get('category') || 'all';
  const hideLowData =
    searchParams.get('hideLowData') === '1' || searchParams.get('hideLowData') === 'true';
  const verifiedOnly =
    searchParams.get('verified') === '1' || searchParams.get('verifiedOnly') === '1';
  const includeForeign =
    searchParams.get('includeForeign') === '1' ||
    searchParams.get('includeForeign') === 'true';

  const [categories, setCategories] = useState<RankingCategoryItem[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [adultOpen, setAdultOpen] = useState(
    () => (searchParams.get('category') || '') === '성인' && !hasConfirmedAdult(),
  );

  const patchParams = useCallback(
    (patch: {
      sort?: RankingSort;
      type?: 'channel' | 'group' | '';
      category?: string;
      hideLowData?: boolean;
      verifiedOnly?: boolean;
      includeForeign?: boolean;
    }) => {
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
      if (patch.hideLowData !== undefined) {
        if (patch.hideLowData) next.set('hideLowData', '1');
        else next.delete('hideLowData');
      }
      if (patch.verifiedOnly !== undefined) {
        if (patch.verifiedOnly) next.set('verified', '1');
        else next.delete('verified');
      }
      if (patch.includeForeign !== undefined) {
        if (patch.includeForeign) next.set('includeForeign', '1');
        else next.delete('includeForeign');
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    if (!searchParams.get('sort')) {
      const next = new URLSearchParams(searchParams);
      next.set('sort', 'score');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    setCategoriesLoading(true);
    getRankingCategories()
      .then((items) => setCategories(items))
      .catch(() => setCategories([]))
      .finally(() => setCategoriesLoading(false));
  }, []);

  const listCategory = category === '성인' && !hasConfirmedAdult() ? 'all' : category;
  const { channels, isLoading, loadingMore, error, sentinelRef } = useRankingInfiniteList({
    category: listCategory,
    sort,
    type,
    hideLowData,
    verifiedOnly,
    includeForeign,
  });
  const rankAds = useRankAds(listCategory, type);
  const rows = useMemo(() => mergeRankAds(channels, rankAds), [channels, rankAds]);

  return (
    <div className="flex min-h-[calc(100dvh-68px)] flex-col">
      {/* 맨 위 "랭킹" 제목 → 그 아래 홈 배너 광고 */}
      <h1 className="bg-tg-bg px-4 pt-4 text-center text-[22px] font-bold tracking-tight text-tg-text">랭킹</h1>
      <HomeBanner className="px-4 pt-3 pb-1" />

      {categoriesLoading ? (
        <div className="border-b border-nl-line bg-tg-bg px-4 py-3">
          <div className="h-16 animate-pulse rounded-2xl bg-tg-secondary" />
        </div>
      ) : categories.length === 0 ? (
        <p className="px-4 py-3 text-sm text-tg-hint">
          표시할 랭킹이 없습니다. 어드민에서 채널·그룹을 등록해 주세요.
        </p>
      ) : (
        <RankingCategoryPicker
          categories={categories}
          selected={category}
          onSelect={(id) => {
            if (id === '성인' && !hasConfirmedAdult()) {
              setAdultOpen(true);
              return;
            }
            patchParams({ category: id });
          }}
        />
      )}
      <AdultConfirmDialog
        open={adultOpen}
        onCancel={() => setAdultOpen(false)}
        onConfirm={() => {
          setAdultOpen(false);
          patchParams({ category: '성인' });
        }}
      />

      {/* 전체·채널·그룹: 카테고리 줄 아래 */}
      <div className="bg-tg-bg px-4 pb-2">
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

      <div className="min-h-0 flex-1 bg-tg-bg">

        {isLoading ? (
          <div className="flex flex-col items-center gap-3 px-4 py-8">
            <div className="flex w-full flex-col gap-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-tg-secondary" />
              ))}
            </div>
            <p className="text-xs text-tg-hint">랭킹을 불러오는 중...</p>
          </div>
        ) : error ? (
          <p className="px-4 py-8 text-center text-sm text-tg-hint">{error}</p>
        ) : (
          <div className="flex flex-col px-4 pt-1 pb-6">
            {rows.map((row) => (
              <RankingChannelCard
                key={row.adId ? `ad-${row.adId}` : row.channel.id}
                rank={row.rank}
                adId={row.adId}
                channel={row.channel}
                avatarUrl={resolveMediaUrl(row.channel.avatarUrl)}
                onOpen={() => undefined}
              />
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
