import type { KeyboardEvent, MouseEvent } from 'react';
import { trackTelegramOpen } from '../api/opens';
import { useMyFavorites } from '../hooks/useMyFavorites';
import { hapticSuccess, notifyUser, openRoomLink, useTelegram } from '../hooks/useTelegram';
import { useIsDeadLink } from '../utils/deadLinks';
import { useAuth } from '../providers/AuthProvider';
import { openLoginPrompt } from '../utils/loginPrompt';

interface ChannelQuickActionsProps {
  channelId: string;
  link: string | null | undefined;
  title?: string;
  /** 작게 (홈 피드 카드 등) */
  compact?: boolean;
  /** 텔레그램 버튼 숨기기 (다른 곳에 열기 버튼이 있을 때) */
  hideTelegram?: boolean;
}

/**
 * 목록 카드 오른쪽의 [☆ 즐겨찾기] [바로가기] 버튼.
 * 바로가기는 텔레그램의 그 방으로 바로 연다(미니앱이면 텔레그램 안에서).
 * 카드 클릭(상세로 이동)과 겹치지 않게 이벤트를 막는다.
 */
export function ChannelQuickActions({
  channelId,
  link,
  title,
  compact = false,
  hideTelegram = false,
}: ChannelQuickActionsProps) {
  const { webApp, isLocalBrowser } = useTelegram();
  const { status } = useAuth();
  const { favoriteIds, toggleFavorite, load } = useMyFavorites();
  const favorited = favoriteIds.has(channelId);

  const stop = (event: MouseEvent | KeyboardEvent) => {
    event.stopPropagation();
  };

  const onFavorite = async (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    if (status === 'loading') return;
    if (status !== 'authenticated') {
      openLoginPrompt({
        reason: '로그인하면 즐겨찾기가 저장돼요',
        onSuccess: async () => {
          await toggleFavorite(channelId).catch(() => undefined);
        },
      });
      return;
    }
    try {
      await toggleFavorite(channelId);
      hapticSuccess(webApp, isLocalBrowser);
    } catch {
      notifyUser(webApp, isLocalBrowser, '즐겨찾기를 바꾸지 못했어요.');
      await load();
    }
  };

  const linkDead = useIsDeadLink(link);
  const onOpen = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    if (!link) return;
    if (!openRoomLink(webApp, isLocalBrowser, link)) return;
    trackTelegramOpen(channelId);
  };

  return (
    <div className={`flex shrink-0 items-center self-center ${compact ? 'gap-1' : 'gap-1.5'}`} onKeyDown={stop}>
      {/* 즐겨찾기 안 한 방만 노란 별. 이미 즐겨찾기한 방은 별을 숨긴다(해제는 즐겨찾기 탭에서) */}
      {!favorited && (
        <button
          type="button"
          onClick={(event) => void onFavorite(event)}
          aria-label={`${title ?? ''} 즐겨찾기 추가`}
          className={`nl-orb-star flex items-center justify-center rounded-full text-nl-muted ${compact ? 'h-6 w-6' : 'h-8 w-8'}`}
        >
<svg viewBox="0 0 24 24" className={compact ? 'h-4 w-4' : 'h-[22px] w-[22px]'} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
            <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
          </svg>
        </button>
      )}
      {link && !hideTelegram && (
        <button
          type="button"
          onClick={onOpen}
          aria-label={`${title ?? ''} 텔레그램에서 바로가기`}
          className={`nl-orb-tg flex items-center justify-center rounded-full ${linkDead ? 'text-nl-muted opacity-50' : 'text-[#2aabee]'} ${compact ? 'h-6 w-6' : 'h-8 w-8'}`}
        >
          <svg viewBox="0 0 24 24" className={compact ? 'h-4 w-4' : 'h-[22px] w-[22px]'} fill="currentColor" aria-hidden>
            <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** 카드 아래 줄 오른쪽 [✈ 이동] 버튼: 텔레그램의 그 방으로 바로 연다 */
export function TelegramMoveButton({
  channelId,
  link,
  title,
}: {
  channelId: string;
  link: string | null | undefined;
  title?: string;
}) {
  const { webApp, isLocalBrowser } = useTelegram();
  const linkDead = useIsDeadLink(link);
  if (!link) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        event.preventDefault();
        if (!openRoomLink(webApp, isLocalBrowser, link)) return;
        trackTelegramOpen(channelId);
      }}
      onKeyDown={(event) => event.stopPropagation()}
      aria-label={linkDead ? `${title ?? ''} 초대링크가 바뀌었어요` : `${title ?? ''} 텔레그램으로 이동`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1 text-[12px] font-semibold active:scale-95 ${
        linkDead ? 'bg-nl-card text-nl-muted ring-1 ring-nl-line' : 'bg-[#dbe7f5] text-[#0f1d30]'
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden>
        <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
      </svg>
      {linkDead ? '링크 만료' : '이동'}
    </button>
  );
}
