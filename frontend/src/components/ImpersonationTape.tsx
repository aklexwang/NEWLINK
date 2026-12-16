/**
 * 사칭 방 표시 (12/16 밤 사장님 선택 3번) — 방 카드·방 상세·홈 피드·글 검색 모두 같은 모양:
 * 붉은 기운 + 빨간 테두리 + 뒤에 아주 큰 반투명 '사칭' 글씨 + "⚠ 사칭 계정 주의" 딱지.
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
      <span className="absolute inset-0 rounded-2xl bg-[rgba(200,20,20,0.28)] ring-2 ring-[#e02424]" />
      <span className="absolute inset-0 overflow-hidden rounded-2xl">
        <span
          className={`absolute top-1/2 right-[18%] -translate-y-1/2 leading-none font-black tracking-[6px] text-[rgba(255,60,60,0.42)] ${
            size === 'md' ? 'text-[104px]' : 'text-[84px]'
          }`}
        >
          사칭
        </span>
      </span>
      {tag !== 'none' && (
        <span className={`absolute right-3 ${tag === 'top' ? 'top-2.5' : 'bottom-2.5'}`}>
          <ImpersonationTag />
        </span>
      )}
    </span>
  );
}
