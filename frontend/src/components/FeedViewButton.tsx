import { toggleFeedView, useFeedView } from '../utils/feedView';

/**
 * 홈 검색창 오른쪽 보기 방식 버튼: 크게 보기 ⇄ 간단히 보기
 * 모양은 동그라미 안 대각선 화살표 (일식비행, 12/26)
 */
export function FeedViewButton() {
  const compact = useFeedView() === 'compact';
  return (
    <button
      type="button"
      onClick={toggleFeedView}
      aria-label={compact ? '크게 보기로 바꾸기' : '간단히 보기로 바꾸기'}
      title={compact ? '크게 보기' : '간단히 보기'}
      className="flex h-12 w-11 shrink-0 items-center justify-center text-[var(--nl-day)] active:scale-95"
    >
      <svg viewBox="0 0 24 24" className="h-[30px] w-[30px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <circle cx="12" cy="12" r="9.6" />
        {compact ? (
          // 바깥으로 (펼치기 ⤢)
          <path d="M13.5 6.5h4v4M17.5 6.5l-4.5 4.5M10.5 17.5h-4v-4M6.5 17.5l4.5-4.5" />
        ) : (
          // 안으로 (접기 ⤡)
          <path d="M17 7l-4 4M13 7.5V11h3.5M7 17l4-4M11 16.5V13H7.5" />
        )}
      </svg>
    </button>
  );
}
