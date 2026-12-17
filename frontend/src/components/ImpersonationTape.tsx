/**
 * 사칭 방 표시 (12/17 사장님 선택: 1번 노랑·검정 경고 테이프로 복구) — 방 카드·방 상세·홈 피드·글 검색 모두 같은 모양.
 * 테이프가 카드를 비스듬히 가로지르고, 가운데 노란 칸에 "⚠ 사칭주의 ⚠".
 * 부모에 `relative` 가 있어야 한다. 누르는 것은 막지 않는다 (방 카드의 이동·즐겨찾기 버튼은 테이프 위).
 */
export function ImpersonationTape() {
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden select-none">
      <span
        className="absolute top-1/2 left-[-10%] right-[-10%] flex h-[36px] -translate-y-1/2 -rotate-[7deg] items-center justify-center opacity-95"
        style={{ background: 'repeating-linear-gradient(45deg, #111 0 14px, #ffd21f 14px 28px)' }}
      >
        <span className="flex h-full items-center gap-4 bg-[#ffd21f] px-7 text-[20px] font-black tracking-[8px] whitespace-nowrap text-[#111]">
          <span className="tracking-normal">⚠</span>사칭주의<span className="tracking-normal">⚠</span>
        </span>
      </span>
    </span>
  );
}
