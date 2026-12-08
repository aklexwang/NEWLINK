import { useEffect, useMemo } from 'react';
import WebApp from '@twa-dev/sdk';
import { toastMessage } from '../providers/ToastProvider';
import { openLoginPrompt } from '../utils/loginPrompt';
import { deadLinkInfo, openDeadLinkPrompt } from '../utils/deadLinks';
import { startTelegramOpenTimer } from '../utils/rum';

function isRealTelegramEnv(): boolean {
  try {
    if (typeof window !== 'undefined') {
      const w = window as Window & {
        TelegramWebviewProxy?: unknown;
        Telegram?: { WebApp?: { initData?: string } };
      };
      // Mini App WebView만 진짜 텔레그램 환경으로 본다.
      // UA에 Telegram이 있어도(인앱 브라우저) initData가 없으면 웹 로그인 위젯을 써야 한다.
      if (w.TelegramWebviewProxy) return true;
      if (w.Telegram?.WebApp?.initData) return true;
    }
    if (typeof WebApp?.ready !== 'function') return false;
    return Boolean(WebApp.initData);
  } catch {
    return false;
  }
}

export function useTelegram() {
  const initData = WebApp.initData ?? '';
  const user = WebApp.initDataUnsafe?.user;
  const isLocalBrowser = !isRealTelegramEnv();

  useEffect(() => {
    if (isLocalBrowser) return;

    try {
      WebApp.ready();
      WebApp.expand?.();
    } catch (error) {
      console.warn('[useTelegram] init skipped:', error);
    }
  }, [initData, isLocalBrowser]);

  return useMemo(
    () => ({
      initData,
      user,
      webApp: WebApp,
      colorScheme: WebApp.colorScheme,
      isExpanded: WebApp.isExpanded,
      isLocalBrowser,
    }),
    [initData, user, isLocalBrowser],
  );
}

/** 회원 알림 — window.alert 금지 (브라우저가 origin/도메인을 표시함) */
export function notifyUser(
  _webApp: typeof WebApp,
  _isLocalBrowser: boolean,
  message: string,
) {
  toastMessage(message, 'info');
}

export function hapticSuccess(webApp: typeof WebApp, isLocalBrowser: boolean) {
  if (isLocalBrowser) return;

  try {
    webApp.HapticFeedback?.notificationOccurred?.('success');
  } catch {
    // ignore
  }
}

/** 텔레그램 앱 안(미니앱 웹뷰)인지 — initData 가 비어 있어도(키보드 버튼으로 연 경우 등) platform 으로 판단 */
function insideTelegramApp(webApp: typeof WebApp): boolean {
  try {
    const w = window as Window & {
      TelegramWebviewProxy?: unknown;
      Telegram?: { WebApp?: { platform?: string } };
    };
    if (w.TelegramWebviewProxy) return true;
    const platform = w.Telegram?.WebApp?.platform ?? webApp.platform;
    return Boolean(platform && platform !== 'unknown');
  } catch {
    return false;
  }
}

// 방 링크 이동은 로그인한 회원만 (AuthProvider 가 로그인 상태를 알려 준다). null = 아직 확인 중
let roomLinkAllowed: boolean | null = null;
let pendingRoom: { webApp: typeof WebApp; isLocalBrowser: boolean; link: string } | null = null;
let pendingTimer: number | null = null;

export function setRoomLinkAllowed(allowed: boolean | null) {
  roomLinkAllowed = allowed;
  if (allowed === null || !pendingRoom) return;
  // 앱을 막 열고 로그인 확인이 끝나기 전에 누른 방: 확인이 끝나는 즉시 처리
  const p = pendingRoom;
  pendingRoom = null;
  if (pendingTimer) window.clearTimeout(pendingTimer);
  pendingTimer = null;
  openRoomLink(p.webApp, p.isLocalBrowser, p.link);
}

/** 방으로 이동: 로그인 안 했으면 안내만 하고 false */
export function openRoomLink(webApp: typeof WebApp, isLocalBrowser: boolean, link: string): boolean {
  // 초대링크가 바뀐 방: 텔레그램으로 보내 봐야 "링크 만료"만 떠서, 안내 창을 띄운다
  const dead = deadLinkInfo(link);
  if (dead) {
    openDeadLinkPrompt(dead);
    return false;
  }
  if (roomLinkAllowed === null) {
    // 처음 열고 로그인 확인 중: 로그인 창을 잘못 띄우지 말고 확인이 끝나면 바로 연다 (최대 5초)
    pendingRoom = { webApp, isLocalBrowser, link };
    if (pendingTimer) window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(() => {
      if (pendingRoom && roomLinkAllowed === null) {
        roomLinkAllowed = false;
        setRoomLinkAllowed(false);
      }
    }, 5000);
    return true;
  }
  if (!roomLinkAllowed) {
    // 즐겨찾기와 같은 로그인 시트. 로그인하면 누른 방으로 바로 이동
    openLoginPrompt({
      reason: '로그인하면 이 방으로 바로 이동해요',
      onSuccess: () => openTelegramChannel(webApp, isLocalBrowser, link),
    });
    return false;
  }
  openTelegramChannel(webApp, isLocalBrowser, link);
  return true;
}

/**
 * 안드로이드 큰 화면(갤럭시 폴드·플립 펼침, 태블릿): 텔레그램이 2단 화면이라 방을 미니앱 "뒤"에 연다.
 * 미니앱이 화면을 덮고 있어 아무 일도 안 일어난 것처럼 보이므로, 0.8초 뒤에도 미니앱이 그대로
 * 보이면 미니앱을 닫아 열린 방이 보이게 한다. (일반 폰 화면은 방이 위로 열려서 건드리지 않음)
 */
function isAndroidLargeScreen(webApp: typeof WebApp): boolean {
  try {
    const w = window as Window & { Telegram?: { WebApp?: { platform?: string } } };
    const platform = w.Telegram?.WebApp?.platform ?? webApp.platform;
    if (platform !== 'android') return false;
    const shortSide = Math.min(window.screen?.width ?? 0, window.screen?.height ?? 0);
    return shortSide >= 600;
  } catch {
    return false;
  }
}

export const RESUME_KEY = 'nl-resume-after-room';

function closeIfHiddenBehind(webApp: typeof WebApp) {
  if (!isAndroidLargeScreen(webApp)) return;
  let left = false;
  const mark = () => {
    left = true;
  };
  const onVis = () => {
    if (document.visibilityState === 'hidden') left = true;
  };
  window.addEventListener('blur', mark);
  window.addEventListener('pagehide', mark);
  document.addEventListener('visibilitychange', onVis);
  window.setTimeout(() => {
    window.removeEventListener('blur', mark);
    window.removeEventListener('pagehide', mark);
    document.removeEventListener('visibilitychange', onVis);
    if (left || document.visibilityState === 'hidden') return;
    // 다시 열면 보던 화면·스크롤 위치로 돌아가게 저장 (30분 안에 다시 열 때)
    try {
      localStorage.setItem(
        RESUME_KEY,
        JSON.stringify({ path: location.pathname + location.search, y: window.scrollY, at: Date.now() }),
      );
    } catch {
      // 무시
    }
    try {
      const tg = (window as Window & { Telegram?: { WebApp?: { close?: () => void } } }).Telegram?.WebApp;
      if (tg && typeof tg.close === 'function') tg.close();
      else webApp.close();
    } catch {
      // 무시
    }
  }, 800);
}

export function openTelegramChannel(webApp: typeof WebApp, isLocalBrowser: boolean, link: string) {
  const raw = link.startsWith('http') ? link : `https://${link}`;
  // telegram.me → t.me (텔레그램 열기 함수는 t.me 만 받는다)
  const url = raw.replace(/^https?:\/\/(www\.)?telegram\.me\//i, 'https://t.me/');

  if (isLocalBrowser && !insideTelegramApp(webApp)) {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }

  // 텔레그램 안: 공식 스크립트의 함수 → SDK 함수 → 같은 창 이동 순서로 시도
  startTelegramOpenTimer();
  try {
    const tg = (window as Window & {
      Telegram?: { WebApp?: { openTelegramLink?: (u: string) => void } };
    }).Telegram?.WebApp;
    if (tg && typeof tg.openTelegramLink === 'function') {
      tg.openTelegramLink(url);
      closeIfHiddenBehind(webApp);
      return;
    }
  } catch {
    // 다음 방법
  }
  try {
    if (typeof webApp.openTelegramLink === 'function') {
      webApp.openTelegramLink(url);
      closeIfHiddenBehind(webApp);
      return;
    }
  } catch {
    // 다음 방법
  }
  // 텔레그램 웹뷰는 t.me 주소로 이동하면 앱이 가로채서 방을 연다
  window.location.href = url;
}

export async function openTonInvoice(invoiceLink: string): Promise<boolean> {
  if (!isRealTelegramEnv()) {
    toastMessage('Telegram 앱에서만 결제가 가능합니다.', 'error');
    return false;
  }

  return new Promise((resolve) => {
    WebApp.openInvoice(invoiceLink, (status) => {
      resolve(status === 'paid');
    });
  });
}
