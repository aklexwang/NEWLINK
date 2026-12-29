import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NewLinkLogo } from '../components/NewLinkLogo';
import { UmbraSky, UmbraSkyTail, UmbraPlane, useUmbraHeadHeight } from '../components/UmbraSky';
import { openSideDrawer } from "../utils/sideDrawer";
import { getBanners, type PublicBanner } from "../api/ads";
import { BannerCarousel } from "../components/BannerCarousel";
import { Link, useNavigate } from "react-router-dom";
import { getMyFavorites } from "../api/channels";
import {
  AdultConfirmDialog,
  hasConfirmedAdult,
} from "../components/AdultConfirmDialog";
import { CategoryFilterDrawer } from "../components/CategoryFilterDrawer";
import { NoticeButton } from "../components/NoticePanel";
import { onOpenFeedFilter, setFeedGear } from "../utils/feedGear";
import { Settings } from "lucide-react";
import { getRankingCategories } from "../api/ranking";
import type { RankingCategoryItem } from "../types/ranking";
import { ChannelList } from "../components/ChannelList";
import { useCategories } from "../hooks/useCategories";
import { useMyFavorites } from "../hooks/useMyFavorites";
import { useMyRecommendations } from "../hooks/useMyRecommendations";
import { useAuth } from "../providers/AuthProvider";
import { hapticSuccess, notifyUser, useTelegram } from "../hooks/useTelegram";
import type { Channel } from "../types/channel";

export function FavoritesPage() {
  const navigate = useNavigate();
  const headRef = useRef<HTMLDivElement>(null);
  useUmbraHeadHeight(headRef);
  const { webApp, isLocalBrowser } = useTelegram();
  const { user, status: authStatus } = useAuth();
  const { searchCategories } = useCategories();
  const {
    recommendedIds,
    recommend,
    load: loadRecommended,
  } = useMyRecommendations();
  const {
    favoriteIds,
    load: loadFavoriteIds,
    removeFromFavorites,
  } = useMyFavorites();

  // 골라보기: 여러 카테고리 (비어 있으면 전체)
  const [picked, setPicked] = useState<string[]>([]);
  // 즐겨찾기 배너 광고 (12/16): 맨 위, 홈 배너와 같은 크기
  const [bannerAds, setBannerAds] = useState<{
    rotateSeconds: number;
    banners: PublicBanner[];
  } | null>(null);
  useEffect(() => {
    getBanners({ place: "favorites" })
      .then(setBannerAds)
      .catch(() => undefined);
  }, []);
  const [pendingAdult, setPendingAdult] = useState<string[] | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  /** 전체 · 채널 · 그룹 */
  const [typeTab, setTypeTab] = useState<"" | "channel" | "group">("");
  const [adultOpen, setAdultOpen] = useState(false);
  /** 즐겨찾기 전체 (카테고리는 화면에서 걸러 보여 준다) */
  const [allChannels, setAllChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  /** 카테고리 화면과 같은 아이콘·이름을 쓰기 위한 목록 */
  const [baseCategories, setBaseCategories] = useState<RankingCategoryItem[]>(
    [],
  );

  useEffect(() => {
    getRankingCategories()
      .then(setBaseCategories)
      .catch(() => setBaseCategories([]));
  }, []);

  const isLoggedIn = authStatus === "authenticated" && Boolean(user);

  const loadList = useCallback(async () => {
    if (!isLoggedIn) {
      setAllChannels([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const items = await getMyFavorites();
      setAllChannels(items);
    } catch {
      setAllChannels([]);
      notifyUser(webApp, isLocalBrowser, "즐겨찾기를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, webApp, isLocalBrowser]);

  useEffect(() => {
    if (authStatus === "loading") return;
    if (!isLoggedIn) {
      setLoading(false);
      return;
    }
    void loadList();
    void loadFavoriteIds();
  }, [authStatus, isLoggedIn, loadList, loadFavoriteIds]);

  // 카테고리 화면과 같은 선택 상자: 숫자는 "내 즐겨찾기 수", 즐겨찾기가 있는 카테고리만 보인다
  const pickerCategories = useMemo<RankingCategoryItem[]>(() => {
    const counts = new Map<string, number>();
    for (const channel of allChannels) {
      const name = channel.category || "기타";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const base = baseCategories.filter((c) => c.id !== "all");
    const known = new Set(base.map((c) => c.name));
    const rows: RankingCategoryItem[] = base.map((c) => ({
      ...c,
      count: counts.get(c.name) ?? 0,
    }));
    for (const [name, count] of counts) {
      if (!known.has(name)) rows.push({ id: name, name, emoji: "📁", count });
    }
    const allRow = baseCategories.find((c) => c.id === "all");
    return [
      {
        id: "all",
        name: allRow?.name ?? "전체",
        emoji: allRow?.emoji ?? "🏆",
        iconUrl: allRow?.iconUrl,
        count: allChannels.length,
      },
      ...rows,
    ];
  }, [allChannels, baseCategories]);

  const channels = useMemo(() => {
    const set = new Set(picked);
    return allChannels.filter(
      (c) =>
        (!picked.length || set.has(c.category || "기타")) &&
        (!typeTab || (c.linkType ?? "channel") === typeTab),
    );
  }, [allChannels, picked, typeTab]);

  const handleRecommend = async (id: string) => {
    if (recommendedIds.has(id)) {
      notifyUser(webApp, isLocalBrowser, "이미 추천한 채널/그룹입니다.");
      return;
    }
    try {
      await recommend(id);
      hapticSuccess(webApp, isLocalBrowser);
    } catch {
      notifyUser(
        webApp,
        isLocalBrowser,
        "이미 추천했거나 추천 처리에 실패했습니다.",
      );
      await loadRecommended();
    }
  };

  // 즐겨찾기 화면의 [해제]는 항상 "해제" — 누르는 즉시 목록에서 빠진다
  const handleToggleFavorite = async (id: string) => {
    const removed = allChannels.find((c) => c.id === id);
    setAllChannels((prev) => prev.filter((c) => c.id !== id));
    try {
      await removeFromFavorites(id);
      hapticSuccess(webApp, isLocalBrowser);
    } catch {
      notifyUser(webApp, isLocalBrowser, "즐겨찾기 해제에 실패했습니다.");
      if (removed)
        setAllChannels((prev) =>
          prev.some((c) => c.id === id) ? prev : [removed, ...prev],
        );
      await loadFavoriteIds();
    }
  };

  // 폰(전체화면)에서는 톱니가 텔레그램 막대로 올라간다 — 그 톱니에 이 화면 설정을 연결 (12/29)
  useEffect(() => {
    setFeedGear({
      visible: true,
      on: picked.length > 0,
      label: picked.length ? picked.join(", ") : "즐겨찾은 카테고리",
    });
  }, [picked]);
  useEffect(() => () => setFeedGear({ visible: false, on: false, label: "" }), []);
  useEffect(() => onOpenFeedFilter(() => setDrawerOpen(true)), []);

  if (authStatus === "loading") {
    return (
      <div className="flex min-h-[calc(100dvh-68px)] items-center justify-center">
        <p className="text-sm text-tg-hint">확인 중…</p>
      </div>
    );
  }

  if (!isLoggedIn) {
    return (
      <div className="flex min-h-[calc(100dvh-68px)] flex-col px-4 pt-8">
        <h1 className="text-[22px] font-bold tracking-tight text-tg-text">
          즐겨찾기
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-tg-hint">
          즐겨찾기는 회원 로그인 후 이용할 수 있습니다.
        </p>
        <Link
          to="/my"
          onClick={(e) => {
            e.preventDefault();
            openSideDrawer("my");
          }}
          className="mt-6 inline-flex items-center justify-center rounded-2xl bg-tg-button px-4 py-3 text-sm font-semibold text-tg-button-text"
        >
          MY에서 로그인하기
        </Link>
      </div>
    );
  }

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
          aria-label={
            picked.length
              ? `즐겨찾은 카테고리: ${picked.length}개 고름`
              : "즐겨찾은 카테고리"
          }
          title="즐겨찾은 카테고리"
          className={`relative flex h-8 w-8 shrink-0 items-center justify-center active:scale-95 ${
            picked.length ? "text-[#ff4d4f]" : "text-[var(--nl-day)]"
          }`}
        >
          <Settings size={23} strokeWidth={2} />
          {picked.length > 0 && (
            <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-[#ff4d4f]" />
          )}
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
      {bannerAds && bannerAds.banners.length > 0 ? (
        <div className="px-4 pt-3 pb-0">
          <BannerCarousel
            banners={bannerAds.banners}
            rotateSeconds={bannerAds.rotateSeconds}
          />
        </div>
      ) : (
        <div className="pt-1" />
      )}

      {/* 전체 · 채널 · 그룹 (카테고리 화면과 같은 모양) */}
      {/* [전체|채널|그룹] + ⚙ 한 줄 (제목 줄 없음, 12/15) */}
      {/* 사진 속 검은 알약이 이 줄의 배경이 된다 (12/27) */}
      <div className="px-4 pt-2 pb-3">
        <div className="flex h-[42px] items-center rounded-[21px] px-[5px]">
        <div className="flex h-[34px] flex-1 items-stretch">
          {(
            [
              { id: "", label: "전체" },
              { id: "channel", label: "채널" },
              { id: "group", label: "그룹" },
            ] as const
          ).map((item) => {
            const active = typeTab === item.id;
            return (
              <button
                key={item.id || "all"}
                type="button"
                onClick={() => setTypeTab(item.id)}
                className={`flex-1 rounded-full text-[15px] font-bold leading-none ${
                  active
                    ? "bg-[var(--nl-day)] text-[var(--nl-day-text)] shadow-sm"
                    : "text-white"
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
      <CategoryFilterDrawer
        instant
        open={drawerOpen}
        // 즐겨찾기한 방이 있는 카테고리만 (없는 분야 카드는 아예 안 보임)
        categories={pickerCategories.filter(
          (c) => c.id !== "all" && c.count > 0,
        )}
        value={picked}
        onClose={() => setDrawerOpen(false)}
        onApply={(next) => {
          if (next.includes("성인") && !hasConfirmedAdult()) {
            setPendingAdult(next);
            setAdultOpen(true);
            return;
          }
          setPicked(next);
        }}
      />
      <AdultConfirmDialog
        open={adultOpen}
        onCancel={() => {
          setAdultOpen(false);
          if (pendingAdult) setPicked(pendingAdult.filter((c) => c !== "성인"));
          setPendingAdult(null);
        }}
        onConfirm={() => {
          setAdultOpen(false);
          setPicked(pendingAdult ?? ["성인"]);
          setPendingAdult(null);
        }}
      />
      {/* 머리 아래로 이어지는 구름: 목록이 그 위를 지나간다 */}
      <div className="sticky z-0 h-0" style={{ top: 'calc(var(--nl-safe-top, 0px) + var(--nl-headh, 0px))' }}>
        <UmbraSkyTail src="/umbra/sun-nopill.webp" width="160%" shift={-100} height={420} />
      </div>
      <div className="relative z-[1]">

      {!loading && allChannels.length === 0 ? (
        // 12/18 사장님 A안: 즐겨찾기가 하나도 없을 때 — 큰 별 + 안내 + [방 찾으러 가기]
        <div className="flex flex-col items-center px-6 pt-14 pb-10 text-center">
          <div className="flex h-[76px] w-[76px] items-center justify-center rounded-full bg-[rgba(135,116,224,0.16)] text-[36px]">
            ⭐
          </div>
          <p className="mt-4 text-[17px] font-bold text-nl-text">
            아직 즐겨찾기가 없어요
          </p>
          <p className="mt-1.5 text-[14px] leading-[1.6] text-nl-muted">
            마음에 드는 방에서 ⭐를 누르면
            <br />
            여기에 모아 볼 수 있어요
          </p>
          <Link
            to="/"
            className="mt-6 inline-flex h-11 items-center rounded-2xl px-6 text-[15px] font-bold text-[var(--nl-day-text)] active:scale-[0.98]"
            style={{ background: "var(--nl-day)" }}
          >
            🔍 방 찾으러 가기
          </Link>
        </div>
      ) : (
        <ChannelList
          channels={channels}
          isLoading={loading}
          recommendedIds={recommendedIds}
          favoriteIds={favoriteIds}
          categoryEmojis={searchCategories}
          onRecommend={handleRecommend}
          onToggleFavorite={handleToggleFavorite}
          removeMode
          sectionTitle=""
          emptyMessage={
            picked.length
              ? "이 카테고리에 저장한 항목이 없습니다."
              : "아직 즐겨찾기가 없습니다. 검색 결과에서 ⭐를 눌러 추가해 보세요."
          }
        />
      )}
      </div>
    </div>
  );
}
