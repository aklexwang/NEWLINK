import { useEffect, useState } from 'react';
import type { FeedPrefs } from '../api/stats';
import { FEED_GROUPS, FEED_GROUP_COLORS, categoriesToGroups, groupsToCategories } from '../utils/feedGroups';

const DAY_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: '전체' },
  { value: 1, label: '오늘' },
  { value: 7, label: '7일' },
  { value: 30, label: '30일' },
  { value: 90, label: '90일' },
];

/** 홈 피드 필터: 보고 싶은 카테고리만 고르고, 최근 며칠 글만 볼지 고른다 */
export function FeedFilterSheet({
  open,
  value,
  onClose,
  onSave,
}: {
  open: boolean;
  value: FeedPrefs;
  onClose: () => void;
  onSave: (prefs: FeedPrefs, opts?: { keepOpen?: boolean }) => void | Promise<void>;
}) {
  // 고른 큰 분류 (저장은 그 안의 카테고리 이름들로)
  const [cats, setCats] = useState<string[]>(categoriesToGroups(value.categories));
  const [days, setDays] = useState(value.days);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // [적용하기]를 누른 그대로면 "적용완료" (다시 바꾸면 다시 "적용하기")
  const currentKey = `${[...cats].sort().join('|')}#${days}`;
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const applied = appliedKey === currentKey;

  useEffect(() => {
    if (!open) return;
    setCats(categoriesToGroups(value.categories));
    setDays(value.days);
  }, [open, value]);

  // 안내 문구는 창을 새로 열 때만 지운다 (저장하면 value 가 바뀌어 위 effect 가 다시 돌기 때문)
  useEffect(() => {
    if (open) setNotice(null);
  }, [open]);

  if (!open) return null;
  const toggle = (name: string) =>
    setCats((prev) => (prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]));

  return (
    // 오른쪽에서 왼쪽으로 펼쳐지는 판 (12/14). 바깥(왼쪽 어두운 곳)을 누르면 닫힘
    <div className="nl-drawer-fade fixed inset-0 z-[80] flex justify-end bg-black/60" onClick={onClose}>
      <div
        className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[420px] flex-col overflow-y-auto rounded-l-[24px] bg-nl-bg px-5 pb-[calc(var(--nl-sab,0px)+20px)] pt-[calc(var(--nl-safe-top,0px)+18px)] ring-1 ring-nl-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold text-nl-text">홈 골라보기</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-9 w-9 items-center justify-center rounded-full text-nl-muted active:scale-95"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between">
          <p className="text-[15px] font-bold text-nl-text">보고 싶은 분야만 선택하세요</p>
          <button
            type="button"
            onClick={() => setCats([])}
            className={`rounded-full px-3 py-1 text-[12px] font-semibold ${cats.length === 0 ? 'bg-[#2AABEE] text-white' : 'bg-nl-card text-nl-muted ring-1 ring-nl-line'}`}
          >
            전체 보기
          </button>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {FEED_GROUPS.map((g) => {
            const on = cats.includes(g.id);
            const color = FEED_GROUP_COLORS[g.id];
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => toggle(g.id)}
                aria-pressed={on}
                className="flex flex-col items-start rounded-2xl px-3.5 py-3 text-left transition"
                style={{
                  // 분류 색 테두리 (검색 결과 카드와 같은 색). 고르면 두껍게 + 옅은 바탕
                  // 고른 칸만 색, 안 고른 칸은 회색 테두리만 (12/16)
                  boxShadow: on ? `inset 0 0 0 2.5px ${color}, 0 0 16px ${color}66` : 'inset 0 0 0 1.5px var(--nl-line)',
                  background: on ? `${color}26` : 'var(--nl-card)',
                }}
              >
                <span className="flex w-full items-center gap-1.5 text-[15px] font-bold" style={{ color: on ? color : undefined }}>
                  <span className={on ? '' : 'text-nl-text/85'}>{g.emoji} {g.label}</span>
                  {on && <span className="ml-auto text-[13px]">✓</span>}
                </span>
                <span className="mt-0.5 line-clamp-1 text-[11px] text-nl-muted">{g.categories.join(' · ')}</span>
              </button>
            );
          })}
        </div>

        <p className="mt-6 text-[15px] font-bold text-nl-text">날짜</p>
        <p className="mt-1 text-[12px] text-nl-muted">이 기간 안에 새 글이 올라온 방만 보여요</p>
        <div className="mt-3 grid grid-cols-5 gap-2">
          {DAY_OPTIONS.map((d) => (
            <button
              key={d.value}
              type="button"
              onClick={() => setDays(d.value)}
              aria-pressed={days === d.value}
              className={`h-11 rounded-xl text-[14px] font-semibold ${
                days === d.value ? 'bg-[#2AABEE] text-white' : 'bg-nl-card text-nl-muted ring-1 ring-nl-line'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>

        {notice && (
          <p className="mt-5 rounded-xl bg-[#2AABEE]/15 px-4 py-2.5 text-center text-[14px] font-semibold text-nl-text">
            ✓ {notice}
          </p>
        )}
        <div className="mt-7 flex gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setCats([]);
              setDays(0);
              setSaving(true);
              try {
                await onSave({ categories: [], days: 0 }, { keepOpen: true });
                // 초기화만 하고 판은 그대로 (닫기는 [닫기] 버튼으로, 12/16)
                setNotice('필터를 초기화했어요');
                setAppliedKey(null); // 초기화하면 버튼은 다시 [적용하기]
              } finally {
                setSaving(false);
              }
            }}
            className="h-12 flex-1 rounded-2xl bg-nl-card text-[15px] font-semibold text-nl-muted ring-1 ring-nl-line"
          >
            초기화
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                // 적용만 하고 판은 그대로 (닫기는 [닫기] 버튼으로만, 12/16)
                await onSave({ categories: groupsToCategories(cats), days }, { keepOpen: true });
                setAppliedKey(currentKey);
                setNotice(null);
              } finally {
                setSaving(false);
              }
            }}
            className={`h-12 flex-[2] rounded-2xl text-[15px] font-bold text-white transition-colors disabled:opacity-60 ${
              applied ? 'bg-[var(--nl-day)]' : 'bg-[#2AABEE]'
            }`}
          >
            {saving ? '저장 중…' : applied ? '적용완료 ✓' : '적용하기'}
          </button>
        </div>
        {/* [초기화][적용하기] 아래 닫기 */}
        <button
          type="button"
          onClick={onClose}
          className="mt-2.5 h-12 w-full shrink-0 rounded-2xl bg-nl-card text-[15px] font-bold text-nl-text ring-1 ring-nl-line active:scale-[0.99]"
        >
          닫기
        </button>
      </div>
    </div>
  );
}
