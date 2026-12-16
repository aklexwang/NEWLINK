import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CloseLabel } from './CloseLabel';
import type { RankingCategoryItem } from '../types/ranking';
import { CategoryIcon } from './CategoryIcon';
import { ChristmasSnow, isChristmasSeason } from './ChristmasLights';

interface RankingCategoryPickerProps {
  categories: RankingCategoryItem[];
  selected: string;
  onSelect: (id: string) => void;
}

export function RankingCategoryPicker({
  categories,
  selected,
  onSelect,
}: RankingCategoryPickerProps) {
  const [open, setOpen] = useState(false);
  // 목록 높이: 화면 아래 메뉴(약 80px)에 가리지 않게, 상자 아래부터 남은 높이만큼 (광고가 위에 있어도 끝까지 스크롤)
  const boxRef = useRef<HTMLDivElement>(null);
  const [panelMax, setPanelMax] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!open) return;
    const fit = () => {
      const rect = boxRef.current?.getBoundingClientRect();
      if (!rect) return;
      const nav = document.querySelector('[data-bottom-nav]')?.getBoundingClientRect().height ?? 80;
      setPanelMax(Math.max(200, Math.min(520, window.innerHeight - rect.bottom - nav - 12)));
    };
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('scroll', fit, { passive: true });
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener('scroll', fit);
    };
  }, [open]);
  const xmas = isChristmasSeason();
  // 카테고리 색: 보라색 #8774E0 고정 (요일 따라 바뀌지 않음)
  const day = { main: '#8774e0', light: '#a99cec', text: '#ffffff' };
  const [query, setQuery] = useState('');

  const selectedCategory =
    categories.find((category) => category.id === selected) ?? categories[0];

  // 방이 있는 카테고리만, 방 많은 순 (전체는 맨 앞, 지금 고른 건 0개여도 보이게)
  const ordered = useMemo(() => {
    const all = categories.filter((c) => c.id === 'all');
    const rest = categories
      .filter((c) => c.id !== 'all' && (c.count > 0 || c.id === selected))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
    return [...all, ...rest];
  }, [categories, selected]);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return ordered;
    return ordered.filter((category) => category.name.toLowerCase().includes(keyword));
  }, [ordered, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const handleSelect = (id: string) => {
    onSelect(id);
    close();
  };

  if (!selectedCategory) return null;

  return (
    <div ref={boxRef} className="relative z-30 bg-tg-bg px-4 py-3">
      {/* 지금 보는 카테고리 한 줄 + 오른쪽 [카테고리 바꾸기]로 목록 열기 */}
      {/* 테두리: 보라색 #8774E0 */}
      <div
        className="day-ring rounded-2xl p-[2px]"
        style={{ '--day-a': day.main, '--day-b': day.light } as React.CSSProperties}
      >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className={`flex h-[52px] w-full items-center gap-2.5 px-3.5 text-left active:scale-[0.99] ${
          'relative overflow-hidden rounded-[14px] bg-nl-elev'
        }`}
      >
        {xmas && <ChristmasSnow />}
        <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-nl-elev">
          <CategoryIcon emoji={selectedCategory.emoji} iconUrl={selectedCategory.iconUrl} size="sm" />
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="relative block truncate text-[17px] leading-tight font-bold text-tg-text">
            {selectedCategory.name}
          </span>
        </span>
        <span
          className="relative flex shrink-0 items-center gap-1 rounded-full px-3.5 py-1.5 text-[13px] font-bold"
          style={{ background: day.main, color: day.text, boxShadow: `0 0 12px ${day.main}66` }}
        >
          카테고리
          <svg viewBox="0 0 24 24" className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>
      </div>

      {open && (
        <>
          <button
            type="button"
            aria-label="닫기"
            className="fixed inset-0 z-40 bg-black/25"
            onClick={close}
          />
          <div style={panelMax ? { maxHeight: panelMax } : undefined}
            className="absolute inset-x-3 top-[calc(100%-6px)] z-50 flex max-h-[min(70dvh,520px)] flex-col overflow-hidden rounded-2xl bg-nl-bg shadow-2xl animate-[dropdown-down_0.2s_ease-out]">

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-none px-4 py-3">
              {filtered.length === 0 ? (
                <p className="py-8 text-center text-sm text-tg-hint">검색 결과가 없습니다.</p>
              ) : (
                <div className="grid grid-cols-3 gap-2.5">
                  {filtered.map((category) => {
                    const active = category.id === selected;
                    return (
                      <button
                        key={category.id}
                        type="button"
                        onClick={() => handleSelect(category.id)}
                        className={`aspect-square rounded-[22px] text-center transition active:scale-[0.97] ${
                          active
                            ? 'day-ring p-[2px]'
                            : 'bg-gradient-to-b from-[var(--nl-line)] via-[var(--nl-line)] to-transparent p-px'
                        }`}
                        style={
                          active ? ({ '--day-a': day.main, '--day-b': day.light } as React.CSSProperties) : undefined
                        }
                      >
                        <span
                          className={`relative flex h-full flex-col items-center justify-center gap-2 overflow-hidden px-2 ${
                            active
                              ? 'rounded-[20px] bg-nl-elev'
                              : 'rounded-[21px] bg-tg-secondary'
                          }`}
                        >
                          {active && xmas && <ChristmasSnow variant="tile" />}
                          <span className="relative">
                            <CategoryIcon emoji={category.emoji} iconUrl={category.iconUrl} size="xl" />
                          </span>
                          <span className="relative block w-full min-w-0">
                            <span
                              className={`block truncate text-xs font-semibold ${active ? '' : 'text-tg-text'}`}
                              style={active ? { color: day.main } : undefined}
                            >
                              {category.name}
                            </span>
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
              {/* 맨 아래 가운데 [닫기] */}
              <div className="flex justify-center pt-4 pb-1">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center gap-1.5 rounded-full px-6 py-2.5 text-[14px] font-bold active:scale-95"
                  style={{ background: day.main, color: day.text, boxShadow: `0 0 12px ${day.main}66` }}
                >
                  <CloseLabel />
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                    <path d="m6 15 6-6 6 6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
