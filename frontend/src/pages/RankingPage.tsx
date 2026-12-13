import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getRankingCategories, getRankingStatus } from '../api/ranking';
import { useRankingInfiniteList } from '../hooks/useRankingInfiniteList';
import { useRankAds } from '../hooks/useRankAds';
import { mergeRankAds } from '../utils/mergeRankAds';
import { RankingCategoryPicker } from '../components/RankingCategoryPicker';
import { HomeBanner } from '../components/HomeBanner';
import { RankingChannelCard } from '../components/RankingChannelCard';
import type { RankingCategoryItem } from '../types/ranking';
import type { RankingSort } from '../types/stats';
import { resolveMediaUrl } from '../utils/mediaUrl';
import { normalizeMemberWording } from '../utils/memberDisplay';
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
  const [sourceLabel, setSourceLabel] = useState('텔레그램 인기 채널 · 회원 수 순');
  const [sourceHint, setSourceHint] = useState('');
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
    Promise.all([getRankingStatus(), getRankingCategories()])
      .then(([status, items]) => {
        // 서버 문구에 옛 표현("구독자")이 남아 있어도 화면에서는 "회원 수"로 보인다
        setSourceLabel(normalizeMemberWording(status.label));
        setSourceHint(normalizeMemberWording(status.hint ?? ''));
        setCategories(items);
      })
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

  const selectedLabel = useMemo(
    () => categories.find((item) => item.id === category)?.name ?? '전체',
    [categories, category],
  );

  const sortLabel = SORT_CHIPS.find((c) => c.id === sort)?.label ?? '종합';

  return (
    <div className="flex min-h-[calc(100dvh-68px)] flex-col">
      {/* 홈 배너 광고: 홈 위 탭(랭킹·급상승·그룹) 어디서든 맨 위에 */}
      <HomeBanner />
      <header className="bg-tg-bg px-4 pb-2 pt-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-[22px] font-bold tracking-tight text-tg-text">랭킹</h1>
            <p className="mt-1 text-[13px] text-tg-hint">{sourceLabel}</p>
          </div>
          <div className="flex shrink-0 gap-1.5">
            <Link
              to="/weekly"
              className="rounded-full bg-tg-secondary px-2.5 py-1.5 text-[11px] font-semibold text-tg-text"
            >
              주간 변화
            </Link>
            <Link
              to="/compare"
              className="rounded-full bg-tg-open-bg px-2.5 py-1.5 text-[11px] font-semibold text-tg-open-text"
            >
              비교
            </Link>
          </div>
        </div>
        {sourceHint && <p className="mt-1 text-[11px] leading-snug text-tg-hint/80">{sourceHint}</p>}

        <div className="mt-3 flex rounded-full bg-black/[0.05] p-0.5 dark:bg-white/[0.05]">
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
      </header>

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

      <div className="flex flex-wrap gap-1.5 px-4 pb-2.5">
        {(
          [
            ['hideLowData', '데이터 부족 숨기기', hideLowData],
            ['verifiedOnly', '인증 채널만', verifiedOnly],
            ['includeForeign', '외국어 채널 포함', includeForeign],
          ] as const
        ).map(([key, label, on]) => (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => patchParams({ [key]: !on })}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12px] font-semibold transition-colors ${
              on ? 'bg-[#2aabee] text-white' : 'bg-tg-secondary text-tg-hint ring-1 ring-nl-line'
            }`}
          >
            {on && (
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 bg-tg-bg">
        <div className="sticky top-[var(--nl-safe-top)] z-10 border-b border-black/[0.06] bg-tg-bg/95 px-4 py-2 backdrop-blur-md">
          <p className="text-sm font-semibold text-tg-text">{selectedLabel} 랭킹</p>
          <p className="text-[11px] text-tg-hint">{sortLabel} 기준 · 14일 추이</p>
        </div>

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
