import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AD_INQUIRY_PRODUCTS, submitAdInquiry } from '../api/ads';
import { openRoomLink, useTelegram } from '../hooks/useTelegram';
import { useAuth } from '../providers/AuthProvider';
import { getApiErrorMessage } from '../utils/apiError';
import { openLoginPrompt } from '../utils/loginPrompt';

const BLUE = '#229af0';
const DIRECT_LINK = 'https://t.me/Kplay33';

const PRODUCT_DESC: Record<string, string> = {
  '홈 배너 광고': '홈 화면 맨 위 큰 배너',
  '카테고리 배너 광고': '카테고리 화면 맨 위 큰 배너',
  '카테고리 순위 광고': '카테고리 목록 1~5위 자리에 내 방 노출',
  '한 줄 광고': '홈 검색창 아래 흐르는 한 줄 글',
  기타: '그 밖의 제휴·광고',
};

/** 앱 안 광고문의 (로그인 회원만) */
export function AdInquiryPage() {
  const { status, user } = useAuth();
  const { webApp, isLocalBrowser } = useTelegram();
  const isLoggedIn = status === 'authenticated';
  const [products, setProducts] = useState<string[]>([]);
  const [channelLink, setChannelLink] = useState('');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (user?.username && !contact) setContact(`@${user.username}`);
  }, [user?.username]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (p: string) =>
    setProducts((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const canSend = products.length > 0 && contact.trim() !== '' && message.trim().length >= 2;

  const send = async () => {
    if (!canSend) {
      setError(
        products.length === 0
          ? '광고 종류를 하나 이상 골라 주세요.'
          : !contact.trim()
            ? '연락받을 텔레그램 아이디를 적어 주세요.'
            : '문의 내용을 적어 주세요.',
      );
      return;
    }
    setSending(true);
    setError('');
    try {
      await submitAdInquiry({ products, channelLink: channelLink.trim(), contact: contact.trim(), message: message.trim() });
      setDone(true);
    } catch (e) {
      setError(getApiErrorMessage(e, '문의를 보내지 못했어요. 잠시 뒤 다시 해 주세요.'));
    } finally {
      setSending(false);
    }
  };

  const fieldClass =
    'nl-glow w-full rounded-2xl px-4 py-3.5 text-[15px] text-nl-text outline-none placeholder:text-nl-muted';

  return (
    <div className="flex min-h-[calc(100dvh-68px)] flex-col bg-nl-bg px-4 pb-8">
      <header className="pt-4 pb-1">
        <h1 className="text-[22px] font-black text-nl-text">광고문의</h1>
        <p className="mt-1 text-[13px] text-nl-muted">원하는 광고를 고르고 남겨 주세요. 확인 후 텔레그램으로 연락드려요.</p>
      </header>

      {!isLoggedIn ? (
        status === 'loading' ? null : (
          <div className="mt-4 rounded-2xl bg-nl-card p-4 ring-1 ring-nl-line">
            <p className="text-[15px] font-bold text-nl-text">로그인이 필요해요</p>
            <p className="mt-1 text-[13px] text-nl-muted">광고문의는 텔레그램 로그인 후 할 수 있어요.</p>
            <button
              type="button"
              onClick={() => openLoginPrompt({ reason: '광고문의는 로그인 후 할 수 있어요. 로그인해 주세요.' })}
              className="mt-3 inline-flex rounded-xl px-4 py-2.5 text-[14px] font-bold text-white"
              style={{ background: BLUE }}
            >
              로그인하기
            </button>
          </div>
        )
      ) : done ? (
        <div className="mt-6 rounded-2xl bg-nl-card p-5 text-center ring-1 ring-nl-line">
          <p className="text-[17px] font-bold text-nl-text">문의를 받았어요</p>
          <p className="mt-2 text-[13px] text-nl-muted">
            적어 주신 텔레그램 아이디({contact})로 연락드릴게요.
          </p>
          <Link to="/" className="mt-4 inline-flex rounded-xl px-5 py-2.5 text-[14px] font-bold text-white" style={{ background: BLUE }}>
            홈으로
          </Link>
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[15px] font-bold text-nl-text">광고 종류</p>
            <div className="flex flex-col gap-2">
              {AD_INQUIRY_PRODUCTS.map((p) => {
                const on = products.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => toggle(p)}
                    aria-pressed={on}
                    className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left ${on ? 'nl-glow' : 'bg-nl-card ring-1 ring-nl-line'}`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[13px] font-black ${on ? 'text-white' : 'ring-1 ring-nl-line'}`}
                      style={on ? { background: BLUE } : undefined}
                    >
                      {on ? '✓' : ''}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14.5px] font-semibold text-nl-text">{p}</span>
                      <span className="block text-[12px] text-nl-muted">{PRODUCT_DESC[p]}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="mb-2 block text-[15px] font-bold text-nl-text">광고할 채널·그룹 (선택)</span>
            <input value={channelLink} onChange={(e) => setChannelLink(e.target.value)} placeholder="https://t.me/채널아이디" className={fieldClass} />
          </label>

          <label className="block">
            <span className="mb-2 block text-[15px] font-bold text-nl-text">연락받을 텔레그램 아이디</span>
            <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="@아이디" className={fieldClass} />
          </label>

          <label className="block">
            <span className="mb-2 flex items-baseline justify-between">
              <span className="text-[15px] font-bold text-nl-text">문의 내용</span>
              <span className="text-[12px] text-nl-muted">{message.length}/1000</span>
            </span>
            <textarea
              value={message}
              maxLength={1000}
              onChange={(e) => setMessage(e.target.value)}
              rows={5}
              placeholder="원하는 기간, 예산, 궁금한 점을 적어 주세요"
              className={`${fieldClass} resize-none`}
            />
          </label>

          {error && <p className="text-[13px] font-semibold text-red-400">{error}</p>}

          <button
            type="button"
            disabled={sending}
            onClick={() => void send()}
            className="nl-glow-btn h-14 rounded-2xl text-[16px] font-bold text-white disabled:opacity-60"
          >
            {sending ? '보내는 중…' : '광고문의 보내기'}
          </button>
          <button
            type="button"
            onClick={() => openRoomLink(webApp, isLocalBrowser, DIRECT_LINK)}
            className="-mt-2 text-center text-[13px] text-nl-muted underline underline-offset-2"
          >
            텔레그램으로 바로 문의하기
          </button>
        </div>
      )}
    </div>
  );
}
