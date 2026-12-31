import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { isNewerBuild } from './appVersion';

/**
 * 메뉴를 옮길 때 새 버전이 올라와 있으면 조용히 새 버전으로 바꾼다 (12/31 사장님 지시).
 * 회원에게 "새 버전이 올라왔습니다" 같은 알림은 띄우지 않는다.
 * 보던 화면 한가운데서 바뀌지 않도록, 화면을 옮기는 순간에만 바꾼다.
 */
export function useVersionRefreshOnNav() {
  const location = useLocation();
  useEffect(() => {
    let stopped = false;
    void (async () => {
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data: unknown = await res.json().catch(() => null);
        if (stopped || !isNewerBuild(__APP_BUILD_ID__, data)) return;
        const build = String((data as { build?: unknown }).build);
        // 같은 버전으로 두 번 새로고침하지 않는다 (무한 새로고침 막기)
        try {
          if (sessionStorage.getItem('tl-reloaded-for') === build) return;
          sessionStorage.setItem('tl-reloaded-for', build);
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
}
