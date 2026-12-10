import { useEffect, useMemo, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { trackTelegramOpen } from '../api/opens';
import { openRoomLink, useTelegram } from '../hooks/useTelegram';
import { useIsDeadLink } from '../utils/deadLinks';
import type { ChannelSummary } from '../api/stats';
import type { Channel } from '../types/channel';
import { extractTelegramUsername, getChannelAvatarSources } from '../utils/channelAvatar';
import { channelDetailPath, isInviteLink } from '../utils/channelDetailPath';
import { extractContacts } from '../utils/channelSummary';
import { categoryGroupColor } from '../utils/feedGroups';
import { formatMemberNumber, formatNumber } from '../utils/memberDisplay';
import { InitialAvatar } from './InitialAvatar';
import { isBlankAvatarImage } from '../utils/avatarFallback';
import { VerifiedBadge } from './VerifiedBadge';
import { PublicPrivateBadge } from './PublicPrivateBadge';

interface ChannelCardProps {
  channel: Channel;
  /** 순위·추이·글 수 요약. 불러오는 중이면 없음 */
  summary?: ChannelSummary;
  emoji: string;
  iconUrl?: string | null;
  recommended?: boolean;
  favorited?: boolean;
  onRecommend?: (id: string) => void;
  onToggleFavorite?: (id: string) => void;
  showFavorite?: boolean;
  /** 즐겨찾기 목록: 별 대신 [해제] 버튼 */
  removeMode?: boolean;
}

/** 개설일: 2026.10 처럼 연·월만 */
function formatYearMonth(value: string | null | undefined): string {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * 검색·즐겨찾기 목록 카드.
 * 모든 방 같은 모양: 제목·@아이디·구분·카테고리 / 회원·개설일·최근 7일 게시글 / 공식아이디·텔레그램 보기.
 * 소개글 전체는 보여주지 않는다(상세 화면에서 본다).
 */
export function ChannelCard({
  channel,
  summary,
  favorited = false,
  onToggleFavorite,
  showFavorite = true,
  removeMode = false,
}: ChannelCardProps) {
  const navigate = useNavigate();
  const { webApp, isLocalBrowser } = useTelegram();
  const path = channelDetailPath(channel);
  const promoted = channel.isPromoted;
  // 등록 때 승인한 사진이 없어도 텔레그램 프로필 사진(프록시 → userpic)을 차례로 시도한다
  const avatarSources = useMemo(
    () => getChannelAvatarSources({ avatarUrl: channel.avatarUrl, link: channel.link }),
    [channel.avatarUrl, channel.link],
  );
  const [sourceIndex, setSourceIndex] = useState(0);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarSrc = avatarSources[sourceIndex];
  const showChannelAvatar = Boolean(avatarSrc && !avatarFailed);

  useEffect(() => {
    setSourceIndex(0);
    setAvatarFailed(false);
  }, [channel.id, channel.avatarUrl, channel.link, avatarSources]);

  const handle = (channel.username ?? '').replace(/^@/, '');
  const linkDead = useIsDeadLink(channel.link);
  const contacts = useMemo(
    () => extractContacts(channel.description, handle),
    [channel.description, handle],
  );
  const members = formatMemberNumber(channel.memberCount);
  const isGroup = channel.linkType === 'group';
  // @아이디가 없는 초대 링크 방: 텔레그램이 바깥에 글을 보여 주지 않는다
  const isInviteOnly =
    isInviteLink(channel.link) || (!handle && !extractTelegramUsername(channel.link ?? ''));
  // 수집 계정이 회원이라 글을 읽은 비공개 방은 숫자를 그대로 보여 준다
  const isPrivate = isInviteOnly && !(summary && summary.collectedPosts > 0);

  const openDetail = () => {
    if (path) navigate(path);
  };
  const stop = (event: MouseEvent | KeyboardEvent) => event.stopPropagation();
  const openHandle = (event: MouseEvent, target: string) => {
    event.stopPropagation();
    openRoomLink(webApp, isLocalBrowser, `https://t.me/${target}`);
  };

  const accent = categoryGroupColor(channel.category);

  return (
    <article className="relative overflow-hidden rounded-[20px] bg-nl-elev ring-1 ring-nl-line shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_2px_10px_rgba(0,0,0,0.25)]">
      <div className="flex items-center gap-3 px-4 pt-4 pb-3">
        <div
          role="link"
          tabIndex={0}
          onClick={openDetail}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'Enter') openDetail();
          }}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          {showChannelAvatar ? (
            <img
              src={avatarSrc}
              alt=""
              referrerPolicy="no-referrer"
              onLoad={(event) => {
                if (!isBlankAvatarImage(event.currentTarget)) return;
                if (sourceIndex + 1 < avatarSources.length) setSourceIndex((index) => index + 1);
                else setAvatarFailed(true);
              }}
              onError={() => {
                if (sourceIndex + 1 < avatarSources.length) {
                  setSourceIndex((index) => index + 1);
                } else {
                  setAvatarFailed(true);
                }
              }}
              className={`h-14 w-14 shrink-0 rounded-2xl object-cover ${
                promoted ? 'ring-2 ring-amber-300' : 'ring-1 ring-nl-line'
              }`}
            />
          ) : (
            <div
              className={`flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl ring-1 ring-nl-line ${
                promoted ? 'bg-amber-100' : 'bg-nl-elev'
              }`}
            >
              <InitialAvatar title={channel.title} seed={channel.link || channel.id} textClass="text-[18px]" />
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="text-[16px] font-bold leading-snug break-keep text-tg-text [overflow-wrap:anywhere]">
              <span className="mr-1.5 inline-flex align-[-2px]">
                <PublicPrivateBadge link={channel.link} />
              </span>
              {channel.title}
              {channel.isVerified && (
                <span className="ml-1 inline-flex align-[-2px]">
                  <VerifiedBadge size="sm" />
                </span>
              )}
            </p>
            {/* @아이디 · 채널/그룹 · 카테고리 (비공개 방은 🔒 비공개) */}
            <p className="mt-0.5 truncate text-[12.5px] text-nl-muted">
              {handle ? `@${handle}` : '🔒 비공개'} · {isGroup ? '그룹' : '채널'}
              {channel.category && (
                <>
                  {' · '}
                  <span className="font-semibold" style={{ color: accent }}>
                    {channel.category}
                  </span>
                </>
              )}
              {promoted && (
                <span className="ml-1.5 rounded-md bg-tg-open-bg px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-tg-link">
                  AD
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {showFavorite && onToggleFavorite && removeMode && (
            <button
              type="button"
              onClick={() => onToggleFavorite(channel.id)}
              aria-label="즐겨찾기 해제"
              className="h-9 rounded-full px-3 text-[13px] font-semibold text-nl-muted ring-1 ring-nl-line active:scale-95"
            >
              해제
            </button>
          )}
          {/* 즐겨찾기 안 한 방만 노란 별. 이미 즐겨찾기한 방은 별을 숨긴다 */}
          {showFavorite && onToggleFavorite && !removeMode && !favorited && (
            <button
              type="button"
              onClick={() => onToggleFavorite(channel.id)}
              aria-label="즐겨찾기 추가"
              className="nl-orb-star flex h-8 w-8 items-center justify-center rounded-full text-nl-muted"
            >
<svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
                <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* 숫자 줄: 모든 방이 같은 자리에 같은 항목 (회원 · 개설일 · 최근 7일 게시글) */}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 pb-3 text-[12.5px]">
        <span>
          <span className="text-nl-muted">{isGroup ? '멤버' : '회원'}</span>{' '}
          <b className="text-tg-text">{members ? `${members}명` : '-'}</b>
        </span>
        <span>
          <span className="text-nl-muted">개설일</span>{' '}
          <b className="text-tg-text">{formatYearMonth(channel.createdOn)}</b>
        </span>
        <span>
          <span className="text-nl-muted">최근 7일 게시글</span>{' '}
          <b className="text-tg-text">
            {isPrivate || (summary?.posts7d ?? channel.posts7d) == null
              ? '-'
              : `${formatNumber(summary?.posts7d ?? channel.posts7d ?? 0)}개`}
          </b>
        </span>
      </div>

      {/* 공식아이디 (소개글의 연락처) · 텔레그램 보기 */}
      <div className="flex items-center gap-2 border-t border-nl-line/60 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px]">
          {contacts.length > 0 && <span className="text-nl-muted">공식아이디</span>}
          {contacts.map((contact) => (
            <button
              key={contact.handle}
              type="button"
              onClick={(event) => openHandle(event, contact.handle)}
              onKeyDown={stop}
              className="truncate font-semibold text-tg-link"
            >
              @{contact.handle}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            openRoomLink(webApp, isLocalBrowser, channel.link);
            trackTelegramOpen(channel.id);
          }}
          aria-label={linkDead ? `${channel.title} 초대링크가 바뀌었어요` : `${channel.title} 텔레그램에서 보기`}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12px] ring-1 active:scale-95 ${
            linkDead ? 'bg-nl-card text-nl-muted ring-nl-line' : 'bg-[#2AABEE] text-white ring-[#2AABEE]'
          }`}
        >
          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden>
            <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
          </svg>
          <span className="font-semibold">{linkDead ? '링크 만료' : '텔레그램 보기'}</span>
        </button>
      </div>
    </article>
  );
}
