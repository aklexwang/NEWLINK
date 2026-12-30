import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Settings } from 'lucide-react';
import { NoticeButton } from '../components/NoticePanel';
import { onOpenFeedFilter, setFeedGear } from '../utils/feedGear';
import {
  betStars,
  listStarPredictions,
  type StarPrediction,
} from '../api/stars';
import { useAuth } from '../providers/AuthProvider';
import { BannerCarousel } from '../components/BannerCarousel';
import { getBanners, type PublicBanner } from '../api/ads';
import { useStars, refreshStars, setStars } from '../utils/starStore';
import { openLoginPrompt } from '../utils/loginPrompt';
import { useToast } from '../providers/ToastProvider';
import { MoonIcon } from '../components/MoonIcon';

/** 달맞이 골라보기 (12/29) */
const STAR_FILTERS = [
  { id: 'open', label: '진행중 게임' },
  { id: 'closed', label: '마감 게임' },
  { id: 'mine', label: '참가중 게임' },
  { id: 'won', label: '이긴 게임' },
  { id: 'lost', label: '진 게임' },
] as const;
type StarFilterId = (typeof STAR_FILTERS)[number]['id'];

function matchesFilter(item: StarPrediction, id: StarFilterId) {
  const settled = item.status === 'settled';
  switch (id) {
    case 'open':
      return !item.closed;
    case 'closed':
      return item.closed && !settled;
    case 'mine':
      return Boolean(item.myBet) && !settled;
    case 'won':
      return settled && Boolean(item.myBet) && (item.myBet?.payout ?? 0) > 0;
    case 'lost':
      return settled && Boolean(item.myBet) && !(item.myBet?.payout ?? 0);
    default:
      return true;
  }
}

/** 남은 시간 (마감까지) */
function leftText(closesAt: string) {
  const ms = new Date(closesAt).getTime() - Date.now();
  if (ms <= 0) return '마감';
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  if (d > 0) return `${d}일 ${h}시간 후 종료`;
  if (h > 0) return `${h}시간 ${m % 60}분 후 종료`;
  return `${m}분 후 종료`;
}

function PredictionCard({
  item,
  onBet,
}: {
  item: StarPrediction;
  onBet: (id: string, side: number) => void;
}) {
  const sum = item.totals.reduce((s, v) => s + v, 0);
  const settled = item.status === 'settled';
  const voided = item.status === 'void';
  const waiting = item.closed && !settled && !voided;
  const live = !item.closed && !settled && !voided;
  const mine = item.myBet;

  // 12/30: 진행중 / 마감 / 끝남 / 취소됨을 한눈에
  const chip = live
    ? { text: '진행중', cls: 'bg-emerald-400/15 text-emerald-400' }
    : waiting
      ? { text: '마감 · 결과 기다리는 중', cls: 'bg-amber-400/15 text-amber-400' }
      : settled
        ? { text: '끝남', cls: 'bg-nl-elev text-nl-muted' }
        : { text: '취소됨', cls: 'bg-rose-400/15 text-rose-300' };

  return (
    <div
      className={`overflow-hidden rounded-[18px] ${live ? 'bg-nl-card' : 'bg-[#101a27] opacity-90'}`}
    >
      <div className={`h-[3px] w-full ${live ? 'bg-emerald-400' : 'bg-nl-muted/40'}`} />
      <div className="p-4">
        <div className="flex items-start gap-2">
          <p
            className={`flex-1 text-[15.5px] font-bold leading-[1.35] ${
              live ? 'text-nl-text' : 'text-[#aab8c9]'
            }`}
          >
            {item.question}
          </p>
          <span className={`shrink-0 rounded-lg px-2 py-[3px] text-[11px] font-extrabold ${chip.cls}`}>
            {chip.text}
          </span>
        </div>

        <div className="mt-1 flex items-center gap-2 text-[12px]">
          <span className="inline-flex items-center gap-1 font-bold text-[#ffd98a]">
            <MoonIcon size={14} /> {sum}
          </span>
          <span className="text-nl-muted">·</span>
          <span className="text-nl-muted">
            {voided
              ? '건 달은 돌려드렸어요'
              : item.closed
                ? `${new Date(item.closesAt).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })} 마감`
                : leftText(item.closesAt)}
          </span>
        </div>

        {!voided && (
          <div className={`mt-3 grid gap-2 ${item.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {item.options.map((label, i) => {
              const pct = sum
                ? Math.round((item.totals[i] / sum) * 1000) / 10
                : Math.round(1000 / item.options.length) / 10;
              const picked = mine?.side === i;
              const won = settled && item.answer === i;
              const lost = settled && item.answer !== i;
              return (
                <button
                  key={label + i}
                  type="button"
                  disabled={item.closed || Boolean(mine)}
                  onClick={() => onBet(item.id, i)}
                  className={`relative overflow-hidden rounded-xl px-3 py-2.5 text-left transition ${
                    won
                      ? 'bg-[#16321f] ring-[1.5px] ring-emerald-600'
                      : picked && live
                        ? 'bg-[#1c2d44]'
                        : 'bg-nl-elev'
                  } ${item.closed || mine ? '' : 'active:scale-[0.98]'}`}
                >
                  <span
                    className={`absolute inset-y-0 left-0 ${won ? 'bg-emerald-700/35' : lost ? 'bg-[#2b3747]/50' : 'bg-[#2a4a6b] opacity-50'}`}
                    style={{ width: `${pct}%` }}
                  />
                  <span className="relative flex items-center justify-between gap-1">
                    <span
                      className={`truncate text-[13.5px] font-bold ${
                        live || won ? 'text-nl-text' : 'text-[#9fb0c4]'
                      }`}
                    >
                      {picked && <span className="text-[#9cc4ee]">● </span>}
                      {label}
                      {won && ' ✓'}
                    </span>
                    <span className="shrink-0 text-[12px] font-bold text-nl-muted">{pct}%</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {mine && (
          <p className="mt-2 text-[12px] text-nl-muted">
            내가 건 달{' '}
            <b className="inline-flex items-center gap-1 text-[#ffd98a]">
              <MoonIcon size={13} /> {mine.amount}
            </b>
            {settled && (
              <>
                {' · '}
                {mine.payout ? (
                  <b className="inline-flex items-center gap-1 text-emerald-400">
                    <MoonIcon size={13} /> {mine.payout} 받음
                  </b>
                ) : (
                  <span className="text-rose-400">못 맞힘</span>
                )}
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

export function StarYardPage() {
  const { user, status, loginWithInitData } = useAuth();
  const stars = useStars();
  const { showToast } = useToast();
  const [items, setItems] = useState<StarPrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [betting, setBetting] = useState<{ id: string; side: number } | null>(null);
  const [picked, setPicked] = useState<StarFilterId[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  // 폰(전체화면)에서는 톱니가 텔레그램 막대로 올라간다 (12/29)
  useEffect(() => {
    setFeedGear({
      visible: true,
      on: picked.length > 0,
      label: picked.length
        ? STAR_FILTERS.filter((f) => picked.includes(f.id)).map((f) => f.label).join(', ')
        : '달맞이 골라보기',
    });
  }, [picked]);
  useEffect(() => () => setFeedGear({ visible: false, on: false, label: '' }), []);
  useEffect(() => onOpenFeedFilter(() => setFilterOpen(true)), []);
  // 달맞이 배너 광고 (12/29) — 기존 배너와 같은 방식, 같은 크기
  const [bannerAds, setBannerAds] = useState<{
    rotateSeconds: number;
    banners: PublicBanner[];
  } | null>(null);
  useEffect(() => {
    getBanners({ place: 'stars' })
      .then(setBannerAds)
      .catch(() => undefined);
  }, []);
  const [amount, setAmount] = useState(1);

  const handleLogin = async () => {
    try {
      await loginWithInitData();
      showToast('텔레그램으로 로그인되었습니다');
    } catch {
      showToast('로그인하지 못했어요. 텔레그램에서 열어 주세요');
    }
  };

  const load = useCallback(() => {
    setLoading(true);
    listStarPredictions()
      .then((rows) => {
        setItems(rows);
        setFailed(false);
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    void refreshStars();
    // 화면으로 돌아오면 다시 불러온다 (어드민에서 새 예감을 올린 뒤 바로 보이게)
    const again = () => {
      if (document.visibilityState === 'visible') {
        load();
        void refreshStars();
      }
    };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      window.removeEventListener('focus', again);
    };
  }, [load]);

  useEffect(() => {
    if (stars) setAmount(stars.betMin);
  }, [stars?.betMin]);

  // 12/30: 로그아웃 상태 — 내정보와 같은 모양의 로그인 카드
  if (status !== 'authenticated') {
    return (
      <div className="min-h-[calc(100dvh-68px)] px-4 pt-4">
        <section className="rounded-[20px] bg-nl-card p-5">
          <p className="text-[16px] font-bold text-nl-text">텔레그램으로 로그인</p>
          <p className="mt-1 text-[13px] leading-relaxed text-nl-muted">
            매일 들어오면 달이 쌓이고, 그 달을 걸어 예감을 맞히면 달이 늘어나요.
            <br />
            달맞이를 쓰려면 로그인해 주세요.
          </p>
          <button
            type="button"
            onClick={() => void handleLogin()}
            className="mt-4 w-full rounded-xl bg-[#9cc4ee] py-3 text-[14px] font-bold text-[#0f1d30]"
          >
            텔레그램으로 로그인하기
          </button>
        </section>
      </div>
    );
  }

  const shown = picked.length
    ? items.filter((i) => picked.some((f) => matchesFilter(i, f)))
    : items;
  const open = shown.filter((i) => !i.closed);
  const past = shown.filter((i) => i.closed);

  const startBet = (id: string, side: number) => {
    if (status !== 'authenticated' || !user) {
      openLoginPrompt({ reason: '로그인하면 달을 걸 수 있어요' });
      return;
    }
    setBetting({ id, side });
  };

  const confirmBet = async () => {
    if (!betting) return;
    try {
      const me = await betStars(betting.id, betting.side, amount);
      setStars(me);
      setBetting(null);
      load();
      showToast(`달 ${amount}개를 걸었어요`);
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        '달을 걸지 못했어요';
      showToast(message);
    }
  };

  const target = betting ? items.find((i) => i.id === betting.id) : null;
  const max = Math.min(stars?.betMax ?? 10, stars?.balance ?? 0);
  const min = stars?.betMin ?? 1;

  return (
    <div className="min-h-[calc(100dvh-68px)] pb-6">
      <header className="sticky top-[var(--nl-safe-top)] z-20 bg-nl-bg px-4 pt-1 pb-2">
        {/* 홈과 같은 자리: 공지 + 이 화면 설정 (12/29) */}
        <div className="nl-hide-fs -mx-1 flex h-[46px] items-center justify-end gap-1.5">
          <NoticeButton />
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-label="달맞이 골라보기"
            title="달맞이 골라보기"
            className={`relative flex h-8 w-8 shrink-0 items-center justify-center active:scale-95 ${
              picked.length ? 'text-[#ff4d4f]' : 'text-[var(--nl-day)]'
            }`}
          >
            <Settings size={23} strokeWidth={2} />
            {picked.length > 0 && (
              <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-[#ff4d4f]" />
            )}
          </button>
        </div>
        <div className="relative flex flex-col items-center">
          <h1 className="text-[20px] font-extrabold text-nl-text">달맞이</h1>
          <p className="mt-1 text-center text-[12.5px] text-nl-muted">
            가진 달을 걸고 맞히면, 틀린 쪽 달을 건 만큼 나눠 가져요
          </p>
          <span className="absolute right-0 top-0 flex items-center gap-1 rounded-full bg-nl-card px-3 py-1.5 text-[13px] font-bold text-[#ffd98a]">
            <span className="text-[11px] font-extrabold text-nl-muted">MY</span>
            <MoonIcon size={14} /> {stars?.balance ?? 0}
          </span>
        </div>
      </header>

      {bannerAds && bannerAds.banners.length > 0 && (
        <div className="px-4 pt-1 pb-1">
          <BannerCarousel banners={bannerAds.banners} rotateSeconds={bannerAds.rotateSeconds} />
        </div>
      )}

      <div className="space-y-2.5 px-4 pt-2">
        {loading && <p className="py-10 text-center text-[13px] text-nl-muted">불러오는 중…</p>}
        {!loading && failed && (
          <div className="py-12 text-center">
            <p className="text-[13.5px] text-nl-muted">예감을 불러오지 못했어요</p>
            <button
              type="button"
              onClick={load}
              className="mt-3 rounded-xl bg-nl-elev px-4 py-2 text-[13px] font-bold text-nl-text"
            >
              다시 불러오기
            </button>
          </div>
        )}
        {!loading && !failed && !items.length && (
          <div className="py-12 text-center">
            <p className="text-[13.5px] text-nl-muted">아직 올라온 예감이 없어요</p>
            <button
              type="button"
              onClick={load}
              className="mt-3 rounded-xl bg-nl-elev px-4 py-2 text-[13px] font-bold text-nl-text"
            >
              새로고침
            </button>
          </div>
        )}
        {open.map((item) => (
          <PredictionCard key={item.id} item={item} onBet={startBet} />
        ))}
        {past.length > 0 && (
          <>
            <h2 className="pt-4 pb-1 text-[13px] font-bold text-nl-muted">지난 예감</h2>
            {past.map((item) => (
              <PredictionCard key={item.id} item={item} onBet={startBet} />
            ))}
          </>
        )}
      </div>

      {betting && target && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4">
          <div className="w-full max-w-md rounded-t-[22px] bg-nl-card p-5 pb-[calc(20px+var(--nl-sab))] sm:rounded-[22px]">
            <p className="text-[14px] font-bold text-nl-text">{target.question}</p>
            <p className="mt-1 text-[13px] text-nl-muted">
              고른 쪽: <b className="text-[#9cc4ee]">{target.options[betting.side]}</b>
            </p>
            <div className="mt-4 flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => setAmount((v) => Math.max(min, v - 1))}
                className="h-11 w-11 rounded-full bg-nl-elev text-[20px] font-bold text-nl-text"
              >
                −
              </button>
              <span className="flex min-w-[90px] items-center justify-center gap-1.5 text-center text-[26px] font-extrabold text-[#ffd98a]">
                <MoonIcon size={24} /> {amount}
              </span>
              <button
                type="button"
                onClick={() => setAmount((v) => Math.min(max, v + 1))}
                className="h-11 w-11 rounded-full bg-nl-elev text-[20px] font-bold text-nl-text"
              >
                +
              </button>
            </div>
            <p className="mt-2 text-center text-[12px] text-nl-muted">
              {min}~{stars?.betMax ?? 10}개까지 · 가진 달 {stars?.balance ?? 0}개
            </p>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setBetting(null)}
                className="flex-1 rounded-xl bg-nl-elev py-3 text-[14px] font-bold text-nl-text"
              >
                그만두기
              </button>
              <button
                type="button"
                disabled={amount < min || amount > max}
                onClick={() => void confirmBet()}
                className="flex-1 rounded-xl bg-[#dbe7f5] py-3 text-[14px] font-bold text-[#0f1d30] disabled:opacity-40"
              >
                이걸로 걸기
              </button>
            </div>
          </div>
        </div>
      )}

      {filterOpen &&
        createPortal(
          <div
            className="nl-drawer-fade fixed inset-0 z-[80] bg-black/60"
            onClick={() => setFilterOpen(false)}
          >
            <div className="mx-auto flex h-full max-w-lg justify-end">
              <div
                className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[420px] flex-col overflow-hidden rounded-l-[24px] bg-nl-bg px-5 pb-[calc(var(--nl-sab,0px)+20px)] pt-[calc(var(--nl-safe-top,0px)+18px)] ring-1 ring-nl-line"
                onClick={(e) => e.stopPropagation()}
              >
                <h2 className="text-[18px] font-bold text-nl-text">달맞이 골라보기</h2>
                <p className="mt-1 text-[12.5px] text-nl-muted">
                  고른 것만 보여 줘요. 아무것도 안 고르면 전체가 나와요.
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2">
                  {STAR_FILTERS.map((f) => {
                    const on = picked.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setPicked((prev) =>
                            prev.includes(f.id) ? prev.filter((x) => x !== f.id) : [...prev, f.id],
                          )
                        }
                        className={`rounded-2xl px-3 py-3 text-[14px] font-bold ${
                          on
                            ? 'bg-[var(--nl-day)] text-[var(--nl-day-text)]'
                            : 'bg-nl-card text-nl-text'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-auto pt-5">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPicked([])}
                      className="flex-1 rounded-2xl bg-nl-card py-3.5 text-[15px] font-bold text-nl-text"
                    >
                      전체 보기
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilterOpen(false)}
                      className="flex-[1.6] rounded-2xl bg-[var(--nl-day)] py-3.5 text-[15px] font-bold text-[var(--nl-day-text)]"
                    >
                      적용하기
                    </button>
                  </div>
                  {/* 12/29: 닫기는 아래로 */}
                  <button
                    type="button"
                    onClick={() => setFilterOpen(false)}
                    className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-2xl py-3 text-[14.5px] font-bold text-nl-muted active:scale-[0.99]"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                      <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                    </svg>
                    닫기
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default StarYardPage;
