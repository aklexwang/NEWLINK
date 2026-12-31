/**
 * 일식비행 배경 (2026-12-27).
 * 시안 원본 사진 한 장을 머리 전체에 깐다. 사진 속 검은 알약(가로 7.12%~92.88%, 세로 44.87%~52.23%)이
 * 검색창과 정확히 겹치게 맞춘다.
 *
 * 크기·위치는 모두 "담는 칸 너비"(=앱 칸 너비) 기준이다. 100vw 로 재면 기기·브라우저마다
 * 스크롤바·안전영역 때문에 값이 달라져서 PC와 폰이 다르게 보였다. (12/27)
 *   - 검색창 너비 = 칸 너비 - 32px(좌우 여백)
 *   - 사진 너비   = 검색창 너비 x 1.1661  ->  calc(116.61% - 37.31px)
 *   - 세로는 사진 자체 높이 기준(%)으로 옮긴다: 알약 아래쪽 47.77%, 위쪽 52.23%
 *   - 검색창 아래 여백 12px(pb-3)만 픽셀로 더한다
 */
import { useEffect, type RefObject } from 'react';

const IMG_WIDTH = 'calc(116.61% - 37.31px)';
// 사진 속 알약은 본래 가로:세로 = 6.75:1 (358x53). 줄 높이를 46px 로 줄이려고
// 세로만 46/53 만큼 눌러서 쓴다. 구름은 눌러도 티가 나지 않는다. (12/27)
const SQUASH = 42 / 53;
const IMG_RATIO = `1180 / ${2037 * SQUASH}`;

export function UmbraSky({
  src = '/umbra/sun.webp',
  gap = 12,
  fade = 0,
  width = IMG_WIDTH,
  shift = 0,
}: {
  src?: string;
  /** 사진을 세로로 더 미는 값(px). 알약을 줄 밖으로 보내고 구름만 보이게 할 때 쓴다 (12/29) */
  shift?: number;
  /** 사진 가로폭. 기본값은 검색창(알약)에 맞춘 크기. 검색창이 없는 화면은 키워서 쓴다. */
  width?: string;
  /** 칸 아래 끝에서 검색창 아래 끝까지의 거리(px). 검색창 뒤에 알약이 오도록 맞춘다. */
  gap?: number;
  /** 칸 아래쪽을 바탕색으로 녹이는 높이(px). 글 목록이 이 아래로 지나간다. */
  fade?: number;
}) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <span
        className="absolute bottom-0 left-1/2 block"
        style={{
          width,
          aspectRatio: IMG_RATIO,
          transform: `translate(-50%, 47.77%) translateY(${-gap + shift}px)`,
        }}
      >
        <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full select-none" />
      </span>
      {fade > 0 && (
        <span
          className="absolute inset-x-0 bottom-0"
          style={{
            height: fade,
            background:
              'linear-gradient(rgba(12,20,31,0), rgba(12,20,31,0.45) 38%, rgba(12,20,31,0.85) 70%, var(--nl-bg) 97%)',
          }}
        />
      )}
    </span>
  );
}

/**
 * 다른 화면(카테고리·즐겨찾기·제보하기·내정보) 머리에 까는 구름 띠.
 * 바탕 위, 글 아래에 깔리도록 -z-10 을 쓴다 (부모에 relative isolate 필요).
 */
export function UmbraPageSky({
  src = '/umbra/sun.webp',
  height = 440,
  zoom = '160%',
}: {
  src?: string;
  height?: number;
  /** 사진을 얼마나 키워서 보여줄지. 검색창이 없는 화면이라 알약 아래 구름만 보이게 키운다. */
  zoom?: string;
}) {
  return (
    // 높이 0 짜리 고정칸: 스크롤해도 구름이 위에 남고, 글은 그 위로 지나간다 (12/27)
    <div aria-hidden className="pointer-events-none sticky top-0 -z-10 h-0">
      <span className="absolute inset-x-0 top-0 block overflow-hidden" style={{ height }}>
        <span
          className="absolute left-1/2 top-0 block"
          style={{
            width: zoom,
            aspectRatio: IMG_RATIO,
            transform: 'translate(-50%, -52.23%)',
          }}
        >
          <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full select-none" />
        </span>
        <span
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(rgba(12,20,31,0), rgba(12,20,31,0.12) 28%, rgba(12,20,31,0.42) 56%, rgba(12,20,31,0.82) 82%, var(--nl-bg) 99%)',
          }}
        />
      </span>
    </div>
  );
}

/**
 * 검색창 아래로 이어지는 같은 사진의 아랫부분.
 * 머리 블록이 끝나는 자리에서 그림이 그대로 이어지고, 글 목록 뒤로 서서히 사라진다.
 */
export function UmbraSkyTail({
  src = '/umbra/sun.webp',
  height = 300,
  gap = 12,
  width = IMG_WIDTH,
  shift = 0,
}: {
  src?: string;
  /** UmbraSky 와 같은 값을 줘야 구름이 이어진다 (12/29) */
  shift?: number;
  height?: number;
  /** 위 칸에서 쓴 width 와 같아야 그림이 이어진다. */
  width?: string;
  /** 위 칸에서 쓴 gap 과 같은 값을 줘야 그림이 이어진다. */
  gap?: number;
}) {
  return (
    <span
      aria-hidden
      /*
       * 12/31: top-0 그대로 두면 위 칸 사진과 1px 벌어져 바탕색 줄이 보인다.
       * 1px 올려 겹쳐서 그 틈을 메운다.
       */
      className="pointer-events-none absolute inset-x-0 z-0 overflow-hidden"
      style={{ height: height + 1, top: -1 }}
    >
      <span
        className="absolute left-1/2 block"
        style={{
          width,
          top: 1, // 칸을 1px 올린 만큼 사진은 그대로 두어 구름이 이어지게
          aspectRatio: IMG_RATIO,
          transform: `translate(-50%, -52.23%) translateY(${-gap + shift}px)`,
        }}
      >
        <img src={src} alt="" draggable={false} decoding="async" className="h-full w-full select-none" />
        {/* 사진 자체의 아래쪽을 바탕색으로 녹인다 — 사진을 밀어도 끝선이 안 보인다 (12/29) */}
        <span
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(rgba(12,20,31,0) 54%, rgba(12,20,31,0.3) 70%, rgba(12,20,31,0.78) 88%, var(--nl-bg) 99.5%)',
          }}
        />
      </span>
    </span>
  );
}

/** 시안 원본 종이비행기 + 비행운 (로고 줄 오른쪽에 작게) */
export function UmbraPlane() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-[1]">
      {/* 비행운: 로고와 비행기 사이 (12/29) */}
      <svg
        viewBox="0 0 200 120"
        preserveAspectRatio="none"
        className="absolute"
        style={{ left: 'calc(50% - 186px)', top: '50%', transform: 'translateY(-16%)', width: 36, height: 15 }}
      >
        <defs>
          <linearGradient id="nl-cu" gradientUnits="userSpaceOnUse" x1="0" y1="120" x2="200" y2="0">
            <stop stopColor="#fff" />
            <stop offset="1" stopColor="#dfe9f6" />
          </linearGradient>
          <linearGradient id="nl-cm" x1="0" y1="1" x2="1" y2="0">
            <stop stopColor="#fff" stopOpacity=".95" />
            <stop offset=".55" stopColor="#fff" stopOpacity=".5" />
            <stop offset="1" stopColor="#fff" stopOpacity=".12" />
          </linearGradient>
          <mask id="nl-ck">
            <path d="M0 0H200V120H0z" fill="url(#nl-cm)" />
          </mask>
        </defs>
        <g mask="url(#nl-ck)" fill="url(#nl-cu)">
          <path d="M0 120C58 112 128 74 198 1L200 4C134 80 66 118 12 122Z" opacity=".55" />
          <path d="M0 121C60 112 130 74 198 1" fill="none" stroke="#fff" strokeWidth="1.1" />
        </g>
      </svg>

      {/*
        시안 원본 비행기 그대로, 크기만 절반(74 -> 37).
        자리: 로고(TeleLink) 왼쪽 끝에서 1cm(38px) 떨어진 곳 — 로고는 가운데 정렬이고
        폭이 149px 이므로 가운데에서 74px 왼쪽이 로고 시작, 거기서 38px + 비행기 폭 37px 을 뺀다. (12/29)
      */}
      <svg
        viewBox="5 77 173 113"
        className="absolute"
        style={{ left: 'calc(50% - 150px)', top: '50%', transform: 'translateY(-50%)', width: 37 }}
      >
        <defs>
          <linearGradient id="nl-pu0" gradientUnits="userSpaceOnUse" x1="62" y1="178" x2="150" y2="98">
            <stop stopColor="#f4f8fd" />
            <stop offset="1" stopColor="#5f7594" />
          </linearGradient>
          <linearGradient id="nl-pu1" gradientUnits="userSpaceOnUse" x1="70" y1="180" x2="150" y2="98">
            <stop stopColor="#dfe8f4" />
            <stop offset="1" stopColor="#566c8c" />
          </linearGradient>
          <linearGradient id="nl-pu2" gradientUnits="userSpaceOnUse" x1="175.6" y1="79.8" x2="35.4" y2="126.1">
            <stop stopColor="#e9eff7" />
            <stop offset="1" stopColor="#aebdd2" />
          </linearGradient>
          <linearGradient id="nl-pu3" gradientUnits="userSpaceOnUse" x1="175.6" y1="79.8" x2="108.3" y2="172.7">
            <stop stopColor="#fff" />
            <stop offset="1" stopColor="#dfe8f3" />
          </linearGradient>
        </defs>
        <path d="M175.6 79.8 65.8 182.9 63.4 151.6Z" fill="url(#nl-pu0)" />
        <path d="M175.6 79.8 73.3 158.1 65.8 182.9Z" fill="url(#nl-pu1)" />
        <path d="M175.6 79.8 63.4 151.6 7.5 100.5Z" fill="url(#nl-pu2)" />
        <path d="M175.6 79.8 143.4 187.4 73.3 158.1Z" fill="url(#nl-pu3)" />
      </svg>
    </span>
  );
}

/** 고정 머리의 높이를 --nl-headh 에 담아 둔다. 그 아래에 구름을 이어 붙이기 위해서다. */
export function useUmbraHeadHeight(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty(
        '--nl-headh',
        `${Math.round(el.getBoundingClientRect().height)}px`,
      );
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}
