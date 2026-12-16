/**
 * 사칭 주의 워터마크 (12/16 사장님 A안: 로고·방 이름 위에 짧게 비스듬히 걸친 반투명 붉은 띠 — 줄 전체에 걸치면 끝이 잘려 쐐기 모양이 됨).
 * B안(탑시크릿 도장)으로 바꾸려면 WATERMARK_STYLE 만 'stamp' 로.
 * 부모에 `relative` 가 있어야 한다. 누르는 것은 막지 않는다.
 */
export const WATERMARK_STYLE: 'band' | 'stamp' = 'band';

export function ImpersonationWatermark({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const big = size === 'md';
  return (
    <span aria-hidden className="pointer-events-none absolute inset-0 z-[1] select-none">
      {WATERMARK_STYLE === 'band' ? (
        <span
          className={`absolute -translate-y-1/2 -rotate-[12deg] border-y border-white/35 bg-[rgba(226,75,74,0.5)] text-center font-bold whitespace-nowrap text-white ${
            big
              ? 'top-[58%] left-[36px] w-[230px] py-1 text-[15px] tracking-[6px]'
              : 'top-1/2 left-[30px] w-[190px] py-[2px] text-[12px] tracking-[4px]'
          }`}
        >
          ⚠ 사칭 주의 ⚠
        </span>
      ) : (
        <span
          className={`absolute top-1/2 right-[8%] -translate-y-1/2 -rotate-[14deg] rounded border-2 border-[rgba(240,90,90,0.75)] bg-[rgba(226,75,74,0.12)] font-bold whitespace-nowrap text-[rgba(240,90,90,0.85)] ${
            big ? 'px-3 py-0.5 text-[18px] tracking-[4px]' : 'px-2.5 py-[1px] text-[14px] tracking-[3px]'
          }`}
        >
          사칭 주의
        </span>
      )}
    </span>
  );
}
