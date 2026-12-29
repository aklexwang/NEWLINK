import { lazy, Suspense, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { importWithReload } from '../utils/chunkReload';
import {
  closeSideDrawer,
  openSideDrawer,
  InSideDrawerContext,
  SideDrawerStateContext,
  useSideDrawer,
} from '../utils/sideDrawer';

const SubmitRoute = lazy(importWithReload(() => import('../pages/SubmitRoute')));
const AdInquiryPage = lazy(
  importWithReload(() => import('../pages/AdInquiryPage').then((m) => ({ default: m.AdInquiryPage }))),
);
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

  // 판이 이미 열린 채로 다른 장(내정보 → 제휴 문의)으로 바뀌면 판 안에서만 밀려 들어온다
  const opened = useRef(false);
  useEffect(() => {
    opened.current = Boolean(drawer);
  });

  if (!drawer) return null;

  return (
    <div className="nl-drawer-fade fixed inset-0 z-[80] bg-black/60" onClick={closeSideDrawer}>
      <div className="mx-auto flex h-full max-w-lg justify-end">
      <div
        className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[440px] flex-col overflow-hidden rounded-l-[24px] bg-nl-bg"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 텔레그램 위쪽 줄(닫기·⌄·⋮) 자리는 비워 둔다 — 내용이 스크롤돼도 겹치지 않게 */}
        <div className="h-[var(--nl-safe-top,0px)] shrink-0" />
        <div key={drawer.kind} className={`min-h-0 flex-1 overflow-y-auto pb-[var(--nl-sab,0px)] ${opened.current ? 'nl-page-in' : ''}`}>
          {/* 내정보에서 넘어온 다음 장이면 ‹ 내정보 */}
          {drawer.state?.from === 'my' && (
            <button
              type="button"
              onClick={() => openSideDrawer('my')}
              className="flex items-center gap-1 px-3 pt-2 text-[15px] font-bold text-nl-muted active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <path d="m15 6-6 6 6 6" />
              </svg>
              내정보
            </button>
          )}
        <InSideDrawerContext.Provider value>
          <SideDrawerStateContext.Provider value={drawer.state ?? null}>
            <Suspense fallback={<div className="p-6 text-center text-sm text-nl-muted">불러오는 중…</div>}>
              {drawer.kind === 'submit' ? (
                <SubmitRoute />
              ) : drawer.kind === 'ad-inquiry' ? (
                <AdInquiryPage />
              ) : (
                <MyPage />
              )}
            </Suspense>
          </SideDrawerStateContext.Provider>
        </InSideDrawerContext.Provider>
        </div>
      </div>
      </div>
    </div>
  );
}
