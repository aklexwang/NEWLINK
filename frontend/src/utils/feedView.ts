import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

/**
 * 홈 피드 보기 방식 (12/15, 텔레그램 "소식" 처럼)
 * - full: 글 전체·큰 사진 (기본)
 * - compact: 방 이름·글 3줄·오른쪽 작은 사진
 * 회원 기기에 기억 (실패해도 괜찮게)
 */
export type FeedView = 'full' | 'compact';
const KEY = 'nl.feedView';
const listeners = new Set<() => void>();

function read(): FeedView {
  try {
    return localStorage.getItem(KEY) === 'compact' ? 'compact' : 'full';
  } catch {
    return 'full';
  }
}

let current: FeedView = read();

export function setFeedView(next: FeedView) {
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* 기억 못 해도 이번엔 적용 */
  }
  listeners.forEach((fn) => fn());
}

type VTDoc = Document & {
  startViewTransition?: (cb: () => void | Promise<void>) => { finished: Promise<void> };
};

/** 화면에 보이는 글(과 그 사진)에 이름표를 달아, 바뀌는 동안 같은 글끼리 이어서 움직이게 */
function tagVisible(only?: Set<string>): Set<string> {
  const ids = new Set<string>();
  const h = window.innerHeight;
  // 위 고정 줄(로고·검색창)과 아래 메뉴는 움직이는 글보다 늘 위에 그대로
  document.querySelector<HTMLElement>('[data-feed-top]')?.style.setProperty('view-transition-name', 'nl-feed-top');
  document.querySelector<HTMLElement>('[data-bottom-nav]')?.style.setProperty('view-transition-name', 'nl-bottom-nav');
  document.querySelectorAll<HTMLElement>('[data-feed-anchor]').forEach((el) => {
    const id = el.dataset.feedAnchor;
    if (!id) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > h) return;
    if (only && !only.has(id)) return;
    const key = id.replace(/[^a-zA-Z0-9_-]/g, '');
    el.style.setProperty('view-transition-name', `nla-${key}`);
    const media = el.querySelector<HTMLElement>('[data-feed-media]');
    if (media) media.style.setProperty('view-transition-name', `nlm-${key}`);
    ids.add(id);
  });
  return ids;
}

function untagAll() {
  document
    .querySelectorAll<HTMLElement>('[data-feed-anchor], [data-feed-media], [data-feed-top], [data-bottom-nav]')
    .forEach((el) => el.style.removeProperty('view-transition-name'));
}

/**
 * 보기 방식 바꾸기 — 보고 있던 글이 그 자리에 그대로 있게 (12/15)
 * 텔레그램 "소식"처럼 글·사진이 작은 모양 ↔ 큰 모양으로 부드럽게 커지고 줄어든다 (12/15 밤).
 * 바꾸기 전 화면 위쪽에 보이던 글(data-feed-anchor)을 기억해 두고, 바뀐 뒤 같은 높이에 오게 맞춘다.
 */
export function toggleFeedView() {
  // 위에 고정된 줄(로고·배너·검색창) 바로 아래에서 처음 보이는 글을 기준으로 잡는다
  // (예전엔 120px로 고정해서, 배너가 있으면 검색창 뒤에 숨은 글을 잡아 화면이 미끄러졌음)
  const topBar = document.querySelector<HTMLElement>('[data-feed-top]');
  const barBottom = topBar ? topBar.getBoundingClientRect().bottom : 96;
  const line = barBottom + 24;
  const items = Array.from(document.querySelectorAll<HTMLElement>('[data-feed-anchor]'));
  const anchor = items.find((el) => el.getBoundingClientRect().bottom > line) ?? null;
  const id = anchor?.dataset.feedAnchor ?? null;
  // 글 윗부분이 검색창 뒤에 숨어 있었으면, 바뀐 뒤에는 그 글 첫머리(방 이름)부터 보이게
  const top = anchor ? Math.max(anchor.getBoundingClientRect().top, barBottom) : 0;
  const next: FeedView = current === 'full' ? 'compact' : 'full';

  const fix = () => {
    if (!id) return;
    const el = document.querySelector<HTMLElement>(`[data-feed-anchor="${CSS.escape(id)}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - top;
    if (Math.abs(delta) > 0.5) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  };

  // 바뀐 뒤 화면에 보이는 사진이 다 그려질 때까지 잠깐(최대 0.25초) 기다려, 빈칸에서 사진이 '툭' 튀어나오지 않게
  const waitImages = async () => {
    const h = window.innerHeight;
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('[data-feed-anchor] img')).filter((img) => {
      const r = img.getBoundingClientRect();
      return r.bottom > -h && r.top < h * 2;
    });
    imgs.forEach((img) => {
      img.loading = 'eager';
    });
    await Promise.race([
      Promise.all(imgs.map((img) => img.decode().catch(() => undefined))),
      new Promise((r) => setTimeout(r, 250)),
    ]);
  };

  const doc = document as VTDoc;
  let reduce = false;
  try {
    reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    /* 모르면 움직임 켜 둠 */
  }

  if (doc.startViewTransition && !reduce) {
    // 지원하는 기기: 바뀌기 전·후 모습을 찍어 그 사이를 부드럽게 이어 준다
    try {
      const shown = tagVisible();
      const vt = doc.startViewTransition(async () => {
        untagAll();
        flushSync(() => setFeedView(next));
        fix();
        await waitImages();
        fix();
        tagVisible(shown);
      });
      vt.finished.finally(untagAll).catch(() => undefined);
    } catch {
      untagAll();
      setFeedView(next);
    }
  } else {
    // 지원 안 하는 기기: 예전처럼 바로 바뀜
    setFeedView(next);
  }

  if (!id) return;
  // 늦게 그려진 사진 때문에 높이가 바뀌어도 1초 동안은 그 글에 붙어 있게.
  // 매 화면 그리기 직전에 맞춰서 눈에 보이는 '툭' 움직임이 없게 (예전엔 0.1초마다라 미끄러져 보였음)
  const started = Date.now();
  let stopped = false;
  const loop = () => {
    if (stopped) return;
    fix();
    if (Date.now() - started < 1000) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  const stop = () => {
    stopped = true;
  };
  window.addEventListener('touchstart', stop, { once: true, passive: true });
  window.addEventListener('wheel', stop, { once: true, passive: true });
}

export function useFeedView(): FeedView {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => current,
  );
}
