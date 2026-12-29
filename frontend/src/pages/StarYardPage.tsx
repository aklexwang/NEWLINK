import { useCallback, useEffect, useState } from 'react';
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
  const done = item.status === 'settled';
  const mine = item.myBet;
  return (
    <div className="rounded-[18px] bg-nl-card p-4">
      <p className="text-[15.5px] font-bold leading-[1.35] text-nl-text">{item.question}</p>
      <div className="mt-1 flex items-center gap-2 text-[12px]">
        <span className="font-bold text-[#ffd98a]">⭐ {sum}</span>
        <span className="text-nl-muted">·</span>
        <span className="text-nl-muted">{item.closed ? '마감' : leftText(item.closesAt)}</span>
      </div>

      <div className={`mt-3 grid gap-2 ${item.options.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {item.options.map((label, i) => {
          const pct = sum ? Math.round((item.totals[i] / sum) * 1000) / 10 : Math.round(1000 / item.options.length) / 10;
          const picked = mine?.side === i;
          const won = done && item.answer === i;
          return (
            <button
              key={label + i}
              type="button"
              disabled={item.closed || Boolean(mine)}
              onClick={() => onBet(item.id, i)}
              className={`relative overflow-hidden rounded-xl px-3 py-2.5 text-left transition ${
                won ? 'bg-[#1f3a2c]' : picked ? 'bg-[#1c2d44]' : 'bg-nl-elev'
              } ${item.closed || mine ? '' : 'active:scale-[0.98]'}`}
            >
              <span
                className="absolute inset-y-0 left-0 bg-[#2a4a6b] opacity-50"
                style={{ width: `${pct}%` }}
              />
              <span className="relative flex items-center justify-between gap-1">
                <span className="truncate text-[13.5px] font-bold text-nl-text">
                  {picked && <span className="text-[#9cc4ee]">● </span>}
                  {label}
                </span>
                <span className="shrink-0 text-[12px] font-bold text-nl-muted">{pct}%</span>
              </span>
            </button>
          );
        })}
      </div>

      {mine && (
        <p className="mt-2 text-[12px] text-nl-muted">
          내가 건 별 <b className="text-[#ffd98a]">⭐ {mine.amount}</b>
          {done && (
            <>
              {' · '}
              {mine.payout ? (
                <b className="text-emerald-400">⭐ {mine.payout} 받음</b>
              ) : (
                <span className="text-rose-400">못 맞힘</span>
              )}
            </>
          )}
        </p>
      )}
      {done && item.answer != null && (
        <p className="mt-1 text-[12px] text-nl-muted">
          정답 <b className="text-nl-text">{item.options[item.answer]}</b>
        </p>
      )}
      {item.status === 'void' && (
        <p className="mt-1 text-[12px] text-amber-400">취소된 예감 — 건 별은 돌려드렸어요</p>
      )}
    </div>
  );
}

export function StarYardPage() {
  const { user, status } = useAuth();
  const stars = useStars();
  const { showToast } = useToast();
  const [items, setItems] = useState<StarPrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [betting, setBetting] = useState<{ id: string; side: number } | null>(null);
  // 별놀이 배너 광고 (12/29) — 기존 배너와 같은 방식, 같은 크기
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

  const open = items.filter((i) => !i.closed);
  const past = items.filter((i) => i.closed);

  const startBet = (id: string, side: number) => {
    if (status !== 'authenticated' || !user) {
      openLoginPrompt({ reason: '로그인하면 별을 걸 수 있어요' });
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
      showToast(`⭐ ${amount}개를 걸었어요`);
    } catch (err) {
      const message =
        (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
        '별을 걸지 못했어요';
      showToast(message);
    }
  };

  const target = betting ? items.find((i) => i.id === betting.id) : null;
  const max = Math.min(stars?.betMax ?? 10, stars?.balance ?? 0);
  const min = stars?.betMin ?? 1;

  return (
    <div className="min-h-[calc(100dvh-68px)] pb-6">
      <header className="sticky top-[var(--nl-safe-top)] z-20 bg-nl-bg px-4 pt-3 pb-2">
        <div className="relative flex flex-col items-center">
          <h1 className="text-[20px] font-extrabold text-nl-text">별놀이</h1>
          <p className="mt-1 text-center text-[12.5px] text-nl-muted">
            가진 별을 걸고 맞히면, 틀린 쪽 별을 건 만큼 나눠 가져요
          </p>
          <span className="absolute right-0 top-0 flex items-center gap-1 rounded-full bg-nl-card px-3 py-1.5 text-[13px] font-bold text-[#ffd98a]">
            <span className="text-[11px] font-extrabold text-nl-muted">MY</span>
            ⭐ {stars?.balance ?? 0}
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
              <span className="min-w-[90px] text-center text-[26px] font-extrabold text-[#ffd98a]">⭐ {amount}</span>
              <button
                type="button"
                onClick={() => setAmount((v) => Math.min(max, v + 1))}
                className="h-11 w-11 rounded-full bg-nl-elev text-[20px] font-bold text-nl-text"
              >
                +
              </button>
            </div>
            <p className="mt-2 text-center text-[12px] text-nl-muted">
              {min}~{stars?.betMax ?? 10}개까지 · 가진 별 {stars?.balance ?? 0}개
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
    </div>
  );
}

export default StarYardPage;
