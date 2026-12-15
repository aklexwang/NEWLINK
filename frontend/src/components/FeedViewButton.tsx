import { Maximize2, Minimize2 } from 'lucide-react';
import { useFeedGear } from '../utils/feedGear';
import { toggleFeedView, useFeedView } from '../utils/feedView';

/** 위쪽 줄 보기 방식 버튼 (홈에서만): 크게 보기 ⇄ 간단히 보기 */
export function FeedViewButton() {
  const gear = useFeedGear();
  const view = useFeedView();
  if (!gear.visible) return null;
  const compact = view === 'compact';
  return (
    <button
      type="button"
      onClick={toggleFeedView}
      aria-label={compact ? '크게 보기로 바꾸기' : '간단히 보기로 바꾸기'}
      title={compact ? '크게 보기' : '간단히 보기'}
      className="flex h-8 w-8 shrink-0 items-center justify-center text-[var(--nl-day)] active:scale-95"
    >
      {compact ? <Maximize2 size={21} strokeWidth={2.2} /> : <Minimize2 size={21} strokeWidth={2.2} />}
    </button>
  );
}
