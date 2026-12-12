import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTelegram } from '../hooks/useTelegram';
import { useAuth } from '../providers/AuthProvider';

/**
 * 위쪽 MY 버튼: 로그인하면 내 텔레그램 프로필 사진(없으면 이름 첫 글자),
 * 로그인 전에는 회색 사람 모양. 테두리는 보라색. 누르면 MY 화면(로그인 전이면 시작 안내)
 */
export function MyAvatarButton({ className = '' }: { className?: string }) {
  const navigate = useNavigate();
  const { status, user } = useAuth();
  const { user: tgUser } = useTelegram();
  const isLoggedIn = status === 'authenticated' && Boolean(user);
  const photo = isLoggedIn ? (tgUser?.photo_url ?? null) : null;
  const [failed, setFailed] = useState(false);
  const initial = (user?.firstName || user?.username || '').trim().slice(0, 1);

  return (
    <button
      type="button"
      onClick={() => navigate('/my')}
      aria-label={isLoggedIn ? 'MY' : '시작'}
      className={`flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-[var(--nl-day)] ${
        isLoggedIn ? 'bg-[var(--nl-day)]' : 'bg-[#2a2a33]'
      } ${className}`}
    >
      {photo && !failed ? (
        <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="h-full w-full object-cover" />
      ) : isLoggedIn && initial ? (
        <span className="text-[13px] font-bold text-white">{initial}</span>
      ) : (
        <svg viewBox="0 0 24 24" className="h-[19px] w-[19px] text-[#9a9aa8]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20c1.2-3.5 4-5 7-5s5.8 1.5 7 5" />
        </svg>
      )}
    </button>
  );
}
