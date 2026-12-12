import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { trackRankAdClick } from '../api/ranking';
import type { RankingChannel } from '../types/ranking';
import { getChannelAvatarSources } from '../utils/channelAvatar';
import { channelDetailPath, isInviteLink } from '../utils/channelDetailPath';
import { formatPercent } from '../utils/formatCount';
import {
  deltaTone,
  formatDeltaLine,
  formatNumber,
  resolveMemberDelta,
} from '../utils/memberDisplay';
import { ChannelQuickActions, TelegramMoveButton } from './ChannelQuickActions';
import { GradeBadge } from './GradeBadge';
import { InitialAvatar } from './InitialAvatar';
import { isBlankAvatarImage } from '../utils/avatarFallback';
import { VerifiedBadge } from './VerifiedBadge';
import { Sparkline } from './Sparkline';

interface RankingChannelCardProps {
  /** 광고 자리면 null */
  rank: number | null;
  /** 순위 광고 자리면 광고 id (AD 표시·클릭 집계) */
  adId?: string;
  channel: RankingChannel;
  avatarUrl?: string | null;
  onOpen: () => void;
  /** 즐겨찾기 목록: 별 대신 [해제] 버튼 */
  onRemoveFavorite?: () => void;
}

export function RankingChannelCard({
  rank,
  adId,
  channel,
  avatarUrl,
  onOpen,
  onRemoveFavorite,
}: RankingChannelCardProps) {
  const navigate = useNavigate();
  const medal = rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : null;
  const isAd = Boolean(adId);
  // 7일 증감은 수집 7일 미만이면 값이 없어 표시를 숨긴다
  const delta7d = resolveMemberDelta(
    channel.memberDelta7d,
    channel.participantsCount,
    channel.growth7d,
  );
  // '7일 +812' 에서 숫자 부분만 보여 준다
  const deltaValue = formatDeltaLine('7일', delta7d)?.replace(/^7일\s*/, '') ?? null;
  const tone = deltaTone(delta7d);
  const growthClass =
    tone === 'up' ? 'text-emerald-600' : tone === 'down' ? 'text-red-500' : 'text-tg-text';
  const lowData = Boolean(channel.badges?.some((badge) => badge.code === 'low_data'));

  const openDetail = () => {
    const path = channelDetailPath(channel);
    if (path) navigate(path);
    else onOpen();
  };

  const avatarSources = useMemo(
    () => getChannelAvatarSources({ avatarUrl, link: channel.link }),
    [avatarUrl, channel.link],
  );
  const [sourceIndex, setSourceIndex] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSourceIndex(0);
    setFailed(false);
  }, [channel.link, avatarUrl, avatarSources]);

  const currentSrc = avatarSources[sourceIndex];

  const isGroup = channel.linkType === 'group';
  const handle = (channel.username ?? '').replace(/^@/, '');
  // 데이터 부족 배지는 등급 배지 옆 표시로 대신하고, 나머지 배지만 최대 3개
  const tags = (channel.badges ?? []).filter((badge) => badge.code !== 'low_data').slice(0, 3);
  const top3 = rank != null && rank <= 3;

  const isPrivateRoom = isInviteLink(channel.link);

  return (
    // 등급 배지가 버튼이라 카드는 button 이 아니라 role="link" 로 둔다 (버튼 안 버튼 방지)
    <article
      role="link"
      tabIndex={0}
      onClick={openDetail}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openDetail();
        }
      }}
      onClickCapture={() => {
        if (adId) trackRankAdClick(adId);
      }}
      // 스레드형: 카드 상자 없이 줄 구분선만 (광고는 왼쪽 노란 줄)
      className={`cursor-pointer border-b border-nl-line py-3.5 transition-colors active:bg-white/[0.03] ${
        isAd ? 'border-l-2 border-l-amber-400 pl-2' : ''
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="flex w-[38px] shrink-0 flex-col items-center">
        <div className="relative">
          <div className="flex h-[38px] w-[38px] items-center justify-center overflow-hidden rounded-full bg-nl-elev ring-1 ring-nl-line">
            {currentSrc && !failed ? (
              <img
                src={currentSrc}
                alt=""
                referrerPolicy="no-referrer"
                onLoad={(event) => {
                  if (!isBlankAvatarImage(event.currentTarget)) return;
                  if (sourceIndex + 1 < avatarSources.length) setSourceIndex((index) => index + 1);
                  else setFailed(true);
                }}
                onError={() => {
                  if (sourceIndex + 1 < avatarSources.length) {
                    setSourceIndex((index) => index + 1);
                  } else {
                    setFailed(true);
                  }
                }}
                className="h-full w-full object-cover"
              />
            ) : (
              <InitialAvatar title={channel.title} seed={channel.link || channel.id} textClass="text-[13px]" />
            )}
          </div>
          {/* 순위 배지: 광고는 AD, 1~3위는 메달, 그 밖은 숫자 */}
          {isAd ? (
            <span className="absolute -top-1.5 -left-1.5 flex h-[18px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-extrabold tracking-wide text-slate-900 shadow-sm ring-1 ring-nl-bg">
              AD
            </span>
          ) : rank == null ? null : (
            <span
              className={`absolute -top-1.5 -left-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-0.5 text-[10px] font-bold tabular-nums shadow-sm ring-1 ring-nl-bg ${
                top3 ? 'bg-nl-bg text-[12px]' : 'bg-nl-text text-nl-bg'
              }`}
            >
              {medal ?? rank}
            </span>
          )}
        </div>
        </div>

        <div className="min-w-0 flex-1">
          {/* 채널 이름은 줄이지 않고 다 보여 준다 (길면 다음 줄로) */}
          <p className="text-[15px] font-bold leading-snug break-keep text-tg-text [overflow-wrap:anywhere]">
            {/* 이름 앞 등급 신호 막대 (누르면 등급 설명) */}
            <span className="mr-1.5 inline-flex align-[-1px]">
              <GradeBadge
                grade={channel.grade ?? null}
                size="sm"
                variant="bars"
                channelId={channel.id}
                linkType={channel.linkType}
                score={channel.score}
                lowData={lowData}
              />
            </span>
            {channel.title}
            {channel.isVerified && (
              <span className="ml-1 inline-flex align-[-2px]">
                <VerifiedBadge size="sm" />
              </span>
            )}
          </p>
          <p className="mt-0.5 truncate text-[12px] text-nl-muted">
            {[isGroup ? '그룹' : '채널', channel.category, handle ? `@${handle}` : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        {onRemoveFavorite && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onRemoveFavorite();
            }}
            className="h-8 shrink-0 self-center rounded-full px-3 text-[12px] font-semibold text-nl-muted ring-1 ring-nl-line active:scale-95"
          >
            해제
          </button>
        )}
        {/* 즐겨찾기 별만 오른쪽 위 (텔레그램 이동은 아래 줄 오른쪽 [✈ 이동]) */}
        <ChannelQuickActions channelId={channel.id} link={channel.link} title={channel.title} hideTelegram />
      </div>

      <div className="mt-2.5 ml-[50px] flex items-center gap-2">
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-1">
          <div className="min-w-0">
            <p className="text-[10px] text-nl-muted">{isGroup ? '멤버' : '회원'}</p>
            <p className="mt-0.5 truncate text-[14px] font-bold tabular-nums text-tg-text">
              {formatNumber(channel.participantsCount) || '—'}
            </p>
          </div>
          <div className="min-w-0">
            {/* 그룹은 조회 수가 없어서 조회율 대신 7일 대화 수 */}
            <p className="text-[10px] text-nl-muted">{isGroup ? '7일 대화' : '조회율'}</p>
            <p className="mt-0.5 truncate text-[14px] font-bold tabular-nums text-tg-text">
              {isGroup ? formatNumber(channel.posts7d ?? null) || '—' : formatPercent(channel.viewRate ?? null)}
            </p>
          </div>
          <div className="min-w-0">
            <p className="text-[10px] text-nl-muted">7일 변화</p>
            <p className={`mt-0.5 truncate text-[14px] font-bold tabular-nums ${growthClass}`}>
              {deltaValue ?? '—'}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end">
          <Sparkline values={channel.sparkline14 ?? []} />
          <span className="text-[9px] text-nl-muted">최근 2주</span>
        </div>
      </div>

      {/* 맨 앞에 공개/비공개 글자 → 신규·인기 같은 태그 → 데이터 모으는 중 */}
      <div className="mt-2 ml-[50px] flex flex-wrap items-center gap-1.5">
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
            isPrivateRoom ? 'bg-red-500/12 text-red-400' : 'bg-emerald-500/12 text-emerald-400'
          }`}
        >
          {isPrivateRoom ? '비공개' : '공개'}
        </span>
          {tags.map((badge) => (
            <span
              key={badge.code}
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                badge.code === 'member_surge' ? 'bg-amber-500/15 text-amber-400' : 'bg-nl-accent/10 text-nl-accent'
              }`}
            >
              {badge.label}
            </span>
          ))}
          {lowData && (
            <span className="rounded-full bg-nl-card px-2 py-0.5 text-[11px] text-nl-muted">
              데이터 모으는 중
            </span>
          )}
        <span className="ml-auto">
          <TelegramMoveButton channelId={channel.id} link={channel.link} title={channel.title} />
        </span>
      </div>
    </article>
  );
}
