import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { isNewerBuild } from '../../utils/appVersion';
import { Clock, Menu, PanelLeft } from 'lucide-react';
import '@/styles/admin.css';
import { AdminPendingAlertBanner } from './AdminPendingAlertBanner';
import { RegisterDoneWatcher } from './RegisterDoneWatcher';
import { AdminNotificationBell } from './AdminNotificationBell';
import { AdminLoginScreen } from './AdminLoginScreen';
import { SubOtpSetupScreen } from './SubOtpSetupScreen';
import { getAdminMe } from '../../api/admin';
import { AdminSidebar, adminPageTitle } from './AdminSidebar';
import { AdminThemeProvider } from './AdminThemeProvider';
import { Button } from '@/components/admin/ui/button';
import { Sheet, SheetContent } from '@/components/admin/ui/sheet';
import { TooltipProvider } from '@/components/admin/ui/tooltip';
import { Toaster } from '@/components/admin/ui/sonner';
import {
  ADMIN_AUTH_EXPIRED_EVENT,
  clearAdminSession,
  discardLegacyAdminAccess,
  getAdminLoginAt,
  getAdminTier,
  isAdminAuthenticated,
  rememberServerTier,
} from '../../utils/adminAccess';

const SIDEBAR_KEY = 'newlink-admin-sidebar-collapsed';

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

export function AdminLayout() {
  const [authed, setAuthed] = useState(isAdminAuthenticated);
  const navigate = useNavigate();
  // 하위 어드민: OTP 등록 전이면 등록 화면만 (null = 확인 중)
  const [needsOtp, setNeedsOtp] = useState<boolean | null>(null);

  useEffect(() => {
    if (!authed) {
      setNeedsOtp(null);
      return;
    }
    if (getAdminTier() !== 'sub') setNeedsOtp(false);
    // 서버에 내가 주 관리자인지 하위 어드민인지 한 번 더 묻는다 (화면 감추기용)
    getAdminMe()
      .then((me) => {
        rememberServerTier(me.tier);
        setNeedsOtp(me.tier === 'sub' && !me.otpRegistered);
      })
      .catch(() => setNeedsOtp(false));
  }, [authed]);

  const logoutAll = () => {
    clearAdminSession();
    setAuthed(false);
  };

  useEffect(() => {
    discardLegacyAdminAccess();
    const onExpired = () => setAuthed(false);
    window.addEventListener(ADMIN_AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(ADMIN_AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  return (
    <AdminThemeProvider>
      <TooltipProvider>
        {authed && needsOtp === null ? null : authed && needsOtp ? (
          <SubOtpSetupScreen onDone={() => setNeedsOtp(false)} onLogout={logoutAll} />
        ) : authed ? (
          <AdminShell onLogout={() => setAuthed(false)} />
        ) : (
          <AdminLoginScreen
            onLoggedIn={() => {
              setAuthed(true);
              // 로그인하면 항상 대시보드부터
              navigate('/admin/dashboard', { replace: true });
            }}
          />
        )}
        <Toaster />
      </TooltipProvider>
    </AdminThemeProvider>
  );
}

/** 머리글 오른쪽: 이번 관리자 로그인 시각 */
function elapsedText(ms: number): string {
  const min = Math.max(0, Math.floor(ms / 60000));
  if (min < 60) return `${min}분`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
}

function LoginTime() {
  const at = getAdminLoginAt();
  // 로그인해 있는 시간: 30초마다 다시 그린다
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);
  if (!at) return null;
  const sameDay = at.toDateString() === new Date().toDateString();
  const text = at.toLocaleString('ko-KR', {
    ...(sameDay ? {} : { month: 'numeric', day: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
  });
  return (
    <span
      className="flex h-9 items-center gap-1.5 rounded-xl bg-card px-3.5 text-[13px] text-muted-foreground shadow-[var(--hz-shadow)]"
      title={at.toLocaleString('ko-KR')}
    >
      <Clock className="h-4 w-4" />
      로그인 <b className="font-semibold text-foreground">{sameDay ? `오늘 ${text}` : text}</b>
      <span className="text-border">|</span>
      <span>
        접속 <b className="font-semibold text-foreground">{elapsedText(now - at.getTime())}</b>째
      </span>
    </span>
  );
}

function AdminShell({ onLogout }: { onLogout: () => void }) {
  const location = useLocation();

  // 메뉴를 옮길 때 새 버전이 배포돼 있으면 바로 새로고침(열어 둔 화면이 옛 버전으로 남지 않게)
  useEffect(() => {
    let stopped = false;
    void (async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data: unknown = await res.json().catch(() => null);
        if (stopped || !isNewerBuild(__APP_BUILD_ID__, data)) return;
        // 같은 버전으로 두 번 새로고침하지 않는다(무한 새로고침 방지)
        const build = String((data as { build?: unknown }).build);
        try {
          if (sessionStorage.getItem('tl-admin-reloaded-for') === build) return;
          sessionStorage.setItem('tl-admin-reloaded-for', build);
        } catch {
          return;
        }
        window.location.reload();
      } catch {
        /* 확인 실패는 조용히 넘긴다 */
      }
    })();
    return () => {
      stopped = true;
    };
  }, [location.pathname]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);

  const logout = () => {
    clearAdminSession();
    setMobileOpen(false);
    onLogout();
  };

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return (
    <div className="flex min-h-screen w-full bg-background">
      <div className="hidden lg:block">
        <AdminSidebar collapsed={collapsed} onLogout={logout} />
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-60 p-0" showCloseButton>
          <AdminSidebar onNavigate={() => setMobileOpen(false)} onLogout={logout} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden">
        <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 bg-background/80 px-4 pt-5 pb-3 backdrop-blur-xl md:px-7">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="메뉴"
          >
            <Menu />
          </Button>
          <div className="min-w-0">
            <p className="text-[12px] font-medium text-muted-foreground">
              관리자 <span className="mx-1">/</span> {adminPageTitle(location.pathname)}
            </p>
            <p className="mt-1 truncate text-[24px] leading-tight font-bold tracking-tight md:text-[28px]">
              {adminPageTitle(location.pathname)}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="hidden rounded-xl bg-card text-muted-foreground shadow-[var(--hz-shadow)] lg:inline-flex"
              onClick={toggleCollapsed}
              aria-label="사이드바 접기"
            >
              <PanelLeft />
            </Button>
            <AdminNotificationBell />
            <LoginTime />
          </div>
        </header>
        <AdminPendingAlertBanner />
        <RegisterDoneWatcher />
        <div className="min-w-0 flex-1 overflow-x-auto">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
