import { useEffect, useState } from 'react';
import { isHouseAdBanner, trackAdImpressions, trackBannerClick, type PublicBanner } from '../api/ads';
import { useAuth } from '../providers/AuthProvider';
import { openLoginPrompt } from '../utils/loginPrompt';
import { openSideDrawer } from '../utils/sideDrawer';
import { openTelegramChannel, useTelegram } from '../hooks/useTelegram';
import { resolveMediaUrl } from '../utils/mediaUrl';

/** 넘어갈 때 움직임: 부드럽게 출발해 천천히 멈춤 */
const SLIDE_MS = 750;
const EASE = 'cubic-bezier(0.25, 0.8, 0.25, 1)';

/**
 * 배너 광고 (초 단위 판매). 광고마다 산 초(seconds)만큼 보여 주고 다음으로 넘어간다.
 * 한 바퀴 = 팔린 초의 합. 손으로 넘기기·점 표시는 없다(산 시간이 그대로 지켜지게).
 * - 끝에서 처음으로 갈 때도 되감기 없이 같은 방향으로 흐른다(앞뒤 복제 슬라이드).
 * - 화면이 안 보일 때는 멈춘다.
 * 누르면 그 텔레그램 방으로 이동. 배너 비율 3:1 (1200×400).
 */
/**
 * 12/31: 텔레그램 PC 앱은 소리 없는 영상도 자동재생을 막는다.
 * 회원이 화면을 한 번 건드리는 순간, 멈춰 있는 광고 영상을 모두 틀어 준다.
 * (브라우저가 "사용자가 건드린 뒤"에는 재생을 허용한다)
 */
function usePlayVideosOnFirstTouch() {
  useEffect(() => {
    let done = false;
    const start = () => {
      if (done) return;
      done = true;
      document
        .querySelectorAll<HTMLVideoElement>('video[data-nl-ad="1"]')
        .forEach((el) => {
          if (el.paused) void el.play().catch(() => undefined);
        });
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('touchstart', start);
      window.removeEventListener('keydown', start);
    };
    window.addEventListener('pointerdown', start, { passive: true });
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('keydown', start);
    return () => {
      window.removeEventListener('pointerdown', start);
      window.removeEventListener('touchstart', start);
      window.removeEventListener('keydown', start);
    };
  }, []);
}

export function BannerCarousel({
  banners,
  rotateSeconds,
  slim = false,
}: {
  banners: PublicBanner[];
  /** 예전 방식(공통 넘김 간격): 광고에 초가 없을 때만 쓴다 */
  rotateSeconds: number;
  /** 카테고리 화면용 얇은 배너: 카테고리 선택 상자와 같은 높이(68px). 권장 이미지 1200×228 */
  slim?: boolean;
}) {
  const { webApp, isLocalBrowser } = useTelegram();
  const { status: authStatus } = useAuth();
  usePlayVideosOnFirstTouch();
  const count = banners.length;
  const loop = count > 1;
  // 화면 순서: [마지막 복제, 1, 2, …, n, 첫번째 복제] → 진짜 첫 배너는 pos 1
  const slides = loop ? [banners[count - 1], ...banners, banners[0]] : banners;

  const [pos, setPos] = useState(loop ? 1 : 0);
  const [animate, setAnimate] = useState(true);
  const [hidden, setHidden] = useState(
    typeof document !== 'undefined' && document.visibilityState === 'hidden',
  );
  // 한 장이 자리 잡을 때마다 +1 → 넘김 타이머가 여기서부터 다시 센다
  const [tick, setTick] = useState(0);

  // 배너 개수가 바뀌면 처음으로 (렌더 중 상태 맞추기)
  const [prevCount, setPrevCount] = useState(count);
  if (prevCount !== count) {
    setPrevCount(count);
    setAnimate(false);
    setPos(count > 1 ? 1 : 0);
  }

  // 복제 슬라이드 위에 멈추면 소리 없이 진짜 위치로 순간 이동
  const settle = () => {
    setTick((value) => value + 1);
    if (!loop) return;
    if (pos >= count + 1) {
      setAnimate(false);
      setPos(1);
    } else if (pos <= 0) {
      setAnimate(false);
      setPos(count);
    }
  };

  // 순간 이동 후 다음 프레임에 다시 애니메이션 켜기
  useEffect(() => {
    if (animate) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
    return () => cancelAnimationFrame(id);
  }, [animate]);

  useEffect(() => {
    const onVis = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const active = loop ? (((pos - 1) % count) + count) % count : 0;
  const current = count === 0 ? null : banners[active];
  // 지금 광고가 산 초만큼 보여 준 뒤 다음으로 (한 장이 완전히 멈춘 뒤부터 센다)
  const holdSeconds = Math.max(1, current?.seconds ?? rotateSeconds);
  useEffect(() => {
    if (!loop || hidden) return;
    const timer = window.setTimeout(() => {
      setAnimate(true);
      setPos((value) => (value >= count + 1 ? 1 : value) + 1);
    }, holdSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [loop, hidden, holdSeconds, tick, count]);

  // 지금 보이는 배너 노출 기록 (같은 배너는 하루 한 번만)
  const visibleId = current?.id ?? null;
  useEffect(() => {
    if (visibleId && !hidden) trackAdImpressions('banner', [visibleId]);
  }, [visibleId, hidden]);

  if (count === 0) return null;

  const open = (banner: PublicBanner) => {
    trackBannerClick(banner.id);
    // 우리 제휴문의 배너: 로그인 회원은 앱 안 제휴문의 화면, 아니면 로그인 안내
    if (isHouseAdBanner(banner.link)) {
      if (authStatus === 'loading') return;
      if (authStatus !== 'authenticated') {
        openLoginPrompt({
          reason: '제휴문의는 로그인 후 할 수 있어요. 로그인해 주세요.',
          onSuccess: () => openSideDrawer('ad-inquiry'),
        });
        return;
      }
      openSideDrawer('ad-inquiry');
      return;
    }
    // 링크 없는 광고(12/17): 보여 주기만 하고 눌러도 이동 안 함
    if (banner.link) openTelegramChannel(webApp, isLocalBrowser, banner.link);
  };

  return (
    <div className="relative select-none overflow-hidden rounded-2xl ring-1 ring-nl-line">
      <div
        className="flex"
        onTransitionEnd={(event) => {
          if (event.target === event.currentTarget) settle();
        }}
        style={{
          transform: `translate3d(${-pos * 100}%, 0, 0)`,
          transition: animate ? `transform ${SLIDE_MS}ms ${EASE}` : 'none',
          willChange: 'transform',
        }}
      >
        {slides.map((banner, i) => (
          <button
            key={`${banner.id}-${i}`}
            type="button"
            onClick={() => open(banner)}
            tabIndex={loop && (i === 0 || i === slides.length - 1) ? -1 : 0}
            aria-hidden={loop && (i === 0 || i === slides.length - 1) ? true : undefined}
            className="block w-full shrink-0"
            aria-label={`${banner.title} 텔레그램으로 이동`}
          >
            {banner.isVideo ? (
              /* 12/30: 텔레그램 PC 앱처럼 영상이 안 도는 곳에서는 첫 장면 사진이 대신 보인다 */
              <video
                src={`${resolveMediaUrl(banner.imageUrl)}#t=0.1`}
                poster={banner.posterUrl ? resolveMediaUrl(banner.posterUrl) : undefined}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                disablePictureInPicture
                controls={false}
                data-nl-ad="1"
                onLoadedData={(event) => {
                  const el = event.currentTarget;
                  // 자동재생이 막히면 첫 장면이라도 그려 둔다
                  void el.play().catch(() => {
                    try {
                      el.currentTime = 0.1;
                    } catch {
                      /* 그냥 둔다 — poster 가 보인다 */
                    }
                  });
                }}
                className={`block w-full bg-nl-elev object-cover ${slim ? 'h-[68px]' : 'aspect-[3/1]'}`}
              />
            ) : (
              <img
                src={resolveMediaUrl(banner.imageUrl)}
                alt={banner.title}
                draggable={false}
                loading="eager"
                decoding="async"
                className={`block w-full bg-nl-elev object-cover ${slim ? 'h-[68px]' : 'aspect-[3/1]'}`}
              />
            )}
          </button>
        ))}
      </div>
    </div>
  );
}
