import { useEffect, useRef, useState, type ReactNode } from "react";
import { getPostPreview, type PostPreview } from "../api/stats";
import { MEDIA_ONLY_LABEL } from "../utils/telegramPost";
import { resolveMediaUrl } from "../utils/mediaUrl";

/**
 * 텔레그램 게시글 보여 주기 (홈 피드·채널 상세 공용).
 * - 안드로이드·PC: 텔레그램 공식 게시글 상자(iframe). 회원 기기가 텔레그램에서 직접 받는다
 * - 아이폰: iframe 이 터치를 가로채서, 서버가 공개 글을 읽어 우리가 그린다(메모리 30분, 저장 안 함)
 */

/**
 * 아이폰용 게시글 미리보기: 서버가 텔레그램 공개 글에서 읽은 글·사진을 우리 화면에 그린다.
 * 링크가 하나도 없어서 어디를 눌러도 이동하지 않는다(방 이동은 아래 줄 텔레그램 버튼만).
 */
export function OwnPostPreview({
  channelId,
  messageId,
  fallbackText,
  mediaType,
  compact = false,
  action,
}: {
  channelId: string;
  messageId: number;
  fallbackText: string | null;
  mediaType: string;
  /** 간단히 보기: 글 3줄 + 오른쪽 작은 사진 */
  compact?: boolean;
  /** 간단히 보기: 작은 사진 아래에 둘 버튼 (텔레그램 이동, 12/16) */
  action?: ReactNode;
}) {
  const post = { messageId, text: fallbackText, mediaType };
  const boxRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  const [preview, setPreview] = useState<PostPreview | null | undefined>(
    undefined,
  );
  const [expanded, setExpanded] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    const el = boxRef.current;
    if (!el || visible) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          io.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 텔레그램이 잠깐 막아서 못 받으면 조금 뒤 두 번까지 다시 받아 본다
    const RETRY_MS = [20_000, 60_000];
    const load = (attempt: number) => {
      getPostPreview(channelId, post.messageId)
        .catch(() => null)
        .then((data) => {
          if (!alive) return;
          setPreview((prev) => data ?? prev ?? null);
          if (!data && attempt < RETRY_MS.length)
            timer = setTimeout(() => load(attempt + 1), RETRY_MS[attempt]);
        });
    };
    load(0);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [visible, channelId, post.messageId]);

  const text = (preview?.text || post.text || "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const images = (preview?.images ?? [])
    .map(resolveMediaUrl)
    .filter((src) => !brokenImages.has(src))
    .slice(0, 4);
  const long = text.length > 260 || text.split("\n").length > 7;

  if (compact) {
    // 기사 사진이 막혀 못 그리면(깨진 그림) 칸을 아예 빼고 글만 넓게 (12/16)
    const linkThumb = preview?.linkPreview?.image
      ? resolveMediaUrl(preview.linkPreview.image)
      : null;
    const thumb =
      images[0] ??
      (linkThumb && !brokenImages.has(linkThumb) ? linkThumb : null);
    const oneLine = text.replace(/\s*\n+\s*/g, " ").trim();
    return (
      <div ref={boxRef} className="mt-1 flex select-none items-start gap-3">
        <p className="line-clamp-4 min-w-0 flex-1 break-words text-[14.5px] leading-[1.45] text-nl-text/85">
          {oneLine ||
            (preview !== undefined
              ? (MEDIA_ONLY_LABEL[post.mediaType] ?? "글 내용 없는 게시글")
              : "")}
        </p>
        {(thumb || preview?.videoUrl || action) && (
          <span className="flex shrink-0 flex-col items-center gap-1.5">
            {thumb ? (
              <span
                data-feed-media
                className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-xl bg-nl-elev"
              >
                <img
                  src={thumb}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  decoding="async"
                  onError={() =>
                    setBrokenImages((prev) => new Set(prev).add(thumb))
                  }
                  className="pointer-events-none h-full w-full object-cover"
                />
              </span>
            ) : preview?.videoUrl ? (
              <span
                data-feed-media
                className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-xl bg-nl-elev text-[22px] text-nl-muted"
              >
                ▶
              </span>
            ) : null}
            {action}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      className="mt-1 select-none"
      // 글·사진 어디를 눌러도 상세 페이지·텔레그램으로 넘어가지 않게 막는다
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
      }}
    >
      {text ? (
        <p
          className={`whitespace-pre-line break-words text-[15px] leading-[1.5] text-nl-text ${
            expanded ? "" : "line-clamp-7"
          }`}
        >
          {text}
        </p>
      ) : preview !== undefined && images.length === 0 ? (
        <p className="text-[14px] text-nl-muted">
          {MEDIA_ONLY_LABEL[post.mediaType] ?? "글 내용 없는 게시글"}
        </p>
      ) : null}
      {long && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            setExpanded((v) => !v);
          }}
          className="mt-0.5 text-[13px] font-semibold text-nl-muted"
        >
          {expanded ? "접기" : "더 보기"}
        </button>
      )}

      {preview === undefined && post.mediaType !== "text" ? (
        <div className="mt-2.5 h-48 w-full animate-pulse rounded-xl bg-nl-elev" />
      ) : preview?.videoUrl ? (
        <AutoPlayVideo src={preview.videoUrl} poster={images[0]} />
      ) : images.length === 0 && preview?.linkPreview ? (
        // 기사 링크만 있는 글: 텔레그램 앱처럼 기사 대표 사진·제목 카드 (사진 없으면 제목·요약만)
        <div
          data-feed-media
          className="mt-2.5 overflow-hidden rounded-xl border-l-[3px] border-[var(--nl-day)] bg-nl-elev ring-1 ring-nl-line"
        >
          {preview.linkPreview.image &&
            !brokenImages.has(resolveMediaUrl(preview.linkPreview.image)) && (
              <img
                src={resolveMediaUrl(preview.linkPreview.image)}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() =>
                  setBrokenImages((prev) =>
                    new Set(prev).add(
                      resolveMediaUrl(preview.linkPreview!.image),
                    ),
                  )
                }
                className="pointer-events-none block max-h-[260px] w-full object-cover"
              />
            )}
          <div className="px-3 py-2">
            <p className="text-[12px] font-semibold text-[var(--nl-day)]">
              {preview.linkPreview.site}
            </p>
            {preview.linkPreview.title && (
              <p className="mt-0.5 line-clamp-2 text-[13.5px] font-semibold leading-snug text-nl-text">
                {preview.linkPreview.title}
              </p>
            )}
            {preview.linkPreview.description && (
              <p className="mt-0.5 line-clamp-3 text-[12.5px] leading-snug text-nl-muted">
                {preview.linkPreview.description}
              </p>
            )}
          </div>
        </div>
      ) : images.length > 0 ? (
        <div
          data-feed-media
          className={`mt-2.5 grid gap-0.5 overflow-hidden rounded-xl ring-1 ring-nl-line ${
            images.length > 1 ? "grid-cols-2" : "grid-cols-1"
          }`}
        >
          {images.map((src, i) => (
            <div
              key={src}
              className={`relative ${images.length === 3 && i === 0 ? "col-span-2" : ""}`}
            >
              <img
                src={src}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                draggable={false}
                onError={() =>
                  setBrokenImages((prev) => new Set(prev).add(src))
                }
                className={`pointer-events-none block w-full object-cover ${
                  images.length === 1
                    ? "max-h-[420px]"
                    : images.length === 3 && i === 0
                      ? "h-48"
                      : "h-36"
                }`}
              />
              {preview?.hasVideo && i === 0 && (
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/55 text-white">
                    <svg
                      viewBox="0 0 24 24"
                      className="ml-0.5 h-5 w-5"
                      fill="currentColor"
                      aria-hidden
                    >
                      <path d="M7 4v16l13-8z" />
                    </svg>
                  </span>
                </span>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** 텔레그램 공식 게시글 미리보기 (사진·영상·전체 글). 우리 서버에는 저장하지 않는다
 * - 화면 가까이(위아래 약 한 화면) 왔을 때만 불러온다: 처음 열 때 상자 여러 개가 한꺼번에 받아져 느렸다
 * - 다 받아지기 전에는 우리가 가진 글(fallback)을 먼저 보여 주고, 다 받아지면 상자로 바꾼다
 */
export function TelegramPostEmbed({
  url,
  onOpenRoom,
  title,
  fallback,
}: {
  url: string;
  onOpenRoom: () => void;
  title: string;
  fallback?: ReactNode;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(240);
  const [near, setNear] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || near) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "500px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== "https://t.me" ||
        event.source !== ref.current?.contentWindow
      )
        return;
      try {
        const data =
          typeof event.data === "string"
            ? (JSON.parse(event.data) as { event?: string; height?: number })
            : null;
        if (data?.event === "resize" && data.height) {
          setHeight(Math.min(2000, Math.max(120, data.height)));
          setReady(true);
        }
      } catch {
        // 다른 메시지는 무시
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  const dark =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark");
  return (
    // 텔레그램 말풍선은 왼쪽 위가 각지고 꼬리(7px)가 튀어나와 어색해서, 꼬리만큼 왼쪽으로 밀고 둥근 틀로 잘라 낸다
    <div
      ref={boxRef}
      className="relative"
      onClick={(event) => event.stopPropagation()}
    >
      {!ready &&
        (fallback ?? (
          <div className="h-40 w-full animate-pulse rounded-[15px] bg-nl-elev" />
        ))}
      {near && (
        <div
          className={
            ready
              ? "relative overflow-hidden rounded-[15px]"
              : "pointer-events-none absolute inset-x-0 top-0 h-0 overflow-hidden opacity-0"
          }
          aria-hidden={!ready}
        >
          <iframe
            ref={ref}
            title="텔레그램 원본 게시글"
            src={`${url}?embed=1&userpic=false${dark ? "&dark=1" : ""}`}
            tabIndex={-1}
            // 스크롤바 절대 금지(사용자 요청): 상자 안에서 스크롤되지 않게 하고, 높이는 텔레그램이 알려 주는 값으로 맞춘다
            scrolling="no"
            // 상자 안(로고·이름·링크)은 눌리지 않게: 텔레그램 웹으로 튀어 나가는 것 방지
            className="pointer-events-none -ml-[7px] block w-[calc(100%+7px)] max-w-none overflow-hidden border-0"
            style={{ height }}
            // 높이 알림이 안 와도 다 받아졌으면 1.5초 뒤 상자로 바꾼다
            onLoad={() => window.setTimeout(() => setReady(true), 1500)}
          />
          {/* 투명 덮개: 아이폰은 iframe 에 pointer-events-none 이 안 먹어 상자 어디를 눌러도 텔레그램 글로 이동했다.
          덮개가 터치를 먼저 받아 아무 일도 하지 않는다(로고 자리만 아래 버튼으로 연다) */}
          <div
            aria-hidden
            className="absolute inset-0 z-10 rounded-xl"
            onClick={(event) => {
              event.stopPropagation();
              event.preventDefault();
            }}
            onTouchEnd={(event) => event.stopPropagation()}
          />
          {/* 상자 오른쪽 위 텔레그램 로고 자리: 누르면 이 방을 텔레그램 앱으로 연다 */}
          <button
            type="button"
            aria-label={`${title} 텔레그램에서 열기`}
            onClick={(event) => {
              event.stopPropagation();
              onOpenRoom();
            }}
            className="absolute top-0 right-0 z-20 h-12 w-14 rounded-tr-xl"
          />
        </div>
      )}
    </div>
  );
}

/**
 * 피드 영상: 화면에 절반 이상 보이면 소리 없이 자동 재생(반복), 벗어나면 멈춘다.
 * 영상을 못 받으면(주소 만료 등) 첫 장면 사진만 보여 준다.
 */
function AutoPlayVideo({ src, poster }: { src: string; poster?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const on = entries.some(
          (e) => e.isIntersecting && e.intersectionRatio >= 0.5,
        );
        if (on) void v.play().catch(() => undefined);
        else v.pause();
      },
      { threshold: [0, 0.5, 1] },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [src]);
  if (failed) {
    return poster ? (
      <img
        data-feed-media
        src={poster}
        alt=""
        referrerPolicy="no-referrer"
        className="mt-2.5 block max-h-[420px] w-full rounded-xl object-cover ring-1 ring-nl-line"
      />
    ) : null;
  }
  return (
    <video
      data-feed-media
      ref={ref}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      onError={() => setFailed(true)}
      className="pointer-events-none mt-2.5 block max-h-[420px] w-full rounded-xl bg-black object-contain ring-1 ring-nl-line"
    />
  );
}
