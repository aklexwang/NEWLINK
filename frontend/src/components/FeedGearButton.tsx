import { Settings } from 'lucide-react';
import { requestOpenFeedFilter, useFeedGear } from '../utils/feedGear';

/** 위쪽 줄 피드 설정 톱니 (홈 화면에서만 보임). 필터가 켜져 있으면 빨강 */
export function FeedGearButton({ className = '' }: { className?: string }) {
  const gear = useFeedGear();
  if (!gear.visible) return null;
  return (
    <button
      type="button"
      onClick={requestOpenFeedFilter}
      aria-label={gear.on ? `골라보기 켜짐: ${gear.label}` : gear.label || '피드 골라보기'}
      title={gear.label || '피드 설정'}
      className={`relative flex h-8 w-8 shrink-0 items-center justify-center active:scale-95 ${
        gear.on ? 'text-[#ff4d4f]' : 'text-[var(--nl-day)]'
      } ${className}`}
    >
      <Settings size={23} strokeWidth={2} />
      {gear.on && <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-[#ff4d4f]" />}
    </button>
  );
}
