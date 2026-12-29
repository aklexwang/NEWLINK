import { useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { NewLinkLogo } from '../components/NewLinkLogo';
import { UmbraSky, UmbraSkyTail, UmbraPlane, useUmbraHeadHeight } from '../components/UmbraSky';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getRankingCategories } from '../api/ranking';
import { getBanners, type PublicBanner } from '../api/ads';
import { BannerCarousel } from '../components/BannerCarousel';
import { useRankingInfiniteList } from '../hooks/useRankingInfiniteList';
import { useRankAds } from '../hooks/useRankAds';
import { mergeRankAds } from '../utils/mergeRankAds';
import { AdultConfirmDialog, hasConfirmedAdult } from '../components/AdultConfirmDialog';
import { CategoryFilterDrawer } from '../components/CategoryFilterDrawer';
import { NoticeButton } from '../components/NoticePanel';
import { onOpenFeedFilter, setFeedGear } from '../utils/feedGear';
import { Settings } from 'lucide-react';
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
  const navigate = useNavigate();
  const headRef = useRef<HTMLDivElement>(null);
  useUmbraHeadHeight(headRef);
  const [searchParams, setSearchParams] = useSearchParams();
  const sort = parseSort(searchParams.get('sort'));
  const type = parseType(searchParams.get('type'));
  const category = searchParams.get('category') || 'all';
  // 골라보기: 쉼표로 여러 카테고리 ("경제,대출"). 비어 있으면 전체
  const picked = useMemo(
    () => (category === 'all' ? [] : category.split(',').map((c) => c.trim()).filter(Boolean)),
    [category],
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingAdult, setPendingAdult] = useState<string[] | null>(null);
  // 광고·관심 기록용: 하나만 고르면 그 카테고리, 여러 개면 전체
  const adCategory = picked.length === 1 ? picked[0] : 'all';
  // 카테고리 광고: 고른 카테고리 광고 → 없으면 카테고리 메인 광고 → 없으면 홈 광고
  useEffect(() => {
    let cancelled = false;
    getBanners({ place: 'category', category: adCategory })
      .then((data) => {
        if (!cancelled) setBannerAds(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [adCategory]);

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

  // 성인은 확인 전엔 빼고 본다
  const visiblePicked = hasConfirmedAdult() ? picked : picked.filter((c) => c !== '성인');
  const listCategory = visiblePicked.length ? visiblePicked.join(',') : 'all';
  const { channels, isLoading, loadingMore, error, sentinelRef } = useRankingInfiniteList({
    category: listCategory,
    sort,
    type,
  });
  const rankAds = useRankAds(visiblePicked.length === 1 ? visiblePicked[0] : 'all', type);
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

  // 폰(전체화면)에서는 톱니가 텔레그램 막대로 올라간다 — 그 톱니에 이 화면 설정을 연결 (12/29)
  useEffect(() => {
    setFeedGear({
      visible: true,
      on: picked.length > 0,
      label: picked.length ? picked.join(', ') : '카테고리 골라보기',
    });
  }, [picked]);
  useEffect(() => () => setFeedGear({ visible: false, on: false, label: '' }), []);
  useEffect(() => onOpenFeedFilter(() => setDrawerOpen(true)), []);

  return (
    <div className="relative isolate flex min-h-[calc(100dvh-68px)] flex-col">
      {/* 홈처럼 로고·광고·전체/채널/그룹 줄을 위에 고정하고, 그 뒤에 구름을 깐다 (12/27) */}
      <div ref={headRef} className="sticky top-[var(--nl-safe-top)] z-30 bg-nl-bg">
      <UmbraSky src="/umbra/sun-nopill.webp" width="160%" shift={-100} />
      <div className="relative z-[1]">
      {/* 홈과 같은 자리: 공지 + 이 화면 설정 (12/29) */}
      <div className="nl-hide-fs flex h-[46px] items-center justify-end gap-1.5 px-3">
        <NoticeButton />
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          disabled={categoriesLoading}
          aria-label={picked.length ? `카테고리 골라보기: ${picked.length}개 고름` : '카테고리 골라보기'}
          title="카테고리 골라보기"
          className={`relative flex h-8 w-8 shrink-0 items-center justify-center active:scale-95 ${
            picked.length ? 'text-[#ff4d4f]' : 'text-[var(--nl-day)]'
          }`}
        >
          <Settings size={23} strokeWidth={2} />
          {picked.length > 0 && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-[#ff4d4f]" />}
        </button>
      </div>
      {/* 홈과 같은 로고·종이비행기 줄 (전체화면에서는 텔레그램 막대에 로고가 있어 접는다) */}
      <div className="nl-hide-fs relative flex h-[50px] items-center justify-center">
        <button
          type="button"
          onClick={() => navigate('/')}
          aria-label="홈"
          className="flex items-center text-nl-text drop-shadow-[0_2px_14px_rgba(6,12,24,0.6)]"
        >
          <NewLinkLogo />
        </button>
        <UmbraPlane />
      </div>
      {/* 배너 광고: 맨 위, 홈 배너와 같은 크기 */}
      {bannerAds && bannerAds.banners.length > 0 ? (
        <div className="px-4 pt-3 pb-0">
          <BannerCarousel banners={bannerAds.banners} rotateSeconds={bannerAds.rotateSeconds} />
        </div>
      ) : (
        <div className="pt-1" />
      )}

      {/* 사진 속 검은 알약이 이 줄의 배경이 된다. 그래서 줄을 알약 크기(53px)로 맞추고 자체 배경은 없앴다 (12/27) */}
      <div className="px-4 pt-3 pb-3">
        <div className="flex h-[42px] items-center rounded-[21px] px-[5px]">
        <div className="flex h-[34px] flex-1 items-stretch">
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
                className={`flex-1 rounded-full text-[15px] font-bold leading-none ${
                  active ? 'bg-[var(--nl-day)] text-[var(--nl-day-text)] shadow-sm' : 'text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
        </div>
      </div>
      </div>
      </div>
      {/* 머리 아래로 이어지는 구름: 목록이 그 위를 지나간다 */}
      <div className="sticky z-0 h-0" style={{ top: 'calc(var(--nl-safe-top, 0px) + var(--nl-headh, 0px))' }}>
        <UmbraSkyTail src="/umbra/sun-nopill.webp" width="160%" shift={-100} height={420} />
      </div>
      <div className="relative z-[1]">
      <CategoryFilterDrawer
        open={drawerOpen}
        categories={categories}
        value={picked}
        onClose={() => setDrawerOpen(false)}
        onApply={(next) => {
          if (next.includes('성인') && !hasConfirmedAdult()) {
            setPendingAdult(next);
            setAdultOpen(true);
            return;
          }
          patchParams({ category: next.length ? next.join(',') : 'all', sort: 'score' });
        }}
      />
      <AdultConfirmDialog
        open={adultOpen}
        onCancel={() => {
          setAdultOpen(false);
          // 성인 확인을 안 하면 성인만 빼고 적용
          if (pendingAdult) {
            const rest = pendingAdult.filter((c) => c !== '성인');
            patchParams({ category: rest.length ? rest.join(',') : 'all', sort: 'score' });
            setPendingAdult(null);
          }
        }}
        onConfirm={() => {
          setAdultOpen(false);
          const next = pendingAdult ?? ['성인'];
          setPendingAdult(null);
          patchParams({ category: next.join(','), sort: 'score' });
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

      <div className="min-h-0 flex-1">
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
    impersonation: c.impersonation,
    createdAt: '',
    username: c.username ? c.username.replace(/^@/, '') : null,
    memberCount: c.participantsCount,
    createdOn: c.createdOn ?? null,
    posts7d: c.posts7d ?? null,
  } as Channel;
}
