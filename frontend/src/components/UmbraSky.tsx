/**
 * 일식비행 머리 배경 (2026-12-25): 시안에 들어 있던 하늘 사진을 깔고, 아래쪽은 바탕색으로 녹인다.
 */
export function UmbraSky({
  src = '/umbra/sky.webp',
  position = '50% 32%',
}: {
  src?: string;
  position?: string;
}) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <img
        src={src}
        alt=""
        draggable={false}
        decoding="async"
        className="h-full w-full select-none object-cover"
        style={{ objectPosition: position }}
      />
      <span
        className="absolute inset-x-0 bottom-0 h-1/2"
        style={{
          background:
            'linear-gradient(rgba(12,20,31,0), rgba(12,20,31,0.45) 45%, var(--nl-bg) 98%)',
        }}
      />
    </span>
  );
}

/** 시안 원본 종이비행기 + 비행운 */
export function UmbraPlane() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
      <svg
        viewBox="0 0 200 120"
        preserveAspectRatio="none"
        className="absolute"
        style={{ right: 96, top: 100, width: 100, height: 46 }}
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
      <svg viewBox="5 77 173 113" className="absolute" style={{ right: 16, top: 46, width: 106 }}>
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
