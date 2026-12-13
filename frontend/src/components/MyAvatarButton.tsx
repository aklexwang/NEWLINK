import { useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { useTelegram } from '../hooks/useTelegram';
import { useAuth } from '../providers/AuthProvider';

/**
 * 위쪽 MY 버튼: 로그인하면 내 텔레그램 프로필 사진(없으면 이름 첫 글자),
 * 로그인 전에는 회색 사람 모양. 테두리는 보라색. 누르면 MY 화면(로그인 전이면 시작 안내)
 */
/** 봇이 읽어 온 내 프로필 사진 (한 번 받으면 앱을 닫을 때까지 재사용) */
let myPhotoUrl: string | null | undefined;
let myPhotoLoading: Promise<string | null> | null = null;
function loadMyPhoto(): Promise<string | null> {
  if (myPhotoUrl !== undefined) return Promise.resolve(myPhotoUrl);
  myPhotoLoading ??= apiClient
    // 앱(웹뷰)이 예전 "사진 없음" 응답을 기억해 두지 않게 매번 새 주소로 묻는다
    .get<Blob>('/users/me/photo', { responseType: 'blob', params: { t: Date.now() } })
    .then((r) => (r.status === 200 && r.data.size > 0 ? URL.createObjectURL(r.data) : null))
    .catch(() => null)
    .then((url) => {
      // 못 받았으면(일시 오류·사진 비공개) 기억하지 않고 다음에 다시 물어본다
      myPhotoUrl = url ?? undefined;
      myPhotoLoading = null;
      return url;
    });
  return myPhotoLoading;
}

/** 내 프로필 동그라미 (사진 → 이름 첫 글자 → 회색 사람). px 은 지름 */
export function MyAvatar({ px = 32, active = true }: { px?: number; active?: boolean }) {
  const { status, user } = useAuth();
  const { user: tgUser } = useTelegram();
  const isLoggedIn = status === 'authenticated' && Boolean(user);
  const tgPhoto = tgUser?.photo_url ?? null;
  const [botPhoto, setBotPhoto] = useState<string | null>(myPhotoUrl ?? null);
  // 텔레그램이 사진 주소를 안 주면 우리 서버(봇이 읽어 온 사진)에서 받는다
  const [tgFailed, setTgFailed] = useState(false);
  useEffect(() => {
    if (!isLoggedIn || (tgPhoto && !tgFailed)) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // 없으면 20초·1분 뒤 다시 (서버가 막 켜졌거나 텔레그램이 잠깐 늦을 때)
    const RETRY = [20_000, 60_000];
    const run = (n: number) => {
      void loadMyPhoto().then((url) => {
        if (!alive) return;
        if (url) setBotPhoto(url);
        else if (n < RETRY.length) timer = setTimeout(() => run(n + 1), RETRY[n]);
      });
    };
    run(0);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [isLoggedIn, tgPhoto, tgFailed]);
  const usingTg = Boolean(tgPhoto && !tgFailed);
  const photo = isLoggedIn ? (usingTg ? tgPhoto : botPhoto) : null;
  const [failed, setFailed] = useState(false);
  const initial = (user?.firstName || user?.username || '').trim().slice(0, 1);

  return (
    <span
      style={{ width: px, height: px }}
      className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full ${
        active ? 'ring-2 ring-[var(--nl-day)]' : 'ring-1 ring-nl-line'
      } ${isLoggedIn ? 'bg-[var(--nl-day)]' : 'bg-[#2a2a33]'}`}
    >
      {photo && !failed ? (
        <img
          src={photo}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => (usingTg ? setTgFailed(true) : setFailed(true))}
          className="h-full w-full object-cover"
        />
      ) : isLoggedIn && initial ? (
        <span className="font-bold text-white" style={{ fontSize: Math.round(px * 0.42) }}>
          {initial}
        </span>
      ) : (
        <svg
          viewBox="0 0 24 24"
          style={{ width: Math.round(px * 0.6), height: Math.round(px * 0.6) }}
          className="text-[#9a9aa8]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M5 20c1.2-3.5 4-5 7-5s5.8 1.5 7 5" />
        </svg>
      )}
    </span>
  );
}
