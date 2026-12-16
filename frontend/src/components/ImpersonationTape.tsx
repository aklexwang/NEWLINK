/**
 * 사칭주의 경고 테이프 (12/16 사장님 선택 1번): 노랑·검정 공사장 테이프가 방 카드를 비스듬히 가로지른다.
 * 부모에 `relative` 가 있어야 한다. 누르는 것은 막지 않는다 (이동·즐겨찾기 버튼은 위에 둔다).
 */
export function ImpersonationTape() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden select-none">
      <span
        className="absolute top-1/2 left-[-10%] right-[-10%] flex h-[34px] -translate-y-1/2 -rotate-[7deg] items-center justify-center opacity-95"
        style={{
          background: 'repeating-linear-gradient(45deg, #111 0 14px, #ffd21f 14px 28px)',
        }}
      >
        <span className="flex h-full items-center gap-3 bg-[#ffd21f] px-6 text-[19px] font-black tracking-[6px] whitespace-nowrap text-[#111]">
          <span aria-hidden>⚠</span>사칭주의<span aria-hidden>⚠</span>
        </span>
      </span>
    </span>
  );
}
