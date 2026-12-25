import { trackFeedAdClick, type PublicFeedAd } from "../api/ads";
import { openRoomLink, useTelegram } from "../hooks/useTelegram";
import { resolveMediaUrl } from "../utils/mediaUrl";

/**
 * 홈 피드 광고 한 칸 (12/16): 피드 글 사이(5·10·15번째…)에 끼운다.
 * - chips: 제목 한 줄 + 버튼 여러 개 (텔레그램 소식의 "What are you interested in?" 모양)
 * - card: 피드 글처럼 생긴 광고 글
 * - banner: 사진 한 장
 */
export function FeedAdSlot({ ad }: { ad: PublicFeedAd }) {
  const { webApp, isLocalBrowser } = useTelegram();
  const open = (link: string | null) => {
    if (!link) return;
    trackFeedAdClick(ad.id);
    openRoomLink(webApp, isLocalBrowser, link);
  };
  const image = ad.imageUrl ? resolveMediaUrl(ad.imageUrl) : null;

  if (ad.kind === "chips") {
    return (
      <section className="px-4" aria-label="광고">
        <div className="border-b border-nl-line py-4">
          <p className="text-center text-[14px] font-bold text-nl-text">
            {ad.title}
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {ad.items.map((chip, i) => (
              <button
                key={`${chip.link}-${i}`}
                type="button"
                onClick={() => open(chip.link)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#8774E0]/15 px-3.5 py-1.5 text-[13px] font-semibold text-[#a99bf0] active:scale-95"
              >
                {chip.emoji && <span aria-hidden>{chip.emoji}</span>}
                {chip.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-center text-[10px] text-nl-muted">광고</p>
        </div>
      </section>
    );
  }

  if (ad.kind === "banner") {
    return (
      <section className="px-4" aria-label="광고">
        <div className="border-b border-nl-line py-3.5">
          <button
            type="button"
            onClick={() => open(ad.link)}
            className="relative block w-full overflow-hidden rounded-2xl active:scale-[0.99]"
          >
            {image && (
              <img
                src={image}
                alt={ad.title}
                loading="lazy"
                className="block w-full object-cover"
              />
            )}
            <span className="absolute right-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-white">
              광고
            </span>
          </button>
        </div>
      </section>
    );
  }

  // card: 피드 글처럼
  return (
    <article className="px-4 pt-3.5" aria-label="광고">
      <div className="border-b border-nl-line pb-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#8774E0]/20 text-[15px] font-bold text-[#a99bf0]">
            {[...ad.title][0] ?? "광"}
          </span>
          <p className="min-w-0 flex-1 truncate text-[15px] font-bold text-nl-text">
            {ad.title}
            <span className="ml-1.5 rounded bg-nl-card px-1.5 py-0.5 align-middle text-[10px] font-semibold text-nl-muted ring-1 ring-nl-line">
              광고
            </span>
          </p>
          <button
            type="button"
            onClick={() => open(ad.link)}
            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#dbe7f5] px-3 py-1 text-[12px] font-semibold text-[#0f1d30] active:scale-95"
          >
            이동
          </button>
        </div>
        {ad.text && (
          <p className="mt-2 whitespace-pre-line break-words text-[15px] leading-relaxed text-nl-text/90">
            {ad.text}
          </p>
        )}
        {image && (
          <button
            type="button"
            onClick={() => open(ad.link)}
            className="mt-2.5 block w-full overflow-hidden rounded-xl"
          >
            <img
              src={image}
              alt=""
              loading="lazy"
              className="block max-h-[420px] w-full object-cover"
            />
          </button>
        )}
      </div>
    </article>
  );
}
