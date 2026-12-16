/** 모든 [닫기] 버튼 글자: 앞에 ✕ 아이콘 (12/16 사장님 결정) */
export function CloseLabel({ text = '닫기' }: { text?: string }) {
  return (
    <span className="inline-flex items-center justify-center gap-1.5">
      <svg viewBox="0 0 24 24" className="h-[1.05em] w-[1.05em]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
        <path d="M6 6l12 12M18 6 6 18" />
      </svg>
      {text}
    </span>
  );
}
