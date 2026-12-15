import { Maximize2, Minimize2 } from 'lucide-react';
import { toggleFeedView, useFeedView } from '../utils/feedView';

/** 홈 검색창 오른쪽 보기 방식 버튼: 크게 보기 ⇄ 간단히 보기 */
export function FeedViewButton() {
  const view = useFeedView();
  const compact = view === 'compact';
  return (
    <button
      type="button"
      onClick={toggleFeedView}
      aria-label={compact ? '크게 보기로 바꾸기' : '간단히 보기로 바꾸기'}
      title={compact ? '크게 보기' : '간단히 보기'}
      className="flex h-12 w-11 shrink-0 items-center justify-center rounded-2xl bg-nl-card text-[var(--nl-day)] ring-1 ring-nl-line active:scale-95"
    >
      {compact ? <Maximize2 size={21} strokeWidth={2.2} /> : <Minimize2 size={21} strokeWidth={2.2} />}
    </button>
  );
}
