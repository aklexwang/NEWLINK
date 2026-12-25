import { useEffect, useMemo, useRef, useState } from "react";
import {
  IMPERSONATION_CHILDREN_ABOVE,
  ImpersonationTape,
} from "./ImpersonationTape";
import { useNavigate } from "react-router-dom";
import {
  POST_SEARCH_MIN_CHARS,
  postQueryLength,
  searchPosts,
  type PostSearchItem,
} from "../api/postSearch";
import { useTelegram, openRoomLink } from "../hooks/useTelegram";
import { getChannelAvatarSources } from "../utils/channelAvatar";
import { channelDetailPath } from "../utils/channelDetailPath";

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}일 전`;
  return new Date(iso).toLocaleDateString("ko-KR", {
    year: "2-digit",
    month: "numeric",
    day: "numeric",
  });
}

/** 검색어 부분만 굵게 */
function Highlight({ text, q }: { text: string; q: string }) {
  const parts = useMemo(() => {
    const k = q.trim();
    if (!k) return [text];
    const out: (string | { hit: string })[] = [];
    const lower = text.toLowerCase();
    const kl = k.toLowerCase();
    let i = 0;
    while (i < text.length) {
      const j = lower.indexOf(kl, i);
      if (j < 0) {
        out.push(text.slice(i));
        break;
      }
      if (j > i) out.push(text.slice(i, j));
      out.push({ hit: text.slice(j, j + k.length) });
      i = j + k.length;
    }
    return out;
  }, [text, q]);
  return (
    <>
      {parts.map((p, idx) =>
        typeof p === "string" ? (
          <span key={idx}>{p}</span>
        ) : (
          <mark
            key={idx}
            className="rounded bg-[var(--nl-day)] px-1 font-bold text-white"
          >
            {p.hit}
          </mark>
        ),
      )}
    </>
  );
}

function Avatar({ item }: { item: PostSearchItem }) {
  const sources = useMemo(
    () =>
      getChannelAvatarSources({
        avatarUrl: item.channel.avatarUrl,
        link: item.channel.link,
      }),
    [item.channel.avatarUrl, item.channel.link],
  );
  const [idx, setIdx] = useState(0);
  const src = sources[idx];
  if (!src)
    return (
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-nl-elev text-sm font-bold text-nl-muted">
        {item.channel.title.slice(0, 1)}
      </div>
    );
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setIdx((i) => i + 1)}
      className="h-10 w-10 shrink-0 rounded-full bg-nl-elev object-cover"
    />
  );
}

/** 검색 결과 "글" 탭: 방 안 글에서 이름·단어를 찾은 결과 */
export function PostSearchResults({ keyword }: { keyword: string }) {
  const navigate = useNavigate();
  const { webApp, isLocalBrowser } = useTelegram();
  const [items, setItems] = useState<PostSearchItem[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reqId = useRef(0);
  const tooShort = postQueryLength(keyword) < POST_SEARCH_MIN_CHARS;

  useEffect(() => {
    setItems([]);
    setNextBefore(null);
    setError(null);
    if (tooShort) return;
    const id = ++reqId.current;
    setLoading(true);
    searchPosts(keyword)
      .then((r) => {
        if (id !== reqId.current) return;
        setItems(r.items);
        setNextBefore(r.nextBefore);
        if (r.blocked) setError("이 검색어는 찾을 수 없어요.");
      })
      .catch(
        () =>
          id === reqId.current &&
          setError("글을 불러오지 못했어요. 잠시 뒤 다시 해 주세요."),
      )
      .finally(() => id === reqId.current && setLoading(false));
  }, [keyword, tooShort]);

  const more = async () => {
    if (!nextBefore || loading) return;
    setLoading(true);
    try {
      const r = await searchPosts(keyword, nextBefore);
      setItems((prev) => [...prev, ...r.items]);
      setNextBefore(r.nextBefore);
    } catch {
      setError("더 불러오지 못했어요.");
    } finally {
      setLoading(false);
    }
  };

  if (tooShort)
    return (
      <p className="px-4 py-10 text-center text-[14px] text-nl-muted">
        글 검색은 {POST_SEARCH_MIN_CHARS}글자 이상 입력해 주세요.
      </p>
    );

  return (
    <div className="px-4 pb-6">
      {items.map((item) => {
        const detail = channelDetailPath(item.channel);
        return (
          <article
            key={`${item.kind}-${item.channel.id}-${item.messageId}`}
            className={
              item.channel.impersonation
                ? `relative my-2 px-3 py-3 ${IMPERSONATION_CHILDREN_ABOVE}`
                : "border-b border-nl-line py-3"
            }
          >
            {item.channel.impersonation && <ImpersonationTape />}
            <button
              type="button"
              onClick={() => detail && navigate(detail)}
              className="relative flex w-full items-center gap-2.5 text-left"
            >
              <Avatar item={item} />
              <div className="min-w-0 flex-1">
                <p className="flex min-w-0 items-center gap-1.5 text-[15px] font-bold text-nl-text">
                  <span className="truncate">{item.channel.title}</span>
                </p>
                <p className="text-[12px] text-nl-muted">
                  {item.kind === "group" ? "그룹" : "채널"} ·{" "}
                  {item.channel.category} · {timeAgo(item.postedAt)}
                </p>
              </div>
            </button>
            <p className="mt-2 whitespace-pre-wrap break-words text-[14px] leading-relaxed text-nl-text/90">
              <Highlight text={item.snippet} q={keyword} />
            </p>
            <div className="mt-2 flex justify-end">
              <button
                type="button"
                onClick={() => openRoomLink(webApp, isLocalBrowser, item.url)}
                aria-label={`${item.channel.title} 텔레그램으로 이동`}
                className="inline-flex items-center gap-1 rounded-full bg-[#dbe7f5] px-3 py-1 text-[12px] font-semibold text-[#0f1d30] active:scale-95"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-3 w-3"
                  fill="currentColor"
                  aria-hidden
                >
                  <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
                </svg>
                이동
              </button>
            </div>
          </article>
        );
      })}
      {loading && (
        <p className="py-6 text-center text-[14px] text-nl-muted">찾는 중…</p>
      )}
      {!loading && error && (
        <p className="py-6 text-center text-[14px] text-nl-muted">{error}</p>
      )}
      {!loading && !error && items.length === 0 && (
        <p className="py-10 text-center text-[14px] text-nl-muted">
          "{keyword}"이(가) 들어간 글이 없어요.
        </p>
      )}
      {!loading && nextBefore && (
        <button
          type="button"
          onClick={() => void more()}
          className="mt-3 h-12 w-full rounded-2xl bg-nl-card text-[15px] font-semibold text-nl-text ring-1 ring-nl-line"
        >
          더 보기
        </button>
      )}
    </div>
  );
}
