import { useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { useTelegram } from '../hooks/useTelegram';
import { useAuth } from '../providers/AuthProvider';

/**
 * 위쪽 MY 버튼: 로그인하면 내 텔레그램 프로필 사진(없으면 이름 첫 글자),
 * 로그인 전에는 회색 사람 모양. 테두리는 보라색. 누르면 MY 화면(로그인 전이면 시작 안내)
 */
/**
 * 봇이 읽어 온 내 프로필 사진.
 * 12/15: 서버가 막 다시 켜졌거나 텔레그램이 잠깐 늦으면 A 로 남던 문제 →
 *  1) 한 번 받은 사진은 이 기기에 기억해 두고 다음부터는 바로 보여 준다 (뒤에서 새 사진으로 바꿈)
 *  2) 못 받으면 20초·1분·2분·5분… 계속 다시 묻고, 앱으로 돌아올 때도 다시 묻는다
 */
let myPhotoUrl: string | null | undefined;
let myPhotoLoading: Promise<string | null> | null = null;
const PHOTO_KEY = (id: number | string) => `nl.myPhoto.${id}`;

function savedPhoto(id: number | string | undefined): string | null {
  if (id == null) return null;
  try {
    const v = localStorage.getItem(PHOTO_KEY(id));
    return v && v.startsWith('data:image/') ? v : null;
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

function loadMyPhoto(id: number | string | undefined): Promise<string | null> {
  if (myPhotoUrl) return Promise.resolve(myPhotoUrl);
  myPhotoLoading ??= apiClient
    // 앱(웹뷰)이 예전 "사진 없음" 응답을 기억해 두지 않게 매번 새 주소로 묻는다
    .get<Blob>('/users/me/photo', { responseType: 'blob', params: { t: Date.now() } })
    .then(async (r) => {
      if (r.status !== 200 || !r.data || r.data.size === 0) return null;
      const dataUrl = await blobToDataUrl(r.data);
      if (dataUrl && id != null && dataUrl.length < 400_000) {
        try {
          localStorage.setItem(PHOTO_KEY(id), dataUrl);
        } catch {
          /* 기억 못 해도 이번엔 보여 줌 */
        }
      }
      return dataUrl ?? URL.createObjectURL(r.data);
    })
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
  const [failed, setFailed] = useState(false);
  // 이 기기에 기억해 둔 사진이 있으면 서버를 기다리지 않고 바로 보여 준다
  const [botPhoto, setBotPhoto] = useState<string | null>(
    () => myPhotoUrl ?? savedPhoto(user?.telegramId),
  );
  // 텔레그램이 사진 주소를 안 주면 우리 서버(봇이 읽어 온 사진)에서 받는다
  const [tgFailed, setTgFailed] = useState(false);
  useEffect(() => {
    if (!isLoggedIn || (tgPhoto && !tgFailed)) return;
    const id = user?.telegramId;
    const saved = savedPhoto(id);
    if (saved) setBotPhoto((cur) => cur ?? saved);
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    // 못 받으면 20초·1분·2분 뒤, 그 뒤로는 5분마다 계속 (서버가 막 켜졌거나 텔레그램이 잠깐 늦을 때)
    const RETRY = [20_000, 60_000, 120_000, 300_000];
    const run = (n: number) => {
      if (timer) clearTimeout(timer);
      void loadMyPhoto(id).then((url) => {
        if (!alive) return;
        if (url) {
          done = true;
          setBotPhoto(url);
          setFailed(false);
        } else {
          timer = setTimeout(() => run(n + 1), RETRY[Math.min(n, RETRY.length - 1)]);
        }
      });
    };
    run(0);
    // 앱을 다시 볼 때 아직 못 받았으면 바로 다시
    const onVisible = () => {
      if (!done && document.visibilityState === 'visible') run(0);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isLoggedIn, tgPhoto, tgFailed, user?.telegramId]);
  const usingTg = Boolean(tgPhoto && !tgFailed);
  const photo = isLoggedIn ? (usingTg ? tgPhoto : botPhoto) : null;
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
