import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { NoticeButton } from '../components/NoticePanel';
import {
  betStars,
  getStarHistory,
  listStarPredictions,
  type StarLedgerRow,
  type StarPrediction,
} from '../api/stars';
import { useAuth } from '../providers/AuthProvider';
import { BannerCarousel } from '../components/BannerCarousel';
import { getBanners, type PublicBanner } from '../api/ads';
import { useStars, refreshStars, setStars } from '../utils/starStore';
import { openLoginPrompt } from '../utils/loginPrompt';
import { useToast } from '../providers/ToastProvider';
import { MoonIcon } from '../components/MoonIcon';

/** 달맞이 골라보기 — 광고 아래 한 줄 (12/30) */
const STAR_FILTERS = [
  { id: 'all', label: '전체' },
  { id: 'open', label: '진행중' },
  { id: 'closed', label: '마감' },
  { id: 'mine', label: '내 기록' },
] as const;
type StarFilterId = (typeof STAR_FILTERS)[number]['id'];

function matchesFilter(item: StarPrediction, id: StarFilterId) {
  switch (id) {
    case 'open':
      return !item.closed;
    case 'closed':
      return item.closed;
    case 'mine':
      return Boolean(item.myBet);
    default:
      return true;
  }
}

/** 달 내역 한 줄 설명 (12/30) */
const LEDGER_LABEL: Record<string, string> = {
  daily: '매일 들어오기',
  signup: '가입 선물',
  channel: '채널 들어가기',
  admin: '운영자가 줌',
  bet: '달 걸기',
  win: '맞혀서 받음',
  refund: '돌려받음',
  gift: '선물로 사용',
};

function ledgerWhen(at: string) {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

        {/* 1/2 사장님: 보기가 둘이면 초록·빨강 한 줄 막대로 (사진처럼) */}
        {!voided && item.options.length === 2 && (() => {
          const pct = (i: number) =>
            sum ? Math.round((item.totals[i] / sum) * 1000) / 10 : 50;
          // 한쪽이 0%여도 누를 수 있게 보이는 너비만 넓혀 둔다
          const width = Math.min(82, Math.max(18, pct(0)));
          // 1/2: 초록이 '진행중' 표시와 겹쳐서 파랑으로 바꿨다
          const BLUE = 'linear-gradient(90deg,#14365e 0%,#2b7fd4 100%)';
          const RED = 'linear-gradient(90deg,#be324c 0%,#8d2038 100%)';
          const GRAY = 'linear-gradient(90deg,#2b3747,#1e2835)';
          const DIM_B = 'linear-gradient(90deg,#0f2742 0%,#1e5c99 100%)';
          const DIM_R = 'linear-gradient(90deg,#8a2539 0%,#66162a 100%)';
          const tone = (i: number) => {
            if (settled) return item.answer === i ? (i === 0 ? BLUE : RED) : GRAY;
            if (item.closed) return i === 0 ? DIM_B : DIM_R;
            return i === 0 ? BLUE : RED;
          };
          const side = (i: number) => (
            <>
              {mine?.side === i && <span className="text-[#cfe0f4]">● </span>}
              {item.options[i]}
              {settled && item.answer === i && ' ✓'}
            </>
          );
          // 가운데 3px 틈을 두고 같은 기울기로 갈라진다
          return (
            <div className="relative mt-3 h-[46px] overflow-hidden rounded-xl bg-[#0d1622]">
              <span
                className="absolute inset-y-0"
                style={{
                  left: `calc(${width}% - 6px)`,
                  right: 0,
                  background: tone(1),
                  clipPath: 'polygon(18px 0, 100% 0, 100% 100%, 0 100%)',
                }}
              />
              <span
                className="absolute inset-y-0 left-0"
                style={{
                  width: `calc(${width}% + 9px)`,
                  background: tone(0),
                  clipPath: 'polygon(0 0, 100% 0, calc(100% - 18px) 100%, 0 100%)',
                }}
              />
              {/* 좁은 쪽은 글자가 겹치니 퍼센트만 보여 준다 */}
              <button
                type="button"
                disabled={item.closed || Boolean(mine)}
                onClick={() => onBet(item.id, 0)}
                className={`absolute inset-y-0 left-0 flex items-center gap-1 text-left ${
                  width < 28 ? 'justify-center px-2' : 'justify-between pl-4 pr-3'
                }`}
                style={{ width: `${width}%` }}
              >
                {width >= 28 && (
                  <span
                    className="truncate text-[15px] font-extrabold"
                    style={{ color: settled && item.answer !== 0 ? '#93A3B7' : '#bcdcff' }}
                  >
                    {side(0)}
                  </span>
                )}
                <span
                  className="shrink-0 text-[15px] font-extrabold"
                  style={{ color: settled && item.answer !== 0 ? '#93A3B7' : '#fff' }}
                >
                  {pct(0)}%
                </span>
              </button>
              <button
                type="button"
                disabled={item.closed || Boolean(mine)}
                onClick={() => onBet(item.id, 1)}
                className={`absolute inset-y-0 right-0 flex items-center gap-1 text-right ${
                  100 - width < 28 ? 'justify-center px-2' : 'justify-between pl-3 pr-4'
                }`}
                style={{ width: `${100 - width}%` }}
              >
                <span
                  className="shrink-0 text-[15px] font-extrabold"
                  style={{ color: settled && item.answer !== 1 ? '#93A3B7' : '#fff' }}
                >
                  {pct(1)}%
                </span>
                {100 - width >= 28 && (
                  <span
                    className="truncate text-[15px] font-extrabold"
                    style={{ color: settled && item.answer !== 1 ? '#93A3B7' : '#ffc2c2' }}
                  >
                    {side(1)}
                  </span>
                )}
              </button>
            </div>
          );
        })()}

        {!voided && item.options.length !== 2 && (
          <div className="mt-3 grid grid-cols-1 gap-2">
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
  const [picked, setPicked] = useState<StarFilterId>('all');
  // 12/30: MY 달을 누르면 오른쪽에서 열리는 달 내역
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<StarLedgerRow[] | null>(null);
  const openHistory = () => {
    setHistoryOpen(true);
    setHistory(null);
    getStarHistory()
      .then(setHistory)
      .catch(() => setHistory([]));
  };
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

  const shown = picked === 'all' ? items : items.filter((i) => matchesFilter(i, picked));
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
        {/* 홈과 같은 자리: 공지 (12/30 설정은 아래 한 줄로 옮김) */}
        <div className="nl-hide-fs -mx-1 flex h-[46px] items-center justify-end gap-1.5">
          <NoticeButton />
        </div>
        {/* 1/2 사장님: 제목을 키우고 뒤에 달빛을 깔았다 */}
        <div className="relative flex flex-col items-center overflow-hidden pb-1">
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 -top-[58px] h-[190px] w-[190px] -translate-x-1/2 rounded-full"
            style={{
              background:
                'radial-gradient(circle, rgba(255,217,138,0.20), rgba(255,217,138,0) 68%)',
            }}
          />
          <h1 className="relative flex items-center gap-2 text-[30px] font-black leading-none tracking-[-0.5px] text-nl-text">
            <MoonIcon size={26} />
            달맞이
          </h1>
          <p className="relative mt-2 text-center text-[12.5px] leading-[1.45] text-nl-muted">
            가진 달을 걸고 맞히면,
            <br />
            틀린 쪽 달을 건 만큼 나눠 가져요
          </p>
          {/* 12/30: 누르면 오른쪽에서 달 내역이 열린다 */}
          <button
            type="button"
            onClick={openHistory}
            aria-label="내 달 내역 보기"
            className="relative mt-2.5 flex items-center gap-1 rounded-full bg-nl-card px-3.5 py-1.5 text-[13px] font-bold text-[#ffd98a] active:scale-95"
          >
            <span className="text-[11px] font-extrabold text-nl-muted">MY</span>
            <MoonIcon size={14} /> {stars?.balance ?? 0}
          </button>
        </div>
      </header>

      {bannerAds && bannerAds.banners.length > 0 && (
        <div className="px-4 pt-1 pb-1">
          <BannerCarousel banners={bannerAds.banners} rotateSeconds={bannerAds.rotateSeconds} />
        </div>
      )}

      {/* 12/30: 광고 아래 한 줄로 고르기 (즐겨찾기와 같은 알약) */}
      <div className="px-4 pt-2">
        <div className="flex items-center gap-1 rounded-[21px] bg-nl-card px-[5px] h-[42px]">
          {STAR_FILTERS.map((f) => {
            const on = picked === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setPicked(f.id)}
                className={`flex h-[34px] flex-1 items-center justify-center rounded-full text-[15px] font-bold leading-none ${
                  on ? 'bg-[var(--nl-day)] text-[var(--nl-day-text)]' : 'text-white'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 px-4 pt-2">
        {loading &&<p className="py-10 text-center text-[13px] text-nl-muted">불러오는 중…</p>}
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

      {historyOpen &&
        createPortal(
          <div
            className="nl-drawer-fade fixed inset-0 z-[80] bg-black/60"
            onClick={() => setHistoryOpen(false)}
          >
            <div className="mx-auto flex h-full max-w-lg justify-end">
              <div
                className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[420px] flex-col overflow-hidden rounded-l-[24px] bg-nl-bg px-5 pb-[calc(var(--nl-sab,0px)+20px)] pt-[calc(var(--nl-safe-top,0px)+18px)] ring-1 ring-nl-line"
                onClick={(e) => e.stopPropagation()}
              >
                <h2 className="text-[18px] font-bold text-nl-text">내 달 내역</h2>
                <p className="mt-1 flex items-center gap-1 text-[12.5px] text-nl-muted">
                  지금 가진 달
                  <b className="flex items-center gap-1 text-[#ffd98a]">
                    <MoonIcon size={13} /> {stars?.balance ?? 0}개
                  </b>
                </p>

                <div className="mt-4 flex-1 space-y-1.5 overflow-y-auto">
                  {history === null && (
                    <p className="py-10 text-center text-[13px] text-nl-muted">불러오는 중…</p>
                  )}
                  {history !== null && history.length === 0 && (
                    <p className="py-10 text-center text-[13px] text-nl-muted">아직 내역이 없어요</p>
                  )}
                  {(history ?? []).map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between rounded-2xl bg-nl-card px-4 py-3"
                    >
                      <div>
                        <p className="text-[14px] font-bold text-nl-text">
                          {LEDGER_LABEL[row.reason] ?? row.reason}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-nl-muted">
                          {ledgerWhen(row.at)}
                          {row.memo ? ` · ${row.memo}` : ''}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[15px] font-extrabold ${
                          row.delta >= 0 ? 'text-[#ffd98a]' : 'text-nl-muted'
                        }`}
                      >
                        {row.delta >= 0 ? `+${row.delta}` : row.delta}
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl bg-nl-card py-3.5 text-[15px] font-bold text-nl-text active:scale-[0.99]"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" />
                  </svg>
                  닫기
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export default StarYardPage;
