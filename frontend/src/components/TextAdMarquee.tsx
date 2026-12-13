import { useEffect, useState } from 'react';
import { getTextAd, trackTextAdClick, type PublicTextAd } from '../api/ads';
import { openTelegramChannel, useTelegram } from '../hooks/useTelegram';

let cached: { at: number; item: PublicTextAd | null } | null = null;
/** 1분 안에 받은 광고면 다시 받지 않는다 */
function freshCached() {
  return cached && Date.now() - cached.at < 60_000 ? cached : null;
}

/**
 * 홈 한 줄 광고: 한 번에 하나, 글이 오른쪽에서 왼쪽으로 계속 흐른다(전광판).
 * 누르면 그 텔레그램 방으로 이동. 광고가 없으면 아무것도 안 보인다.
 */
export function TextAdMarquee() {
  const { webApp, isLocalBrowser } = useTelegram();
  const [ad, setAd] = useState<PublicTextAd | null>(() => freshCached()?.item ?? null);
  useEffect(() => {
    if (freshCached()) return;
    let alive = true;
    getTextAd()
      .then((item) => {
        cached = { at: Date.now(), item };
        if (alive) setAd(item);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  if (!ad) return null;
  // 글 길이에 맞춰 흐르는 속도를 비슷하게 (짧으면 9초, 길면 더 오래)
  const seconds = Math.max(9, Math.round(ad.text.length * 0.28 + 6));
  return (
    <button
      type="button"
      onClick={() => {
        openTelegramChannel(webApp, isLocalBrowser, ad.link);
        trackTextAdClick(ad.id);
      }}
      aria-label={`광고: ${ad.text}`}
      className="flex w-full items-center gap-2 border-b border-nl-line px-4 py-2.5 text-left"
    >
      <span className="shrink-0 rounded-md bg-[var(--nl-day)] px-1.5 py-0.5 text-[10px] font-bold text-white">AD</span>
      <span className="relative min-w-0 flex-1 overflow-hidden">
        <span
          className="nl-marquee inline-block whitespace-nowrap text-[14px] font-semibold text-nl-text"
          style={{ animationDuration: `${seconds}s` }}
        >
          {ad.text}
        </span>
      </span>
    </button>
  );
}
