import { ChannelJoinSheet } from './ChannelJoinSheet';
import { EmergencyNotice } from './EmergencyNotice';
import { NoticeButton, NoticePanel } from './NoticePanel';
import { FeedGearButton } from './FeedGearButton';
import { SideDrawerHost } from './SideDrawerHost';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import WebApp from '@twa-dev/sdk';
import { useTelegramFullscreen } from '../hooks/useTelegramFullscreen';
import { RESUME_KEY } from '../hooks/useTelegram';
import { NewLinkLogo } from './NewLinkLogo';
import { HOME_RESET_EVENT } from '../utils/homeReset';
import { BottomNav } from './BottomNav';
import { ScrollTopButton } from './ScrollTopButton';
import { AppPopupHost } from './AppPopup';
import { useAuth } from '../providers/AuthProvider';
import { checkInOnce, resetStars } from '../utils/starStore';
import { useVersionRefreshOnNav } from '../utils/useVersionRefreshOnNav';

/** 화면(경로)별 스크롤 위치. 뒤로 가기 때 복원하는 데 쓴다 */
const savedScroll = new Map<string, number>();

/**
 * 다른 화면으로 이동하면 맨 위부터 보여 준다.
 * 뒤로/앞으로 가기(POP)일 때는 보던 위치로 되돌린다 (목록이 늦게 그려지면 잠깐 기다렸다가).
 */
function useScrollReset() {
  const location = useLocation();
  const navType = useNavigationType();
  const prevKey = useRef(location.key);
  const prevPath = useRef(location.pathname);

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
  }, []);

  // 화면이 바뀐 뒤에는 이미 새 화면 높이에 맞춰 줄어든 값이라, 스크롤할 때마다 미리 적어 둔다
  useEffect(() => {
    const onScroll = () => savedScroll.set(prevKey.current, window.scrollY);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (prevKey.current === location.key) return;
    const pathChanged = prevPath.current !== location.pathname;
    prevKey.current = location.key;
    prevPath.current = location.pathname;

    if (navType === 'POP') {
      const y = savedScroll.get(location.key);
      if (y == null) {
        if (pathChanged) window.scrollTo(0, 0);
        return;
      }
      // 목록을 다시 불러오는 동안(최대 2.5초) 위치가 맞을 때까지 되풀이. 사용자가 손대면 멈춘다
      const started = Date.now();
      let raf = 0;
      let stopped = false;
      const stop = () => {
        stopped = true;
      };
      const restore = () => {
        if (stopped) return;
        window.scrollTo(0, y);
        if (Math.abs(window.scrollY - y) > 2 && Date.now() - started < 2500) {
          raf = requestAnimationFrame(restore);
        }
      };
      window.addEventListener('wheel', stop, { passive: true, once: true });
      window.addEventListener('touchstart', stop, { passive: true, once: true });
      restore();
      return () => {
        cancelAnimationFrame(raf);
        window.removeEventListener('wheel', stop);
        window.removeEventListener('touchstart', stop);
      };
    }
    // 같은 화면 안에서 주소 뒤 조건만 바뀐 경우(탭·필터)는 위치를 건드리지 않는다
    if (pathChanged) window.scrollTo(0, 0);
  }, [location.key, location.pathname, navType]);
}

/**
 * 공유 링크(t.me/봇?startapp=c_<채널 id>)로 들어오면 그 채널 상세로 바로 보낸다. 앱을 연 뒤 한 번만
 */
function useStartParam() {
  const navigate = useNavigate();
  useEffect(() => {
    let param: string;
    try {
      param = WebApp.initDataUnsafe?.start_param ?? '';
    } catch {
      return;
    }
    if (!param.startsWith('c_')) {
      resumeAfterRoom(navigate);
      return;
    }
    const key = `nl-start-param:${param}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
    } catch {
      /* 저장 못 해도 이동은 한다 */
    }
    const id = param.slice(2);
    if (/^[0-9a-f-]{36}$/i.test(id)) navigate(`/c/id/${id}`);
  }, [navigate]);
}

/**
 * 큰 화면 안드로이드에서 방으로 가느라 미니앱을 닫았을 때: 30분 안에 다시 열면 보던 화면·위치로 돌려 준다
 */
function resumeAfterRoom(navigate: ReturnType<typeof useNavigate>) {
  let saved: { path?: string; y?: number; at?: number } | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(RESUME_KEY) ?? 'null');
    localStorage.removeItem(RESUME_KEY);
  } catch {
    return;
  }
  if (!saved?.path || !saved.at || Date.now() - saved.at > 30 * 60 * 1000) return;
  if (!saved.path.startsWith('/') || saved.path.startsWith('/admin')) return;
  if (location.pathname + location.search !== saved.path) navigate(saved.path, { replace: true });
  const y = Number(saved.y) || 0;
  if (y > 0) {
    // 목록이 그려진 뒤 위치를 맞춘다 (늦게 그려지는 피드를 위해 몇 번 다시 시도)
    [300, 800, 1600].forEach((ms) =>
      window.setTimeout(() => {
        if (Math.abs(window.scrollY - y) > 40) window.scrollTo(0, y);
      }, ms),
    );
  }
}

/** 전체 화면일 때 텔레그램 버튼 줄(✕ 닫기 … ⌄ ⋮) 사이: 닫기 옆에 로고, 오른쪽에 MY */
function TelegramBarContent() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <div
      className="nl-fs-only absolute inset-x-0 items-center justify-between"
      style={{
        top: 'var(--nl-sys-top)',
        height: 'var(--nl-bar-h)',
        paddingLeft: 'var(--nl-bar-left)',
        paddingRight: 'var(--nl-bar-right)',
      }}
    >
      <button
        type="button"
        aria-label="홈"
        onClick={() => (pathname === '/' ? window.dispatchEvent(new Event(HOME_RESET_EVENT)) : navigate('/'))}
        className="flex min-w-0 shrink items-center overflow-hidden"
      >
        <NewLinkLogo compact />
      </button>
      {/* 폰마다 텔레그램 버튼 폭이 달라서: 버튼은 줄바꿈·찌그러짐 없이 작게, 모자라면 로고가 먼저 줄어든다 */}
      <div className="ml-2 flex shrink-0 items-center gap-1.5">
        {/* 공지 종 · 피드 설정 톱니(홈에서만) (MY 는 아래 메뉴 "내정보") */}
        <NoticeButton />
        <FeedGearButton />
      </div>
    </div>
  );
}

export function AppLayout() {
  // 12/31: 메뉴를 옮길 때 새 버전이면 조용히 바꾼다 (알림은 띄우지 않는다)
  useVersionRefreshOnNav();
  // 별 (12/28): 앱에 들어오면 오늘치 별을 받는다. umbra 가 아니면 서버가 404 라 아무 일도 안 생긴다
  const { status: starAuthStatus } = useAuth();
  useEffect(() => {
    if (starAuthStatus === 'authenticated') void checkInOnce();
    if (starAuthStatus === 'guest') resetStars();
  }, [starAuthStatus]);
  useTelegramFullscreen();
  useScrollReset();
  useStartParam();
  // 회원 화면에서는 스크롤 막대를 감춘다 (어드민은 그대로)
  useEffect(() => {
    document.documentElement.classList.add('nl-member');
    return () => document.documentElement.classList.remove('nl-member');
  }, []);

  return (
    <div className="mx-auto min-h-full max-w-lg bg-nl-bg pt-[var(--nl-safe-top)] pb-[calc(68px+var(--nl-sab))] text-nl-text">
      {/* 전체 화면일 때 상태바·텔레그램 버튼 뒤를 가리는 띠 (스크롤한 글이 그 밑으로 비치지 않게) */}
      <div className="fixed inset-x-0 top-0 z-[35] h-[var(--nl-safe-top)] bg-nl-bg">
        <TelegramBarContent />
      </div>
      <Outlet />
      <ScrollTopButton />
      <NoticePanel />
      <BottomNav />
      <SideDrawerHost />
      <ChannelJoinSheet />
      <EmergencyNotice />
      {/* 회원앱 팝업 (12/30) */}
      <AppPopupHost />
    </div>
  );
}
