import { toggleFeedView, useFeedView } from '../utils/feedView';

/**
 * 홈 검색창 오른쪽 보기 방식 버튼: 크게 보기 ⇄ 간단히 보기
 * 모양은 카드 ↔ 목록 (일식비행, 12/26)
 */
export function FeedViewButton() {
  const compact = useFeedView() === 'compact';
  return (
    <button
      type="button"
      onClick={toggleFeedView}
      aria-label={compact ? '크게 보기로 바꾸기' : '간단히 보기로 바꾸기'}
      title={compact ? '크게 보기' : '간단히 보기'}
      className="flex h-[38px] w-[38px] shrink-0 items-center justify-center text-[#cfe0f4] active:scale-95"
    >
      {compact ? (
        // 지금 간단히 보기 -> 누르면 크게 보기 (사진 들어간 큰 카드)
        <svg viewBox="0 0 24 24" className="h-[23px] w-[23px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <rect x="4" y="5" width="16" height="14" rx="3" />
          <path d="M4 15l4.5-4 3.5 3 3-2.5L20 16" />
        </svg>
      ) : (
        // 지금 크게 보기 -> 누르면 간단히 보기 (줄 목록)
        <svg viewBox="0 0 24 24" className="h-[23px] w-[23px]" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden>
          <path d="M4 7h3M4 12h3M4 17h3M10 7h10M10 12h10M10 17h10" />
        </svg>
      )}
    </button>
  );
}
