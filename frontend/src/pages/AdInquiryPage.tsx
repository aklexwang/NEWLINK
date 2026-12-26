import { useEffect, useState } from 'react';
import { CloseLabel } from '../components/CloseLabel';
import { Link } from 'react-router-dom';
import { AD_INQUIRY_PRODUCTS, submitAdInquiry } from '../api/ads';
import { useAuth } from '../providers/AuthProvider';
import { closeSideDrawer, useInSideDrawer } from '../utils/sideDrawer';
import { getApiErrorMessage } from '../utils/apiError';
import { openLoginPrompt } from '../utils/loginPrompt';

const BLUE = '#9cc4ee';

const PRODUCT_DESC: Record<string, string> = {
  '홈 배너': '홈 맨 위 큰 배너',
  '카테고리 배너': '카테고리 맨 위 배너',
  '카테고리 상위 노출': '목록 1~5위에 내 방',
  '한 줄 문구': '검색창 아래 흐르는 글',
  '기타 제휴': '그 밖의 제휴 제안',
};

/** 앱 안 제휴문의 (로그인 회원만) */
export function AdInquiryPage() {
  const { status, user } = useAuth();
  const inDrawer = useInSideDrawer();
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
          ? '제휴 종류를 하나 이상 골라 주세요.'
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
    <div className={`flex flex-col bg-nl-bg px-4 pb-8 ${inDrawer ? "" : "min-h-[calc(100dvh-68px)]"}`}>
      <header className="pt-4 pb-1 text-center">
        <h1 className="text-[22px] font-black text-nl-text">제휴 문의</h1>
      </header>

      {!isLoggedIn ? (
        status === 'loading' ? null : (
          <div className="mt-4 rounded-2xl bg-nl-card p-4 ring-1 ring-nl-line">
            <p className="text-[15px] font-bold text-nl-text">로그인이 필요해요</p>
            <p className="mt-1 text-[13px] text-nl-muted">제휴문의는 텔레그램 로그인 후 할 수 있어요.</p>
            <button
              type="button"
              onClick={() => openLoginPrompt({ reason: '제휴문의는 로그인 후 할 수 있어요. 로그인해 주세요.' })}
              className="mt-3 inline-flex rounded-xl px-4 py-2.5 text-[14px] font-bold text-[#0f1d30]"
              style={{ background: BLUE }}
            >
              로그인하기
            </button>
          </div>
        )
      ) : done ? (
        <div className="mt-6 rounded-2xl bg-nl-card p-5 text-center ring-1 ring-nl-line">
          <p className="text-[17px] font-bold text-nl-text">제휴 문의를 보냈어요</p>
          <p className="mt-2 text-[14px] text-nl-text">관리자 확인 후 해당 아이디로 연락드립니다</p>
          <p className="mt-1 text-[13px] text-nl-muted">{contact}</p>
          {inDrawer ? (
            <button type="button" onClick={closeSideDrawer} className="mt-4 inline-flex rounded-xl px-5 py-2.5 text-[14px] font-bold text-[#0f1d30]" style={{ background: BLUE }}>
              <CloseLabel />
            </button>
          ) : (
            <Link to="/" className="mt-4 inline-flex rounded-xl px-5 py-2.5 text-[14px] font-bold text-[#0f1d30]" style={{ background: BLUE }}>
              홈으로
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-4 flex flex-col gap-5">
          <div>
            <p className="mb-2 text-[15px] font-bold text-nl-text">제휴 종류</p>
            {/* 5개를 두 줄(2칸씩)로 */}
            <div className="grid grid-cols-2 gap-2">
              {AD_INQUIRY_PRODUCTS.map((p) => {
                const on = products.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => toggle(p)}
                    aria-pressed={on}
                    className={`flex items-center gap-2 rounded-2xl px-3 py-2.5 text-left ${on ? 'nl-glow' : 'bg-nl-card ring-1 ring-nl-line'}`}
                  >
                    <span
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[13px] font-black ${on ? 'text-[#0f1d30]' : 'ring-[1.5px] ring-[#9cc4ee]'}`}
                      style={on ? { background: BLUE } : undefined}
                    >
                      {on ? '✓' : ''}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold leading-tight text-nl-text">{p}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-nl-muted">{PRODUCT_DESC[p]}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block">
            <span className="mb-2 block text-[15px] font-bold text-nl-text">제휴할 곳 링크 (선택)</span>
            <input value={channelLink} onChange={(e) => setChannelLink(e.target.value)} placeholder="텔레그램 링크 또는 웹사이트 주소" className={fieldClass} />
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

          {/* [제휴문의 보내기] 왼쪽 · [닫기] 오른쪽 */}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={sending}
              onClick={() => void send()}
              className="nl-glow-btn h-14 flex-[2] rounded-2xl text-[16px] font-bold text-[#0f1d30] disabled:opacity-60"
            >
              {sending ? '보내는 중…' : '제휴문의 보내기'}
            </button>
            {inDrawer && (
              <button
                type="button"
                onClick={closeSideDrawer}
                className="h-14 flex-1 rounded-2xl bg-nl-card text-[16px] font-bold text-nl-text ring-1 ring-nl-line active:scale-[0.99]"
              >
                <CloseLabel />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
