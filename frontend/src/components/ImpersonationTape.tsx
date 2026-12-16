/**
 * 사칭 방 카드 표시 (12/16 밤 사장님 선택 3번): 카드 전체 붉은 기운 + 빨간 테두리
 * + 뒤에 아주 큰 반투명 '사칭' 글씨 + 오른쪽 위 "⚠ 사칭 계정 주의" 딱지.
 * 부모(article)에 `relative` 가 있어야 한다. 누르는 것은 막지 않는다.
 */
export function ImpersonationTape() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-0 select-none">
      <span className="absolute inset-0 rounded-2xl bg-[rgba(200,20,20,0.28)] ring-2 ring-[#e02424]" />
      <span className="absolute inset-0 overflow-hidden rounded-2xl">
        <span className="absolute top-1/2 right-[18%] -translate-y-1/2 text-[84px] leading-none font-black tracking-[6px] text-[rgba(255,60,60,0.42)]">
          사칭
        </span>
      </span>
      <span className="absolute top-2.5 right-3 z-[3] rounded-md bg-[#e02424] px-2 py-[3px] text-[12px] font-bold text-white">
        ⚠ 사칭 계정 주의
      </span>
    </span>
  );
}
