import { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { importWithReload } from '../utils/chunkReload';
import {
  closeSideDrawer,
  InSideDrawerContext,
  SideDrawerStateContext,
  useSideDrawer,
} from '../utils/sideDrawer';

const SubmitRoute = lazy(importWithReload(() => import('../pages/SubmitRoute')));
const MyPage = lazy(importWithReload(() => import('../pages/MyPage').then((m) => ({ default: m.MyPage }))));

/** 제보하기·내정보 판: 오른쪽에서 펼쳐지고, 닫으면 보던 화면 그대로 */
export function SideDrawerHost() {
  const drawer = useSideDrawer();
  const location = useLocation();
  const path = useRef(location.pathname);

  // 다른 화면으로 넘어가면 판은 닫는다
  useEffect(() => {
    if (path.current !== location.pathname) closeSideDrawer();
    path.current = location.pathname;
  }, [location.pathname]);

  // 뒤로가기(안드로이드)·Esc 로도 닫히게
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSideDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  if (!drawer) return null;

  return (
    <div className="nl-drawer-fade fixed inset-0 z-[80] flex justify-end bg-black/60" onClick={closeSideDrawer}>
      <div
        key={drawer.kind}
        className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[440px] flex-col overflow-hidden rounded-l-[24px] bg-nl-bg ring-1 ring-nl-line"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 텔레그램 위쪽 줄(닫기·⌄·⋮) 자리는 비워 둔다 — 내용이 스크롤돼도 겹치지 않게 */}
        <div className="h-[var(--nl-safe-top,0px)] shrink-0" />
        <div className="min-h-0 flex-1 overflow-y-auto pb-[var(--nl-sab,0px)]">
        <InSideDrawerContext.Provider value>
          <SideDrawerStateContext.Provider value={drawer.state ?? null}>
            <Suspense fallback={<div className="p-6 text-center text-sm text-nl-muted">불러오는 중…</div>}>
              {drawer.kind === 'submit' ? <SubmitRoute /> : <MyPage />}
            </Suspense>
          </SideDrawerStateContext.Provider>
        </InSideDrawerContext.Provider>
        </div>
      </div>
    </div>
  );
}
