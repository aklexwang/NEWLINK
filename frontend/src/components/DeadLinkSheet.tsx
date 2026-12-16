import { useEffect, useState } from 'react';
import { CloseLabel } from './CloseLabel';
import { apiClient } from '../api/client';
import { openTelegramChannel, useTelegram } from '../hooks/useTelegram';
import { extractContacts } from '../utils/channelSummary';
import { DEAD_LINK_PROMPT_EVENT, setDeadLinks, type DeadLinkInfo } from '../utils/deadLinks';

/**
 * 초대링크가 바뀐(죽은) 방을 눌렀을 때: 들어갈 수 없다고 알리고, 소개에 있는 운영자 계정으로 안내한다.
 * 앱이 켜질 때와 10분마다 죽은 링크 목록을 받아 둔다.
 */
export function DeadLinkSheet() {
  const [info, setInfo] = useState<DeadLinkInfo | null>(null);
  const { webApp, isLocalBrowser } = useTelegram();

  useEffect(() => {
    // 어드민 화면에서는 회원용 목록을 받지 않는다 (미니앱 밖이라 막히면 "텔레그램에서 열어 주세요"가 뜬다)
    if (window.location.pathname.startsWith('/admin')) return;
    let alive = true;
    const load = () =>
      apiClient
        .get<DeadLinkInfo[]>('/channels/dead-links')
        .then(({ data }) => {
          if (alive && Array.isArray(data)) setDeadLinks(data);
        })
        .catch(() => undefined);
    void load();
    const timer = window.setInterval(load, 10 * 60_000);
    const on = (event: Event) => setInfo((event as CustomEvent<DeadLinkInfo>).detail);
    window.addEventListener(DEAD_LINK_PROMPT_EVENT, on);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener(DEAD_LINK_PROMPT_EVENT, on);
    };
  }, []);

  if (!info) return null;
  const contacts = extractContacts(info.description);
  const close = () => setInfo(null);

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/55" onClick={close}>
      <div
        className="nl-fade-in w-full max-w-lg rounded-t-[24px] bg-nl-card px-5 pt-3 pb-[calc(20px+var(--nl-sab))] ring-1 ring-nl-line"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-nl-line" />
        <div className="mt-5 flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-nl-line/60 text-nl-muted">
            <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="currentColor" aria-hidden>
              <path d="M21.9 4.3 18.7 19.4c-.2 1-.9 1.3-1.7.8l-4.8-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.5 13.2l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3c.9-.3 1.6.2 1.4 1.3Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-[17px] font-bold text-nl-text">초대링크가 바뀌었어요</p>
            <p className="mt-0.5 truncate text-[13px] text-nl-muted">{info.title}</p>
          </div>
        </div>
        <p className="mt-4 text-[13px] leading-relaxed text-nl-muted">
          운영자가 초대링크를 새로 바꿔서 지금은 이 링크로 들어갈 수 없어요. 새 링크를 받는 대로 TeleLink에 바로
          반영할게요.
          {contacts.length > 0 && ' 급하면 아래 운영자 계정에 새 링크를 물어보세요.'}
        </p>
        {contacts.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {contacts.map((c) => (
              <button
                key={c.handle}
                type="button"
                onClick={() => openTelegramChannel(webApp, isLocalBrowser, `https://t.me/${c.handle}`)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#229af0]/15 px-3 text-[14px] font-semibold text-[#2aabee]"
              >
                {c.label && <span className="text-nl-muted">{c.label}</span>}@{c.handle}
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          onClick={close}
          className="mt-5 h-12 w-full rounded-xl bg-nl-line/60 text-[15px] font-bold text-nl-text"
        >
          <CloseLabel />
        </button>
      </div>
    </div>
  );
}
