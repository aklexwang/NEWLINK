/**
 * 일식비행 배경 (2026-12-25).
 * 시안에 들어 있던 사진을 그대로 쓴다. 사진 속 검은 알약(가로 85.76%, 세로 44.87%~52.23%)이
 * 검색창과 겹치도록 가로폭·아래 위치를 계산해서 붙인다. 검색창 아래 여백은 12px(pb-3).
 */
const BOX = 'min(100vw, 32rem)';
const IMG_WIDTH = `calc((${BOX} - 32px) * 1.1661)`;
const IMG_BOTTOM = `calc(12px - (${BOX} - 32px) * 0.9616)`;

export function UmbraSky({ src = '/umbra/sun.webp' }: { src?: string }) {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
      <img
        src={src}
        alt=""
        draggable={false}
        decoding="async"
        className="absolute left-1/2 max-w-none -translate-x-1/2 select-none"
        style={{ width: IMG_WIDTH, bottom: IMG_BOTTOM }}
      />
    </span>
  );
}
