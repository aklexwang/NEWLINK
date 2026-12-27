import { useEffect, useState } from 'react';
import { useAuth } from '../providers/AuthProvider';
import { openTelegramChannel, useTelegram } from '../hooks/useTelegram';
import { toastMessage } from '../providers/ToastProvider';
import { CHANNEL_JOIN_EVENT, isChannelJoinRequired, NOTICE_CHANNEL_LINK } from '../utils/channelJoin';
import { CloseLabel } from './CloseLabel';

/**
 * 가입 전 공지 채널 입장 안내 (12/17 사장님): 새로 가입하는 사람은 @telelink119 에 들어와야 가입된다.
 * [채널 들어가기] → 텔레그램에서 입장 → 돌아와서 [입장 확인] 을 누르면 다시 가입을 시도한다.
 */
export function ChannelJoinSheet() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const { loginWithInitData } = useAuth();
  const { webApp, isLocalBrowser } = useTelegram();

  useEffect(() => {
    const on = () => {
      setNote('');
      setOpen(true);
    };
    window.addEventListener(CHANNEL_JOIN_EVENT, on);
    return () => window.removeEventListener(CHANNEL_JOIN_EVENT, on);
  }, []);

  if (!open) return null;

  const check = async () => {
    setBusy(true);
    setNote('');
    try {
      await loginWithInitData();
      setOpen(false);
      toastMessage('가입됐어요. 반가워요!', 'success');
    } catch (error) {
      setNote(
        isChannelJoinRequired(error)
          ? '아직 채널 입장이 확인되지 않았어요. 채널에 들어간 뒤 다시 눌러 주세요.'
          : '확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
      );
      setOpen(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/60" onClick={() => !busy && setOpen(false)}>
      <div
        className="nl-fade-in w-full max-w-lg rounded-t-[24px] bg-nl-card px-5 pt-3 pb-[calc(20px+var(--nl-sab))]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="mx-auto h-1 w-10 rounded-full bg-nl-line" />
        <p className="mt-5 text-[19px] font-bold text-nl-text">공지 채널에 먼저 들어와 주세요</p>
        <p className="mt-2 text-[14px] leading-[1.6] text-nl-muted">
          텔레링크 회원이 되려면 공지 채널 <b className="text-nl-text">@telelink119</b> 에 들어와 있어야 해요. 봇 주소가
          바뀌거나 중요한 소식이 있으면 이 채널에서 알려 드려요.
        </p>
        <ol className="mt-4 space-y-1.5 text-[14px] text-nl-text">
          <li>1. 아래 [채널 들어가기]를 눌러 채널에 들어가기</li>
          <li>2. 다시 텔레링크로 돌아와 [입장 확인] 누르기</li>
        </ol>
        {note && <p className="mt-3 text-[13px] font-semibold text-[#ff6b6b]">{note}</p>}
        <button
          type="button"
          onClick={() => openTelegramChannel(webApp, isLocalBrowser, NOTICE_CHANNEL_LINK)}
          className="nl-glow-btn mt-5 h-12 w-full rounded-2xl text-[15px] font-bold text-[#0f1d30] active:scale-[0.99]"
        >
          채널 들어가기
        </button>
        <div className="mt-2.5 flex gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => void check()}
            className="h-12 flex-1 rounded-2xl bg-nl-elev text-[15px] font-bold text-nl-text active:scale-[0.99] disabled:opacity-60"
          >
            {busy ? '확인 중...' : '입장 확인'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setOpen(false)}
            className="h-12 w-[100px] rounded-2xl bg-nl-elev text-[15px] font-bold text-nl-text active:scale-[0.99]"
          >
            <CloseLabel />
          </button>
        </div>
      </div>
    </div>
  );
}
