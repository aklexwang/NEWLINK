/** ⚠ 사칭 주의 빨간 딱지 (12/16 사장님 선택 1번): 관리자가 사칭으로 표시한 방 이름 옆 */
export function ImpersonationBadge({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-md bg-[#ff4d4f] font-bold text-white ${
        size === 'md' ? 'px-2 py-0.5 text-[12px]' : 'px-1.5 py-[1px] text-[10.5px]'
      }`}
      title="공식 채널이 사칭이라고 밝힌 방이에요"
    >
      ⚠ 사칭 주의
    </span>
  );
}
