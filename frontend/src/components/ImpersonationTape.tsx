import { useId } from 'react';
/**
 * 사칭 방 표시 (12/16 밤 사장님 선택 3번) — 방 카드·방 상세·홈 피드·글 검색 모두 같은 모양:
 * 옅은 붉은 바탕 + 거친 빨간 고무도장 '100% FAKE' + "⚠ 사칭 계정 주의" 딱지.
 * 부모에 `relative` 가 있어야 하고, 부모의 나머지 자식은 IMPERSONATION_CHILDREN_ABOVE 로 위에 올린다.
 * 누르는 것은 막지 않는다.
 */
export const IMPERSONATION_CHILDREN_ABOVE =
  '[&>*:not(:first-child)]:relative [&>*:not(:first-child)]:z-[1]';

export function ImpersonationTag() {
  return (
    <span className="inline-flex shrink-0 items-center rounded-md bg-[#e02424] px-2 py-[3px] text-[12px] leading-none font-bold whitespace-nowrap text-white">
      ⚠ 사칭 계정 주의
    </span>
  );
}

/** 거친 빨간 고무도장 "100% FAKE" (12/17 사장님 선택 B) */
function FakeStamp({ className }: { className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 150 80" className={className}>
      <defs>
        <filter id={`rub${id}`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="11" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.6" result="m" />
          <feComposite in="SourceGraphic" in2="m" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#rub${id})`} transform="rotate(-14 75 40)">
        <rect x="6" y="16" width="138" height="48" fill="none" stroke="#ff2b2b" strokeWidth="4" />
        <text
          x="75"
          y="51"
          textAnchor="middle"
          fill="#ff2b2b"
          style={{ fontFamily: "'Alfa Slab One', Georgia, serif", fontSize: 24, fontWeight: 900 }}
        >
          100% FAKE
        </text>
      </g>
    </svg>
  );
}

export function ImpersonationTape({
  tag = 'top',
  size = 'sm',
}: {
  /** 딱지 자리: 오른쪽 위 / 오른쪽 아래 / 없음(이름 옆에 따로 둘 때) */
  tag?: 'top' | 'bottom' | 'none';
  size?: 'sm' | 'md';
}) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-0 select-none">
      <span className="absolute inset-0 rounded-2xl bg-[rgba(200,20,20,0.16)]" />
      <span className="absolute inset-0 overflow-hidden rounded-2xl">
        <FakeStamp
          className={`absolute top-1/2 left-[40%] -translate-y-1/2 ${size === 'md' ? 'w-[230px]' : 'w-[170px]'}`}
        />
      </span>
      {tag !== 'none' && (
        <span className={`absolute right-3 ${tag === 'top' ? 'top-2.5' : 'bottom-2.5'}`}>
          <ImpersonationTag />
        </span>
      )}
    </span>
  );
}
