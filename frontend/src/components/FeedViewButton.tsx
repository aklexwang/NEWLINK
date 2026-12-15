import { toggleFeedView, useFeedView } from '../utils/feedView';
import { isChristmasSeason } from './ChristmasLights';

/**
 * 홈 검색창 오른쪽 보기 방식 버튼: 크게 보기 ⇄ 간단히 보기
 * 모양은 텔레그램 "소식"과 같은 둥근 네모 안 대각선 화살표 (12/15)
 */
export function FeedViewButton() {
  const compact = useFeedView() === 'compact';
  return (
    // 테두리는 검색창과 같은 것 (크리스마스 무지개 / 평소 파랑), 높이도 같게
    <button
      type="button"
      onClick={toggleFeedView}
      aria-label={compact ? '크게 보기로 바꾸기' : '간단히 보기로 바꾸기'}
      title={compact ? '크게 보기' : '간단히 보기'}
      className={`shrink-0 rounded-2xl p-[2px] active:scale-95 ${
        isChristmasSeason()
          ? 'xmas-ring'
          : 'bg-gradient-to-r from-[#2aabee] via-[#38c6f4] to-[#229af0] shadow-[0_6px_22px_rgba(42,171,238,0.35)]'
      }`}
    >
      <span className="flex h-[52px] w-[52px] items-center justify-center rounded-[14px] bg-nl-elev text-[var(--nl-day)]">
      <svg viewBox="0 0 24 24" className="h-[28px] w-[28px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
        {compact ? (
          // 바깥으로 (펼치기 ⤢)
          <path d="M13.5 6.5h4v4M17.5 6.5l-4.5 4.5M10.5 17.5h-4v-4M6.5 17.5l4.5-4.5" />
        ) : (
          // 안으로 (접기 ⤡)
          <path d="M17 7l-4 4M13 7.5V11h3.5M7 17l4-4M11 16.5V13H7.5" />
        )}
      </svg>
      </span>
    </button>
  );
}
