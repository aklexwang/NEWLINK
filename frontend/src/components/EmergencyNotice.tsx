import { useEffect, useState } from 'react';
import { ackEmergencyNotice, getEmergencyNotice, type EmergencyNotice as Notice } from '../api/notices';
import { openTelegramChannel, useTelegram } from '../hooks/useTelegram';

const SEEN_KEY = 'nl.emergencyAck';

function seenVersion(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

/**
 * 비상 공지 (12/17 사장님): 텔레링크를 연 사람(회원·방문자 모두) 어느 화면이든 맨 위에 뜬다.
 * [확인]을 눌러야 닫히고, 한 번 확인한 공지는 다시 안 뜬다 (서버에도 기록).
 */
export function EmergencyNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const { webApp, isLocalBrowser } = useTelegram();

  useEffect(() => {
    let alive = true;
    getEmergencyNotice()
      .then((n) => {
        if (alive && n && n.version > seenVersion()) setNotice(n);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  if (!notice) return null;

  const confirm = async () => {
    setBusy(true);
    try {
      localStorage.setItem(SEEN_KEY, String(notice.version));
    } catch {
      /* 저장 안 돼도 서버 기록으로 */
    }
    await ackEmergencyNotice(notice.version).catch(() => undefined);
    setBusy(false);
    setNotice(null);
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/75 px-6" role="dialog" aria-modal="true">
      <div className="nl-fade-in w-full max-w-sm rounded-[24px] bg-nl-card px-5 pt-6 pb-5 text-center">
        <span className="inline-flex items-center rounded-full bg-[#e02424] px-3 py-1 text-[12px] font-bold text-white">
          📢 비상 공지
        </span>
        {notice.title && <h2 className="mt-3 text-[19px] font-bold leading-snug text-nl-text">{notice.title}</h2>}
        {notice.body && (
          <p className="mt-2.5 whitespace-pre-line break-words text-[15px] leading-[1.6] text-nl-text/85">{notice.body}</p>
        )}
        {notice.link && (
          <button
            type="button"
            onClick={() => openTelegramChannel(webApp, isLocalBrowser, notice.link!)}
            className="nl-glow-btn mt-5 h-12 w-full rounded-2xl text-[15px] font-bold text-white active:scale-[0.99]"
          >
            {notice.button || '채널 들어가기'}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void confirm()}
          className={`${notice.link ? 'mt-2.5 bg-nl-elev text-nl-text' : 'nl-glow-btn mt-5 text-white'} h-12 w-full rounded-2xl text-[15px] font-bold active:scale-[0.99] disabled:opacity-60`}
        >
          확인
        </button>
      </div>
    </div>
  );
}
