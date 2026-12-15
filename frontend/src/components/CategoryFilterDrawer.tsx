import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { RankingCategoryItem } from '../types/ranking';
import { FEED_GROUP_COLORS, FEED_GROUPS } from '../utils/feedGroups';
import { CategoryIcon } from './CategoryIcon';

type Group = { id: string; label: string; emoji: string; categories: string[] };

/**
 * 카테고리 화면 골라보기 (12/14): 오른쪽에서 펼쳐지는 판.
 * 1단계: 큰 분류 카드(여러 개) 고르기 → 그 안 카테고리 방이 모두 나옴
 * 2단계: 카드 옆 › → 그 분류 안 카테고리를 하나씩 고르기
 */
export function CategoryFilterDrawer({
  open,
  categories,
  value,
  onApply,
  onClose,
  instant = false,
}: {
  /** true 면 고르는 즉시 적용 ([초기화]·[적용하기] 없이 [닫기]만) — 즐겨찾기 */
  instant?: boolean;
  open: boolean;
  categories: RankingCategoryItem[];
  value: string[];
  onApply: (next: string[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string[]>(value);
  // [적용하기]를 누른 그 고름 그대로면 "적용완료" (다시 고르면 다시 "적용하기")
  const pickedKey = [...picked].sort().join('|');
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const applied = appliedKey === pickedKey;
  const [inside, setInside] = useState<string | null>(null);

  // 판을 열 때만 지금 값으로 맞춘다 (즉시 적용 중에 값이 바뀌어도 보던 화면 유지)
  useEffect(() => {
    if (open) {
      setPicked(value);
      setInside(null);
      setAppliedKey(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 서버에 있는 카테고리만. 큰 분류에 안 들어간 카테고리는 "그 밖의 분류"로 모은다
  const groups = useMemo<Group[]>(() => {
    const real = categories.filter((c) => c.id !== 'all' && c.name !== '전체');
    const names = new Set(real.map((c) => c.name));
    const base = FEED_GROUPS.map((g) => ({ ...g, categories: g.categories.filter((c) => names.has(c)) })).filter(
      (g) => g.categories.length > 0,
    );
    const used = new Set(base.flatMap((g) => g.categories));
    const rest = real.map((c) => c.name).filter((n) => !used.has(n));
    return rest.length ? [...base, { id: 'etc', label: '그 밖의 분류', emoji: '🗂', categories: rest }] : base;
  }, [categories]);

  // 즉시 적용: 고를 때마다 바로 바깥 목록에 반영
  const first = useRef(true);
  useEffect(() => {
    if (!open || !instant) return;
    if (first.current) {
      first.current = false;
      return;
    }
    onApply(picked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picked]);
  useEffect(() => {
    if (!open) first.current = true;
  }, [open]);

  const byName = useMemo(() => new Map(categories.map((c) => [c.name, c])), [categories]);

  if (!open) return null;

  const set = new Set(picked);
  const countIn = (g: Group) => g.categories.filter((c) => set.has(c)).length;
  const toggleGroup = (g: Group) => {
    const all = countIn(g) === g.categories.length;
    setPicked((prev) => (all ? prev.filter((c) => !g.categories.includes(c)) : [...new Set([...prev, ...g.categories])]));
  };
  const toggleCat = (name: string) =>
    setPicked((prev) => (prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name]));

  const group = inside ? groups.find((g) => g.id === inside) ?? null : null;
  const colorOf = (id: string) => FEED_GROUP_COLORS[id] ?? '#8b93a7';

  return (
    <div className="nl-drawer-fade fixed inset-0 z-[80] flex justify-end bg-black/60" onClick={onClose}>
      <div
        className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[420px] flex-col overflow-y-auto rounded-l-[24px] bg-nl-bg px-5 pb-[calc(var(--nl-sab,0px)+20px)] pt-[calc(var(--nl-safe-top,0px)+18px)] ring-1 ring-nl-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          {group ? (
            <button type="button" onClick={() => setInside(null)} className="flex items-center gap-1 text-[18px] font-bold text-nl-text">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                <path d="m15 6-6 6 6 6" />
              </svg>
              {group.emoji} {group.label}
            </button>
          ) : (
            <h2 className="text-[18px] font-bold text-nl-text">{instant ? '즐겨찾은 카테고리' : '카테고리 골라보기'}</h2>
          )}
          <button type="button" onClick={onClose} aria-label="닫기" className="flex h-9 w-9 items-center justify-center rounded-full text-nl-muted active:scale-95">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        </div>

        {group ? (
          <>
            <div className="mt-5 flex items-center justify-between">
              <p className="text-[15px] font-bold text-nl-text">보고 싶은 카테고리를 고르세요</p>
              <button
                type="button"
                onClick={() => toggleGroup(group)}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold ${
                  countIn(group) === group.categories.length ? 'bg-[#2AABEE] text-white' : 'bg-nl-card text-nl-muted ring-1 ring-nl-line'
                }`}
              >
                전체
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {group.categories.map((name) => {
                const on = set.has(name);
                const c = byName.get(name);
                const color = colorOf(group.id);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleCat(name)}
                    aria-pressed={on}
                    className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left"
                    style={cardStyle(on, color)}
                  >
                    <CategoryIcon emoji={c?.emoji ?? ''} iconUrl={c?.iconUrl} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-bold text-nl-text">{name}</span>
                      {c && <span className="block text-[11px] text-nl-muted">{c.count.toLocaleString('ko-KR')}개</span>}
                    </span>
                    {on && <span className="text-[13px] font-bold" style={{ color }}>✓</span>}
                  </button>
                );
              })}
            </div>
          </>
        ) : instant ? (
          // 즐겨찾기: 큰 분야 없이 즐겨찾기한 카테고리 칸만 바로 (누르면 바로 적용)
          <div className="mt-5 grid grid-cols-2 gap-2">
            {groups.flatMap((g) =>
              g.categories.map((name) => {
                const on = set.has(name);
                const c = byName.get(name);
                const color = colorOf(g.id);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggleCat(name)}
                    aria-pressed={on}
                    className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left"
                    style={cardStyle(on, color)}
                  >
                    <CategoryIcon emoji={c?.emoji ?? ''} iconUrl={c?.iconUrl} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-bold text-nl-text">{name}</span>
                      {c && <span className="block text-[11px] text-nl-muted">{c.count.toLocaleString('ko-KR')}개</span>}
                    </span>
                    {on && <span className="text-[13px] font-bold" style={{ color }}>✓</span>}
                  </button>
                );
              }),
            )}
          </div>
        ) : (
          <>
            <div className="mt-5 flex items-center justify-between">
              <p className="text-[15px] font-bold text-nl-text">보고 싶은 분야만 선택하세요</p>
              <button
                type="button"
                onClick={() => setPicked([])}
                className={`rounded-full px-3 py-1 text-[12px] font-semibold ${picked.length === 0 ? 'bg-[#2AABEE] text-white' : 'bg-nl-card text-nl-muted ring-1 ring-nl-line'}`}
              >
                전체 보기
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {groups.map((g) => {
                const n = countIn(g);
                const on = n > 0;
                const full = n === g.categories.length;
                const color = colorOf(g.id);
                return (
                  <div
                    key={g.id}
                    className="relative flex rounded-2xl transition"
                    style={cardStyle(on, color, true)}
                  >
                    <button
                      type="button"
                      onClick={() => toggleGroup(g)}
                      aria-pressed={full}
                      className="flex min-w-0 flex-1 flex-col items-start py-3 pl-3 pr-0.5 text-left"
                    >
                      <span className="flex w-full items-center gap-1 text-[14px] font-bold leading-tight" style={{ color: on ? color : undefined }}>
                        <span className={`break-keep ${on ? '' : 'text-nl-text/85'}`}>
                          {g.emoji} {g.label}
                        </span>
                      </span>
                      <span className="mt-0.5 line-clamp-1 text-[11px] text-nl-muted">
                        {on && !full ? `${n}개 고름` : g.categories.join(' · ')}
                      </span>
                    </button>
                    {/* › 더 들어가 카테고리 하나씩 고르기 */}
                    <button
                      type="button"
                      onClick={() => setInside(g.id)}
                      aria-label={`${g.label} 안의 카테고리 고르기`}
                      className="flex w-7 shrink-0 items-center justify-center rounded-r-2xl text-nl-muted active:scale-95"
                    >
                      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[12px] text-nl-muted">
              카드를 누르면 그 분야 전체, ›를 누르면 안의 카테고리를 하나씩 고를 수 있어요.
            </p>
          </>
        )}

        <div className="mt-auto pt-7">
          {instant ? (
            group && (
              <button
                type="button"
                onClick={() => setInside(null)}
                className="mb-2.5 h-12 w-full rounded-2xl bg-nl-card text-[15px] font-bold text-nl-muted ring-1 ring-nl-line"
              >
                뒤로가기
              </button>
            )
          ) : (
          <div className="flex gap-2">
            {/* 분야 안(2단계)에서는 [초기화] 대신 [뒤로가기] */}
            <button
              type="button"
              onClick={() => {
                if (group) {
                  setInside(null);
                  return;
                }
                // 초기화는 고른 것만 비우고 판은 그대로 (닫기는 [닫기] 버튼으로, 12/16)
                setPicked([]);
                onApply([]);
                setAppliedKey(null); // 초기화하면 버튼은 다시 [적용하기]
              }}
              className="h-12 flex-1 rounded-2xl bg-nl-card text-[15px] font-bold text-nl-muted ring-1 ring-nl-line"
            >
              {group ? '뒤로가기' : '초기화'}
            </button>
            <button
              type="button"
              onClick={() => {
                // 적용만 하고 판은 그대로 (닫기는 [닫기] 버튼으로만, 12/16)
                onApply(picked);
                setAppliedKey(pickedKey);
              }}
              className={`h-12 flex-[2] rounded-2xl text-[15px] font-bold text-white transition-colors ${
                applied ? 'bg-[var(--nl-day)]' : 'bg-[#2AABEE]'
              }`}
            >
              {applied ? '적용완료 ✓' : '적용하기'}
            </button>
          </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${instant ? '' : 'mt-2.5 '}h-12 w-full rounded-2xl bg-nl-card text-[15px] font-bold text-nl-text ring-1 ring-nl-line active:scale-[0.99]`}
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}

/** 고른 칸만 색이 들어오고, 안 고른 칸은 회색 테두리만 (12/16) */
function cardStyle(on: boolean, color: string, glow = false): CSSProperties {
  if (!on) return { boxShadow: 'inset 0 0 0 1.5px var(--nl-line)', background: 'var(--nl-card)' };
  return {
    boxShadow: `inset 0 0 0 2.5px ${color}${glow ? `, 0 0 16px ${color}66` : ''}`,
    background: `${color}26`,
  };
}
