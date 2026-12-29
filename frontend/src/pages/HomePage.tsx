import { useIsDeadLink } from "../utils/deadLinks";
import {
  IMPERSONATION_CHILDREN_ABOVE,
  ImpersonationTag,
  ImpersonationTape,
} from "../components/ImpersonationTape";
import { reportFeedReady } from "../utils/rum";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { InitialAvatar } from "../components/InitialAvatar";
import { isBlankAvatarImage } from "../utils/avatarFallback";
import { useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { searchChannels } from "../api/channels";
import { PostSearchResults } from "../components/PostSearchResults";
import { countPosts } from "../api/postSearch";
import { feedGroupLabel } from "../utils/feedGroups";
import { FeedFilterSheet } from "../components/FeedFilterSheet";
import { getFeedPrefs, saveFeedPrefs, type FeedPrefs } from "../api/stats";
import { getHomeFeed, type HomeFeedItem } from "../api/stats";
import { ChannelList } from "../components/ChannelList";
import { PublicPrivateBadge } from "../components/PublicPrivateBadge";
import { NewLinkLogo } from "../components/NewLinkLogo";
import { FeedGearButton } from "../components/FeedGearButton";
import { TextAdMarquee } from "../components/TextAdMarquee";
import { onOpenFeedFilter, setFeedGear } from "../utils/feedGear";
import { openSideDrawer } from "../utils/sideDrawer";
import { useFeedView } from "../utils/feedView";
import { FeedViewButton } from "../components/FeedViewButton";
import { NoticeButton } from "../components/NoticePanel";
import {
  OwnPostPreview,
  TelegramPostEmbed,
} from "../components/TelegramPostView";
import {
  isIosDevice,
  MEDIA_LABEL,
  MEDIA_ONLY_LABEL,
  TG_PATH,
} from "../utils/telegramPost";
import { BannerCarousel } from "../components/BannerCarousel";
import { UmbraPlane, UmbraSky, UmbraSkyTail } from "../components/UmbraSky";
import {
  getBanners,
  getFeedAds,
  type PublicBanner,
  type PublicFeedAd,
} from "../api/ads";
import { FeedAdSlot } from "../components/FeedAdSlot";
import { SearchBar } from "../components/SearchBar";
import { useCategories } from "../hooks/useCategories";
import { useMyFavorites } from "../hooks/useMyFavorites";
import { useMyRecommendations } from "../hooks/useMyRecommendations";
import {
  hapticSuccess,
  notifyUser,
  openRoomLink,
  useTelegram,
} from "../hooks/useTelegram";
import { trackTelegramOpen } from "../api/opens";
import { channelDetailPath } from "../utils/channelDetailPath";
import { useAuth } from "../providers/AuthProvider";
import { HOME_RESET_EVENT } from "../utils/homeReset";
import type { Channel } from "../types/channel";
import { getChannelAvatarSources } from "../utils/channelAvatar";
import { formatRelativeKo } from "../utils/formatCount";
import { formatMembers } from "../utils/memberDisplay";
import { BLOCKED_SEARCH_MESSAGE } from "../utils/searchMessage";
import { openLoginPrompt } from "../utils/loginPrompt";

type HomeView = "dash" | "search";
type SearchType = "all" | "channel" | "group";
type FeedType = "channel" | "all" | "group";

const SUGGEST_LIMIT = 8;
const SUGGEST_DEBOUNCE_MS = 200;

function Avatar({
  channel,
  size = "md",
}: {
  channel: { avatarUrl?: string | null; link: string; title: string };
  size?: "xs" | "sm" | "md" | "lg" | "thread";
}) {
  const sources = useMemo(() => getChannelAvatarSources(channel), [channel]);
  const [i, setI] = useState(0);
  const [failed, setFailed] = useState(false);
  const src = failed ? undefined : sources[i];
  const box =
    size === "lg"
      ? "h-14 w-14 rounded-2xl"
      : size === "sm"
        ? "h-7 w-7 rounded-lg"
        : size === "xs"
          ? "h-[22px] w-[22px] rounded-full"
          : size === "thread"
            ? "h-9 w-9 rounded-full"
            : "h-11 w-11 rounded-full";
  return (
    <div
      className={`${box} shrink-0 overflow-hidden bg-nl-elev ring-1 ring-nl-line`}
    >
      {src ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover"
          onLoad={(event) => {
            if (!isBlankAvatarImage(event.currentTarget)) return;
            if (i + 1 < sources.length) setI((n) => n + 1);
            else setFailed(true);
          }}
          onError={() => {
            // 모든 주소가 실패하면 깨진 그림 대신 머리글자
            if (i + 1 < sources.length) setI((n) => n + 1);
            else setFailed(true);
          }}
        />
      ) : (
        <InitialAvatar
          title={channel.title}
          seed={channel.link}
          textClass={
            size === "lg"
              ? "text-[18px]"
              : size === "sm" || size === "thread"
                ? "text-[11px]"
                : size === "xs"
                  ? "text-[8px]"
                  : "text-[15px]"
          }
        />
      )}
    </div>
  );
}

/**
 * 검색 결과에서 방에 들어갔다가 [뒤로]를 누르면 홈이 아니라 그 검색 결과로 돌아오게 (12/16).
 * 방에 들어갈 때 검색 화면을 기억해 두고, 뒤로(POP)로 돌아오면 그대로 꺼내 쓴다.
 */
type SearchSnapshot = {
  query: string;
  searchType: SearchType;
  keyword: string;
  list: Channel[];
  total: number | null;
  page: number;
  totalPages: number;
  resultTab: "rooms" | "posts";
  blockedMessage: string | null;
  scrollY: number;
};
let searchSnapshot: SearchSnapshot | null = null;
/** 새로고침(새 버전 받기 등)이 지나가도 남게 이 탭 저장소에도 같이 둔다 (12/16) */
const SNAP_KEY = "nl.homeSearchSnapshot";
function saveSearchSnapshot(snap: SearchSnapshot | null) {
  searchSnapshot = snap;
  try {
    if (snap) sessionStorage.setItem(SNAP_KEY, JSON.stringify(snap));
    else sessionStorage.removeItem(SNAP_KEY);
  } catch {
    /* 못 남겨도 메모리에는 있음 */
  }
}
function takeSearchSnapshot(): SearchSnapshot | null {
  let snap = searchSnapshot;
  if (!snap) {
    try {
      const raw = sessionStorage.getItem(SNAP_KEY);
      snap = raw ? (JSON.parse(raw) as SearchSnapshot) : null;
    } catch {
      snap = null;
    }
  }
  return snap;
}

export function HomePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  // 뒤로 돌아온 경우에만 기억해 둔 검색 화면을 꺼낸다 (홈 버튼 등으로 새로 오면 버림)
  const [restored] = useState<SearchSnapshot | null>(() => {
    const snap = navigationType === "POP" ? takeSearchSnapshot() : null;
    saveSearchSnapshot(null);
    return snap;
  });
  const { webApp, isLocalBrowser } = useTelegram();
  const { user, status: authStatus } = useAuth();
  const { searchCategories } = useCategories();
  const {
    recommendedIds,
    load: loadRecommended,
    recommend,
  } = useMyRecommendations();
  const {
    favoriteIds,
    load: loadFavoriteIds,
    toggleFavorite,
  } = useMyFavorites();
  // 홈 배너 광고(텔레그램 방 광고 아이콘 줄 대신)
  const [bannerAds, setBannerAds] = useState<{
    rotateSeconds: number;
    banners: PublicBanner[];
  } | null>(null);
  useEffect(() => {
    let cancelled = false;
    getBanners()
      .then((data) => {
        if (!cancelled) setBannerAds(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const [query, setQuery] = useState(restored?.query ?? "");
  const [searchType, setSearchType] = useState<SearchType>(
    restored?.searchType ?? "all",
  );
  const [view, setView] = useState<HomeView>(restored ? "search" : "dash");
  const [searchChannelsList, setSearchChannelsList] = useState<Channel[]>(
    restored?.list ?? [],
  );
  /** 검색 결과 전체 개수와 더 보기용 다음 페이지 */
  const [searchTotal, setSearchTotal] = useState<number | null>(
    restored?.total ?? null,
  );
  const [searchPage, setSearchPage] = useState(restored?.page ?? 1);
  const [searchTotalPages, setSearchTotalPages] = useState(
    restored?.totalPages ?? 1,
  );
  const [searchKeyword, setSearchKeyword] = useState(restored?.keyword ?? "");
  const [searchMoreLoading, setSearchMoreLoading] = useState(false);
  // 12/18: 검색 결과 배너 광고 (검색어마다 맞는 광고)
  const [searchBannerAds, setSearchBannerAds] = useState<{
    rotateSeconds: number;
    banners: PublicBanner[];
  } | null>(null);
  useEffect(() => {
    if (view !== "search" || !searchKeyword) return;
    let cancelled = false;
    getBanners({ place: "search", q: searchKeyword })
      .then((data) => {
        if (!cancelled) setSearchBannerAds(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [view, searchKeyword]);
  const [searchLoading, setSearchLoading] = useState(false);
  /** 검색 결과: 방 / 글(방 안 글 속 이름·단어 — 로그인 회원만) */
  const [resultTab, setResultTab] = useState<"rooms" | "posts">(
    restored?.resultTab ?? "rooms",
  );
  /** "글내용" 탭 숫자 (null = 2글자 미만이라 안 셈) */
  const [postCount, setPostCount] = useState<{
    count: number | null;
    cap: number;
  } | null>(null);
  const [suggestions, setSuggestions] = useState<Channel[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  /** 금지어로 막힌 검색일 때 서버가 준 안내 문구 (검색 결과 화면) */
  const [blockedMessage, setBlockedMessage] = useState<string | null>(
    restored?.blockedMessage ?? null,
  );
  /** 입력 중 자동완성이 금지어에 걸렸을 때 안내 문구 */
  const [suggestBlockedMessage, setSuggestBlockedMessage] = useState<
    string | null
  >(null);
  const suggestRequestId = useRef(0);

  /** 맨 위 한 줄: 이번 주 상위 채널을 1위부터 돌아가며 보여 준다 */

  // 홈 피드는 채널만 (그룹은 글을 저장하지 않아 보여 줄 글이 없음)
  const feedType: FeedType = "channel";
  const [feed, setFeed] = useState<HomeFeedItem[]>([]);
  // 피드 광고 (12/16): interval 개마다 한 칸, 켜진 광고를 순서대로 돌려 가며
  const [feedAds, setFeedAds] = useState<{
    interval: number;
    items: PublicFeedAd[];
  }>({ interval: 5, items: [] });
  useEffect(() => {
    getFeedAds()
      .then(setFeedAds)
      .catch(() => undefined);
  }, []);
  /** 회원 피드 필터 (로그인 회원만). null = 아직 안 불러옴 */
  const [feedPrefs, setFeedPrefsState] = useState<FeedPrefs | null>(() => {
    // 앱을 열자마자 내 필터로 피드를 그리려고 마지막 필터를 기억해 둔다 (로그인 확인 기다리지 않음)
    try {
      const raw = localStorage.getItem(FEED_PREFS_KEY);
      return raw ? (JSON.parse(raw) as FeedPrefs) : null;
    } catch {
      return null;
    }
  });
  const setFeedPrefs = useCallback((p: FeedPrefs | null) => {
    setFeedPrefsState(p);
    try {
      if (p) localStorage.setItem(FEED_PREFS_KEY, JSON.stringify(p));
      else localStorage.removeItem(FEED_PREFS_KEY);
    } catch {
      // 무시
    }
  }, []);
  const [filterOpen, setFilterOpen] = useState(false);
  const [feedCursor, setFeedCursor] = useState<string | null>(null);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedMore, setFeedMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const isLoggedIn = authStatus === "authenticated" && Boolean(user);

  // 회원 피드 필터: 로그인하면 서버에 저장된 필터를 불러온다 (로그아웃이면 필터 없음)
  useEffect(() => {
    if (authStatus === "loading") return;
    if (!isLoggedIn) {
      setFeedPrefs(null);
      return;
    }
    let alive = true;
    getFeedPrefs()
      .then((p) => alive && setFeedPrefs(p))
      .catch(() => alive && setFeedPrefs({ categories: [], days: 0 }));
    return () => {
      alive = false;
    };
  }, [isLoggedIn, authStatus, setFeedPrefs]);
  // 로그인 확인 중에는 기억해 둔 필터를 그대로 쓴다 (로그아웃이 확인되면 필터 없음)
  // 12/16: 날짜 고르기는 없앴다 → 예전에 골라 둔 날짜도 무시하고 항상 전체 기간
  const activePrefs = useMemo(
    () =>
      authStatus === "guest" || !feedPrefs ? null : { ...feedPrefs, days: 0 },
    [authStatus, feedPrefs],
  );
  const activePrefsKey = activePrefs
    ? `${activePrefs.categories.join("|")}:${activePrefs.days}`
    : "";
  const filterOn = Boolean(
    activePrefs && (activePrefs.categories.length || activePrefs.days),
  );
  const filterLabel = activePrefs
    ? [
        feedGroupLabel(activePrefs.categories),
        activePrefs.days === 1
          ? "오늘"
          : activePrefs.days
            ? `${activePrefs.days}일`
            : "",
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const openFeedFilter = () => {
    if (!isLoggedIn) {
      openLoginPrompt({
        reason: "텔레그램으로 시작하면 보고 싶은 글만 골라 볼 수 있어요",
        onSuccess: () => setFilterOpen(true),
      });
      return;
    }
    setFilterOpen(true);
  };

  // 위쪽 줄 톱니(피드 설정)에 지금 상태를 알리고, 톱니를 누르면 필터를 연다
  useEffect(() => {
    setFeedGear({ visible: true, on: filterOn, label: filterLabel });
  }, [filterOn, filterLabel]);
  useEffect(
    () => () => setFeedGear({ visible: false, on: false, label: "" }),
    [],
  );
  const openFeedFilterRef = useRef(openFeedFilter);
  useEffect(() => {
    openFeedFilterRef.current = openFeedFilter;
  });
  useEffect(() => onOpenFeedFilter(() => openFeedFilterRef.current()), []);

  const resetToHome = useCallback(() => {
    setQuery("");
    setSearchChannelsList([]);
    setSuggestions([]);
    setShowSuggestions(false);
    setBlockedMessage(null);
    setSuggestBlockedMessage(null);
    setView("dash");
  }, []);

  useEffect(() => {
    window.addEventListener(HOME_RESET_EVENT, resetToHome);
    return () => window.removeEventListener(HOME_RESET_EVENT, resetToHome);
  }, [resetToHome]);

  useEffect(() => {
    setPostCount(null);
    if (!searchKeyword) return;
    let alive = true;
    countPosts(searchKeyword)
      .then((r) => alive && setPostCount(r))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [searchKeyword]);

  const closeSuggestions = useCallback(() => setShowSuggestions(false), []);
  /** 자동완성에서 고른 글자는 다시 자동완성을 띄우지 않는다 */
  // 뒤로 돌아와 검색어를 다시 채운 경우엔 자동완성 목록을 띄우지 않는다 (12/16)
  const skipSuggestFor = useRef<string | null>(restored?.query.trim() || null);

  const loadSearch = useCallback(
    // record=false 는 추천 후 목록 새로고침처럼 사용자가 새로 검색한 게 아닌 경우
    async (keyword: string, record = true) => {
      setSearchLoading(true);
      setShowSuggestions(false);
      try {
        const result = await searchChannels({
          q: keyword,
          type: searchType === "all" ? undefined : searchType,
          record,
        });
        setSearchChannelsList(result.items);
        setSearchTotal(
          result.blocked ? 0 : (result.total ?? result.items.length),
        );
        setSearchPage(result.page ?? 1);
        setSearchTotalPages(result.totalPages ?? 1);
        setSearchKeyword(keyword);
        setResultTab("rooms");
        setBlockedMessage(
          result.blocked ? (result.message ?? BLOCKED_SEARCH_MESSAGE) : null,
        );
        setView("search");
      } catch {
        notifyUser(webApp, isLocalBrowser, "검색 결과를 불러오지 못했습니다.");
        setSearchChannelsList([]);
        setSearchTotal(null);
        setBlockedMessage(null);
        setView("search");
      } finally {
        setSearchLoading(false);
      }
    },
    [webApp, isLocalBrowser, searchType],
  );

  const loadMoreSearch = useCallback(async () => {
    if (searchMoreLoading || searchPage >= searchTotalPages || !searchKeyword)
      return;
    setSearchMoreLoading(true);
    try {
      const result = await searchChannels({
        q: searchKeyword,
        type: searchType === "all" ? undefined : searchType,
        page: searchPage + 1,
      });
      setSearchChannelsList((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        return [...prev, ...result.items.filter((c) => !seen.has(c.id))];
      });
      setSearchPage(result.page ?? searchPage + 1);
      setSearchTotalPages(result.totalPages ?? searchTotalPages);
    } catch {
      notifyUser(webApp, isLocalBrowser, "검색 결과를 더 불러오지 못했습니다.");
    } finally {
      setSearchMoreLoading(false);
    }
  }, [
    searchMoreLoading,
    searchPage,
    searchTotalPages,
    searchKeyword,
    searchType,
    webApp,
    isLocalBrowser,
  ]);

  useEffect(() => {
    const resetAt = (location.state as { homeResetAt?: number } | null)
      ?.homeResetAt;
    if (!resetAt) return;
    resetToHome();
  }, [location.state, resetToHome]);

  useEffect(() => {
    const keyword = query.trim();
    if (skipSuggestFor.current !== null && skipSuggestFor.current === keyword) {
      skipSuggestFor.current = null;
      suggestRequestId.current += 1;
      setSuggestionsLoading(false);
      setShowSuggestions(false);
      return;
    }
    skipSuggestFor.current = null;
    if (!keyword) {
      suggestRequestId.current += 1;
      setSuggestions([]);
      setSuggestBlockedMessage(null);
      setSuggestionsLoading(false);
      setShowSuggestions(false);
      return;
    }
    setShowSuggestions(true);
    setSuggestionsLoading(true);
    const requestId = ++suggestRequestId.current;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await searchChannels({
            q: keyword,
            type: searchType === "all" ? undefined : searchType,
          });
          if (requestId !== suggestRequestId.current) return;
          setSuggestions(result.items.slice(0, SUGGEST_LIMIT));
        } catch {
          if (requestId !== suggestRequestId.current) return;
          setSuggestions([]);
        } finally {
          if (requestId === suggestRequestId.current)
            setSuggestionsLoading(false);
        }
      })();
    }, SUGGEST_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query, searchType]);

  const loadFeed = useCallback(
    async (reset: boolean) => {
      if (reset) setFeedLoading(true);
      else setFeedMore(true);
      try {
        const page = await getHomeFeed({
          type: feedType,
          cursor: reset ? undefined : (feedCursor ?? undefined),
          limit: 20,
          prefs: activePrefs,
        });
        setFeed((prev) => (reset ? page.items : [...prev, ...page.items]));
        setFeedCursor(page.nextCursor);
      } catch {
        if (reset) setFeed([]);
      } finally {
        setFeedLoading(false);
        setFeedMore(false);
      }
    },
    [feedType, feedCursor, activePrefsKey],
  );

  useEffect(() => {
    setFeed([]);
    setFeedCursor(null);
    void (async () => {
      setFeedLoading(true);
      try {
        const page = await getHomeFeed({
          type: feedType,
          limit: 20,
          prefs: activePrefs,
        });
        setFeed(page.items);
        setFeedCursor(page.nextCursor);
        // 회원 체감 속도: 앱을 연 뒤 피드 첫 화면이 그려지기까지 (다음 그리기 뒤에 잰다)
        if (page.items.length)
          requestAnimationFrame(() =>
            requestAnimationFrame(() => reportFeedReady()),
          );
      } catch {
        setFeed([]);
      } finally {
        setFeedLoading(false);
      }
    })();
  }, [feedType, activePrefsKey]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !feedCursor) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !feedMore && !feedLoading) {
          void loadFeed(false);
        }
      },
      { rootMargin: "120px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [feedCursor, feedMore, feedLoading, loadFeed]);

  const handleQueryChange = (value: string) => {
    // 검색어를 지워도 검색 화면은 그대로 (새 검색어로 바로 다시 검색). 홈 피드로는 아래 홈 버튼으로
    setQuery(value);
    if (value.trim()) setShowSuggestions(true);
  };

  const handleSearch = () => {
    const keyword = query.trim();
    if (!keyword) {
      // 빈 칸으로 [검색]: 검색 화면에서는 그대로 두고, 홈에서는 아무 일 없음
      if (view !== "search") resetToHome();
      return;
    }
    void loadSearch(keyword);
  };

  const handleSelectSuggestion = (channel: Channel) => {
    skipSuggestFor.current = channel.title.trim();
    setShowSuggestions(false);
    setQuery(channel.title);
    void loadSearch(channel.title);
  };

  const handleRecommend = async (id: string) => {
    if (recommendedIds.has(id)) {
      notifyUser(webApp, isLocalBrowser, "이미 추천한 채널/그룹입니다.");
      return;
    }
    try {
      await recommend(id);
      await loadSearch(query.trim(), false);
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

  const handleToggleFavorite = async (id: string) => {
    if (authStatus === "loading") return;
    if (!isLoggedIn) {
      openLoginPrompt({
        reason: "로그인하면 즐겨찾기가 저장돼요",
        onSuccess: async () => {
          await toggleFavorite(id).catch(() => undefined);
        },
      });
      return;
    }
    try {
      await toggleFavorite(id);
      hapticSuccess(webApp, isLocalBrowser);
    } catch {
      notifyUser(webApp, isLocalBrowser, "즐겨찾기 변경에 실패했습니다.");
      await loadFavoriteIds();
    }
  };

  const goChannel = (item: {
    id?: string;
    username: string | null;
    link?: string;
  }) => {
    const path = channelDetailPath({
      id: item.id,
      username: item.username,
      link: item.link,
    });
    if (path) navigate(path);
  };

  // 검색 화면에서 다른 화면(방 상세 등)으로 나갈 때 그 모습을 기억해 둔다
  const latestSearch = useRef<Omit<SearchSnapshot, "scrollY"> | null>(null);
  const searchScrollY = useRef(0);
  useEffect(() => {
    latestSearch.current =
      view === "search"
        ? {
            query,
            searchType,
            keyword: searchKeyword,
            list: searchChannelsList,
            total: searchTotal,
            page: searchPage,
            totalPages: searchTotalPages,
            resultTab,
            blockedMessage,
          }
        : null;
  });
  useEffect(() => {
    const onScroll = () => {
      searchScrollY.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      const snap = latestSearch.current;
      saveSearchSnapshot(
        snap ? { ...snap, scrollY: searchScrollY.current } : null,
      );
    };
  }, []);

  // 검색 결과로 돌아왔으면 보던 자리까지 내려 준다
  useEffect(() => {
    if (!restored) return;
    const y = restored.scrollY;
    requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
      requestAnimationFrame(() =>
        window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior }),
      );
    });
  }, [restored]);

  const searchBarProps = {
    value: query,
    onChange: handleQueryChange,
    onSearch: handleSearch,
    isLoading: searchLoading,
    variant: "dashboard" as const,
    placeholder: "검색어를 입력해주세요.",
    linkType: searchType,
    onLinkTypeChange: setSearchType,
    suggestions,
    suggestionsLoading,
    blockedMessage: suggestBlockedMessage,
    showSuggestions,
    onSelectSuggestion: handleSelectSuggestion,
    onCloseSuggestions: closeSuggestions,
  };

  const searchHeadRef = useRef<HTMLDivElement>(null);
  const searchBarRowRef = useRef<HTMLDivElement>(null);
  const [searchGap, setSearchGap] = useState(12);

  /** 검색 화면: 고정 머리 아래 끝에서 검색창 아래 끝까지의 거리를 재서 사진을 맞춘다 (12/27) */
  useEffect(() => {
    const head = searchHeadRef.current;
    const row = searchBarRowRef.current;
    if (!head || !row) return;
    const apply = () => {
      const h = head.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      setSearchGap(Math.max(0, Math.round(h.bottom - r.bottom)));
      document.documentElement.style.setProperty("--nl-headh", `${Math.round(h.height)}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(head);
    ro.observe(row);
    return () => ro.disconnect();
  });

  /**
   * 고정 머리(로고·배너·검색창)의 높이를 --nl-headh 에 담아 둔다.
   * 그 아래에 구름을 붙여 두기 위해서다 (12/27).
   */
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-feed-top]");
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty("--nl-headh", `${Math.round(el.getBoundingClientRect().height)}px`);
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  });

  const header = (
    <header className="sticky top-[var(--nl-safe-top)] z-30">
      <div className="nl-hide-fs relative flex h-[52px] items-center justify-center px-2">
        <button
          type="button"
          onClick={resetToHome}
          aria-label="홈"
          className="flex items-center"
        >
          <NewLinkLogo compact />
        </button>
        {/* 오른쪽: 공지 종 · 피드 설정 톱니 (폰 전체 화면 위쪽 줄과 같은 순서) */}
        <div className="absolute right-3 flex items-center gap-1.5">
          <NoticeButton />
          <FeedGearButton />
        </div>
      </div>
    </header>
  );

  if (view === "search") {
    return (
      <div className="flex min-h-[calc(100dvh-68px)] flex-col bg-nl-bg">
        {/* 광고·검색창·탭 줄을 위에 고정한다 (12/27) */}
        <div ref={searchHeadRef} className="sticky top-[var(--nl-safe-top)] z-30 bg-nl-bg">
        <UmbraSky gap={searchGap} />
        <div className="relative z-[1]">
        {header}
        {searchBannerAds && searchBannerAds.banners.length > 0 && (
          <div className="px-4 pt-1 pb-3">
            <BannerCarousel
              key={searchKeyword}
              banners={searchBannerAds.banners}
              rotateSeconds={searchBannerAds.rotateSeconds}
            />
          </div>
        )}
        <div className="px-4 pt-2 pb-3">
          <div ref={searchBarRowRef}>
            <SearchBar {...searchBarProps} />
          </div>
        </div>
        {!blockedMessage && searchKeyword && (
          <div className="relative z-[2] mx-4 mb-3 flex rounded-2xl bg-nl-card p-1 ring-1 ring-nl-line">
            {(
              [
                [
                  "rooms",
                  `채널·그룹${searchTotal != null ? ` ${searchTotal.toLocaleString("ko-KR")}` : ""}`,
                ],
                [
                  "posts",
                  `게시글${
                    postCount?.count != null
                      ? ` ${postCount.count >= postCount.cap ? `${(postCount.cap - 1).toLocaleString("ko-KR")}+` : postCount.count.toLocaleString("ko-KR")}`
                      : ""
                  }`,
                ],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  if (id === "posts" && !isLoggedIn) {
                    openLoginPrompt({
                      reason:
                        "로그인하면 방 안 글에서 이름·단어까지 찾을 수 있어요",
                      onSuccess: () => setResultTab("posts"),
                    });
                    return;
                  }
                  setResultTab(id);
                }}
                className={`h-10 flex-1 rounded-xl text-[14px] font-semibold transition ${
                  resultTab === id ? "bg-[var(--nl-day)] text-[var(--nl-day-text)]" : "text-nl-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        </div>
        </div>
        {/* 머리 아래로 이어지는 구름: 결과가 그 위를 지나간다 */}
        <div className="sticky z-0 h-0" style={{ top: 'calc(var(--nl-safe-top, 0px) + var(--nl-headh, 0px))' }}>
          <UmbraSkyTail gap={searchGap} height={340} />
        </div>
        <div className="relative z-[1]">
        {resultTab === "posts" && isLoggedIn && searchKeyword ? (
          <PostSearchResults keyword={searchKeyword} />
        ) : (
          <ChannelList
            channels={searchChannelsList}
            isLoading={searchLoading}
            recommendedIds={recommendedIds}
            favoriteIds={favoriteIds}
            categoryEmojis={searchCategories}
            onRecommend={handleRecommend}
            onToggleFavorite={handleToggleFavorite}
            sectionTitle="검색 결과"
            totalCount={
              searchLoading || blockedMessage
                ? undefined
                : (searchTotal ?? undefined)
            }
            footer={
              !searchLoading && searchPage < searchTotalPages ? (
                <div className="px-4 pt-2">
                  <button
                    type="button"
                    disabled={searchMoreLoading}
                    onClick={() => void loadMoreSearch()}
                    className="h-12 w-full rounded-2xl bg-nl-card text-[15px] font-semibold text-nl-text ring-1 ring-nl-line disabled:opacity-60"
                  >
                    {searchMoreLoading
                      ? "불러오는 중…"
                      : `더 보기 (${searchChannelsList.length.toLocaleString("ko-KR")} / ${(searchTotal ?? 0).toLocaleString("ko-KR")})`}
                  </button>
                </div>
              ) : undefined
            }
            emptyMessage={blockedMessage ?? "검색 결과가 없습니다."}
            emptyBlocked={Boolean(blockedMessage)}
            emptyAction={
              blockedMessage ? undefined : (
                <div className="mt-4 rounded-[20px] bg-nl-card p-5 text-center ring-1 ring-nl-line">
                  <p className="text-[15px] font-bold text-nl-text">
                    찾는 방이 아직 없나요?
                  </p>
                  <p className="mt-1 text-[13px] text-nl-muted">
                    링크를 알려 주시면 확인해서 등록해 드려요.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      openSideDrawer("submit", { prefillLink: query.trim() })
                    }
                    className="mt-4 h-11 w-full rounded-xl bg-[var(--nl-day)] text-[14px] font-bold text-[var(--nl-day-text)]"
                  >
                    이 방 제보하기
                  </button>
                </div>
              )
            }
          />
        )}
        </div>
      </div>
    );
  }

  const hasBanner = Boolean(bannerAds && bannerAds.banners.length > 0);
  // 배너 광고는 맨 위(검색창 바로 위)
  const banner = hasBanner && bannerAds && (
    // 12/29: 카테고리·즐겨찾기와 같은 높이에서 배너가 시작하도록 위 여백 4 -> 12px
    <div className="px-4 pt-3 pb-3">
      <BannerCarousel
        banners={bannerAds.banners}
        rotateSeconds={bannerAds.rotateSeconds}
      />
    </div>
  );

  return (
    <div className="flex min-h-[calc(100dvh-68px)] flex-col bg-nl-bg pb-4">
      {/* 로고·배너·검색창만 위에 고정. 탭 줄과 이번 주 순위 줄은 피드와 같이 올라간다 */}
      <div
        data-feed-top
        className="sticky top-[var(--nl-safe-top)] z-30 bg-nl-bg"
      >
        <UmbraSky />
        <div className="relative z-[1]">
          {/* 일식비행 머리: 구름 사진 위에 로고와 종이비행기 */}
          {/* 전체화면(폰)에서는 종·톱니가 텔레그램 막대로 올라가므로 이 줄은 통째로 접는다 (12/26) */}
          <div className="nl-hide-fs flex h-[46px] items-center justify-end gap-1.5 px-3">
            <NoticeButton />
            <FeedGearButton />
          </div>
          {/* 전체화면(폰)에서는 텔레그램 막대에 이미 로고가 있어서, 로고·비행기 줄을 통째로 접는다 (12/26) */}
          <div className="nl-hide-fs relative flex h-[50px] items-center justify-center">
            <button
              type="button"
              onClick={resetToHome}
              aria-label="홈"
              className="flex items-center text-nl-text drop-shadow-[0_2px_14px_rgba(6,12,24,0.6)]"
            >
              <NewLinkLogo />
            </button>
            <UmbraPlane />
          </div>
        {/* 배너가 위, 검색창은 그 아래(목록 바로 위라 눈에 잘 들어오게) */}
        {banner}
        {/* 검색창 오른쪽 끝: 보기 방식 버튼 (크게 ⇄ 간단히) */}
        <div className="flex items-center gap-2 px-4 pt-2 pb-3">
          <div className="min-w-0 flex-1">
            <SearchBar {...searchBarProps} trailing={<FeedViewButton />} />
          </div>
        </div>
        </div>
      </div>

      {/* 검색창 아래 구름: 고정 블록 바로 아래에 붙어 다니고, 글 목록은 그 위로 지나간다 (12/27) */}
      <div className="sticky z-0 h-0" style={{ top: 'calc(var(--nl-safe-top, 0px) + var(--nl-headh, 0px))' }}>
        <UmbraSkyTail />
      </div>

      <div className="relative z-[1]">
      {SHOW_HOME_TOP_ROWS && (
        <>
          {/* 홈 위 탭 줄 대신 한 줄 광고 (하나, 흐르는 글) */}
          <TextAdMarquee />
        </>
      )}

      <FeedFilterSheet
        open={filterOpen}
        value={feedPrefs ?? { categories: [], days: 0 }}
        onClose={() => setFilterOpen(false)}
        onSave={async (next, opts) => {
          try {
            const saved = await saveFeedPrefs(next);
            setFeedPrefs(saved);
            if (!opts?.keepOpen) setFilterOpen(false);
          } catch {
            notifyUser(webApp, isLocalBrowser, "필터를 저장하지 못했어요.");
          }
        }}
      />
      <section aria-label="최근 활발한 채널">
        {feedLoading && feed.length === 0
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex gap-3 px-4 pt-3.5">
                <span className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-nl-elev" />
                <div className="flex-1 space-y-2 border-b border-nl-line pb-4">
                  <span className="block h-4 w-1/2 animate-pulse rounded bg-nl-elev" />
                  <span className="block h-4 w-full animate-pulse rounded bg-nl-elev" />
                  <span className="block h-32 w-full animate-pulse rounded-xl bg-nl-elev" />
                </div>
              </div>
            ))
          : feed.map((item, index) => {
              // 5·10·15번째 글 뒤에 피드 광고 (광고가 여러 개면 순서대로 돌아가며)
              const slot =
                (index + 1) % feedAds.interval === 0
                  ? (index + 1) / feedAds.interval - 1
                  : -1;
              const ad =
                slot >= 0 && feedAds.items.length > 0
                  ? feedAds.items[slot % feedAds.items.length]
                  : null;
              return (
                <Fragment key={item.key ?? item.id}>
                  <ThreadItem
                    item={item}
                    onOpen={() => goChannel(item)}
                    favorite={favoriteIds.has(item.id)}
                    onToggleFavorite={() => void handleToggleFavorite(item.id)}
                  />
                  {ad && <FeedAdSlot ad={ad} />}
                </Fragment>
              );
            })}
        {!feedLoading && feed.length === 0 && (
          <p className="px-4 py-10 text-center text-[13px] text-nl-muted">
            {filterOn
              ? "고른 조건에 맞는 글이 없어요. 피드 골라보기를 바꿔 보세요."
              : "최근 활동 기록이 있는 채널이 없습니다."}
          </p>
        )}
        <div ref={sentinelRef} className="h-4" />
        {feedMore && (
          <p className="py-2 text-center text-[12px] text-nl-muted">
            더 불러오는 중…
          </p>
        )}
      </section>
      </div>
    </div>
  );
}

/** 마지막 피드 필터 (앱 다시 열 때 바로 쓰기) */
const FEED_PREFS_KEY = "nl-feed-prefs";

/** 홈 피드가 "고른 방 최신 글" 방식이 되면서 탭 줄·이번 주 순위 줄은 숨김 (다시 보이려면 true) */
const SHOW_HOME_TOP_ROWS = true;

/**
 * 스레드형 피드 한 줄: 왼쪽 동그란 사진 + 세로선, 오른쪽 이름·글·사진·아래 줄.
 * 이름·사진을 누르면 채널 상세, 아래 줄 파란 텔레그램 버튼만 방으로 이동한다.
 */
/** 개설일: 26.10 처럼 연(두 자리)·월만 */
function formatYearMonth(value: string | null | undefined): string {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return `${String(d.getFullYear()).slice(2)}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function ThreadItem({
  item,
  onOpen,
  favorite,
  onToggleFavorite,
}: {
  item: HomeFeedItem;
  onOpen: () => void;
  favorite: boolean;
  onToggleFavorite: () => void;
}) {
  const { webApp, isLocalBrowser } = useTelegram();
  const post = item.latestPost ?? null;
  const linkDead = useIsDeadLink(item.link);
  // 공개 채널이면 그 글로 바로 간다 (12/25: 방만 열려 최신 글로 가던 문제)
  const postLink =
    item.linkType !== "group" && item.username && post?.messageId
      ? `https://t.me/${item.username}/${post.messageId}`
      : null;
  const openRoom = () => {
    openRoomLink(webApp, isLocalBrowser, postLink ?? item.link);
    trackTelegramOpen(item.id);
  };
  // 아이폰은 텔레그램 게시글 상자(iframe)가 터치를 가로채서, 글·사진을 우리가 직접 그린다
  const ios = isIosDevice(webApp);
  // 그룹 글은 텔레그램 상자(원문, 개인정보 그대로) 대신 저장된 가림 글을 그린다
  const isGroupItem = item.linkType === "group";
  // 텔레그램 게시글 상자(iframe)는 성인·보호 채널에서 "VIEW IN TELEGRAM" 만 떠서 홈에선 쓰지 않는다.
  // 모든 기기에서 서버가 읽은 글·사진(없으면 저장된 글)을 우리가 직접 그린다
  void ios;
  const postUrl: string | null = null;
  // 비공개 방도 서버가 허용 목록이면 회원 계정으로 읽어 준다 (아니면 저장된 글로)
  const ownPreview = Boolean(post && !isGroupItem);
  // 간단히 보기: 방 이름 · 글 3줄 · 작은 사진만 (아래 별·이동 줄 없음)
  const compact = useFeedView() === "compact";
  const mediaLabel = post ? MEDIA_LABEL[post.mediaType] : undefined;

  return (
    <article data-feed-anchor={item.key ?? item.id} className="px-4 pt-3.5">
      <div
        className={
          item.impersonation
            ? `relative mb-1 px-3 pt-3 pb-3.5 ${IMPERSONATION_CHILDREN_ABOVE}`
            : "border-b border-nl-line pb-3.5"
        }
      >
        {item.impersonation && <ImpersonationTape tag="none" />}
        {/* 로고 + 방 이름 줄. 글 내용은 그 아래 왼쪽 끝부터 넓게 */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${item.title} 채널 정보`}
            className="shrink-0 rounded-full"
          >
            <Avatar channel={item} size="thread" />
          </button>
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpen}
              className="flex max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 text-left"
            >
              {/* 12/18: 공·비 표시는 카테고리 목록처럼 로고 바로 옆(이름 앞) */}
              <PublicPrivateBadge link={item.link} />
              <span className="text-[15px] font-bold break-keep text-nl-text [overflow-wrap:anywhere]">
                {item.title}
              </span>
              {item.impersonation && <ImpersonationTag />}
              <span className="shrink-0 text-[13px] text-nl-muted">
                {item.bumped
                  ? "방금"
                  : formatRelativeKo(post?.postedAt ?? item.lastPostAt)}
              </span>
            </button>
            {/* @아이디 · 카테고리 줄은 빼고 그만큼 글을 한 줄 더 (12/15) */}
          </div>
          {/* 간단히 보기: 텔레그램 이동은 방 이름 줄 오른쪽에 */}
          {compact && (
            <button
              type="button"
              onClick={openRoom}
              aria-label={`${item.title} 텔레그램으로 이동`}
              className={`inline-flex shrink-0 items-center gap-1 self-center rounded-full px-3 py-1 text-[12px] font-semibold active:scale-95 ${
                linkDead
                  ? "bg-nl-card text-nl-muted ring-1 ring-nl-line"
                  : "bg-[#dbe7f5] text-[#0f1d30]"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-3 w-3"
                fill="currentColor"
                aria-hidden
              >
                <path d={TG_PATH} />
              </svg>
              {linkDead ? "링크 만료" : "이동"}
            </button>
          )}
        </div>

        {postUrl ? (
          <div className="mt-2">
            <TelegramPostEmbed
              url={postUrl}
              onOpenRoom={openRoom}
              title={item.title}
              fallback={
                <PostTextFallback
                  text={post?.text ?? null}
                  mediaType={post?.mediaType ?? "text"}
                />
              }
            />
          </div>
        ) : ownPreview ? (
          <OwnPostPreview
            channelId={item.id}
            messageId={post!.messageId}
            fallbackText={post!.text}
            mediaType={post!.mediaType}
            compact={compact}
          />
        ) : post ? (
          <div className="mt-1">
            {post.text ? (
              <p
                className={`${compact ? "line-clamp-4 text-nl-text/85" : "line-clamp-7 text-nl-text"} whitespace-pre-line break-words text-[15px] leading-[1.5]`}
              >
                {post.text.replace(/\n{2,}/g, "\n").trim()}
              </p>
            ) : (
              <p className="text-[14px] text-nl-muted">
                {MEDIA_ONLY_LABEL[post.mediaType] ?? "글 내용 없는 게시글"}
              </p>
            )}
            {mediaLabel && post.text && (
              <p className="mt-1 text-[12px] text-nl-muted">{mediaLabel}</p>
            )}
          </div>
        ) : (
          <p className="mt-1 text-[14px] text-nl-muted">
            {item.activityKind === "members"
              ? "인원 수가 바뀌었어요"
              : "새 게시글이 올라왔어요"}
          </p>
        )}

        {!compact && (
          <div className="mt-3 flex items-center gap-4 text-[13px] text-nl-muted">
            {/* 시안대로 회원 수가 먼저, 그 다음 개설일 (7일 인원 변화는 빼기로 12/14) */}
            <span className="min-w-0 flex-1 truncate">
              {formatMembers(item.memberCount)}
              {` · 개설일 ${formatYearMonth(item.createdOn)}`}
            </span>
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-pressed={favorite}
              aria-label={
                favorite
                  ? `${item.title} 즐겨찾기 해제`
                  : `${item.title} 즐겨찾기 추가`
              }
              className="-m-2 flex h-9 w-9 items-center justify-center"
            >
              <svg
                viewBox="0 0 24 24"
                className={`h-[21px] w-[21px] ${favorite ? "text-amber-400" : "text-nl-text"}`}
                fill={favorite ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinejoin="round"
                aria-hidden
              >
                <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
              </svg>
            </button>

            {/* 텔레그램 게시글 상자에는 오른쪽 위 로고가 이미 있어서, 아래 버튼은 상자가 없을 때만 */}
            {!postUrl && (
              <button
                type="button"
                onClick={openRoom}
                aria-label={`${item.title} 텔레그램으로 이동`}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold active:scale-95 ${
                  linkDead
                    ? "bg-nl-card text-nl-muted ring-1 ring-nl-line"
                    : "bg-[#dbe7f5] text-[#0f1d30]"
                }`}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-3 w-3"
                  fill="currentColor"
                  aria-hidden
                >
                  <path d={TG_PATH} />
                </svg>
                {linkDead ? "링크 만료" : "이동"}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

/** 텔레그램 게시글 상자가 다 받아지기 전에 먼저 보여 주는 글 (사진·영상 글은 자리만) */
function PostTextFallback({
  text,
  mediaType,
}: {
  text: string | null;
  mediaType: string;
}) {
  const clean = (text ?? "").replace(/\n{2,}/g, "\n").trim();
  return (
    <div className="rounded-[15px] bg-nl-card px-3.5 py-3 ring-1 ring-nl-line">
      {clean ? (
        <p className="line-clamp-6 whitespace-pre-line break-words text-[15px] leading-[1.5] text-nl-text">
          {clean}
        </p>
      ) : (
        <p className="text-[14px] text-nl-muted">
          {MEDIA_ONLY_LABEL[mediaType] ?? "게시글 불러오는 중…"}
        </p>
      )}
      {mediaType !== "text" && (
        <div className="mt-2.5 h-40 w-full animate-pulse rounded-xl bg-nl-elev" />
      )}
    </div>
  );
}
