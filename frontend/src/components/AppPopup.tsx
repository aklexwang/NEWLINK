import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { NewLinkLogo } from './NewLinkLogo';

/** 회원앱 팝업 (12/30). 확인을 누르면 그 기기에서는 다시 안 뜬다 */
export interface AppPopupItem {
  id: string;
  design: 'newyear2027' | 'plain';
  title: string | null;
  body: string | null;
  buttonText: string;
  linkUrl: string | null;
}

const SEEN_KEY = 'nl-popup-seen';

function seenIds(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(arr) ? arr.map(String) : [];
  } catch {
    return [];
  }
}

function markSeen(id: string) {
  try {
    const next = [...new Set([...seenIds(), id])].slice(-30);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next));
  } catch {
    /* 저장이 막혀 있으면 이번만 닫힌다 */
  }
}

/** 2027 정미년 붉은 양 */
function Sheep({ width = 78 }: { width?: number }) {
  const wool = '#fff6e8';
  const skin = '#c4472f';
  return (
    <svg viewBox="0 0 120 100" width={width} aria-hidden style={{ overflow: 'visible' }}>
      <ellipse cx="44" cy="62" rx="12" ry="9" fill={wool} />
      <ellipse cx="62" cy="55" rx="14" ry="11" fill={wool} />
      <ellipse cx="80" cy="60" rx="12" ry="10" fill={wool} />
      <ellipse cx="52" cy="48" rx="13" ry="11" fill={wool} />
      <ellipse cx="72" cy="46" rx="13" ry="11" fill={wool} />
      <ellipse cx="62" cy="60" rx="24" ry="16" fill={wool} />
      <rect x="48" y="72" width="6" height="14" rx="3" fill={skin} />
      <rect x="72" y="72" width="6" height="14" rx="3" fill={skin} />
      <path d="M96 44c8-6 14-2 12 5-2 6-9 7-13 4" fill={skin} />
      <ellipse cx="94" cy="52" rx="13" ry="12" fill={skin} />
      <ellipse cx="90" cy="46" rx="11" ry="9" fill={wool} />
      <circle cx="97" cy="52" r="2.2" fill="#2a1512" />
      <circle cx="104" cy="50" r="1.8" fill="#2a1512" />
      <path d="M86 60c4 3 9 3 13 1" stroke="#2a1512" strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/** 어드민 미리보기에서도 쓴다 (1/1) */
export function PopupBody({ item, onClose }: { item: AppPopupItem; onClose: () => void }) {
  const lines = (item.body ?? '').split('\n');
  if (item.design === 'newyear2027') {
    return (
      <div
        className="relative overflow-hidden rounded-[26px] px-6 pb-5 pt-6 text-center"
        style={{
          background:
            'linear-gradient(180deg,#16223a 0%,#2b3a56 42%,#8a6a3e 78%,#e0a85c 100%)',
          boxShadow: 'inset 0 0 0 1px rgba(255,255,255,.14)',
        }}
      >
        <div
          className="mx-auto flex items-center justify-center rounded-full"
          style={{
            width: 104,
            height: 104,
            background:
              'radial-gradient(circle at 50% 55%,#fff6dc,#ffcf7a 52%,#f0963a 100%)',
            boxShadow: '0 0 50px rgba(255,200,120,.75)',
          }}
        >
          <span className="mt-1">
            <Sheep />
          </span>
        </div>
        <p
          className="mt-3 text-[50px] font-black leading-none tracking-tight text-white"
          style={{ textShadow: '0 4px 18px rgba(0,0,0,.45)' }}
        >
          {item.title ?? '2027'}
        </p>
        <p className="mt-1 text-[13px] font-extrabold text-[#ffd7a8]">붉은 양의 해 · 정미년</p>
        <div className="mt-2 flex justify-center text-white">
          <NewLinkLogo compact />
        </div>
        <p className="mt-3 text-[14px] leading-relaxed text-[#f3e7d4]">
          {lines.map((l, i) => (
            <span key={i}>
              {l}
              {i < lines.length - 1 && <br />}
            </span>
          ))}
        </p>
        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full rounded-2xl bg-[#15233a] py-3.5 text-[15px] font-bold text-white active:scale-[0.99]"
        >
          {item.buttonText || '확인'}
        </button>
      </div>
    );
  }
  return (
    <div className="rounded-[24px] bg-nl-card px-5 pb-5 pt-6 ring-1 ring-nl-line">
      <div className="flex justify-center text-nl-text">
        <NewLinkLogo compact />
      </div>
      {item.title && (
        <p className="mt-3 text-center text-[19px] font-extrabold text-nl-text">{item.title}</p>
      )}
      <p className="mt-2 text-center text-[14px] leading-relaxed text-nl-muted">
        {lines.map((l, i) => (
          <span key={i}>
            {l}
            {i < lines.length - 1 && <br />}
          </span>
        ))}
      </p>
      <button
        type="button"
        onClick={onClose}
        className="mt-5 w-full rounded-2xl bg-[#dbe7f5] py-3.5 text-[15px] font-bold text-[#0f1d30] active:scale-[0.99]"
      >
        {item.buttonText || '확인'}
      </button>
    </div>
  );
}

export function AppPopupHost() {
  const [item, setItem] = useState<AppPopupItem | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    let alive = true;
    apiClient
      .get<{ items: AppPopupItem[] }>('/popups/active')
      .then(({ data }) => {
        if (!alive) return;
        const seen = seenIds();
        setItem(data.items.find((p) => !seen.includes(p.id)) ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!item) return null;

  const close = () => {
    // 1/2: 기기에도 적고, 로그인한 회원이면 서버에도 적는다
    // (텔레그램 미니앱이 기기 기록을 지워도 다시 뜨지 않게)
    markSeen(item.id);
    void apiClient.post(`/popups/${item.id}/seen`).catch(() => undefined);
    const link = item.linkUrl;
    setItem(null);
    if (!link) return;
    if (/^https?:\/\//i.test(link)) window.open(link, '_blank', 'noopener');
    else navigate(link);
  };

  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 px-5">
      <div className="w-full max-w-[340px]">
        <PopupBody item={item} onClose={close} />
      </div>
    </div>,
    document.body,
  );
}
