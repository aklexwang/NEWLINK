import { useEffect, useMemo, useRef, useState } from "react";
import { CloseLabel } from "./CloseLabel";
import type { RankingCategoryItem } from "../types/ranking";
import { FEED_GROUP_COLORS, FEED_GROUPS } from "../utils/feedGroups";

type Group = { id: string; categories: string[] };

/**
 * 카테고리 골라보기 (오른쪽에서 펼쳐지는 판).
 * 12/16 사장님 선택 A안: 큰 분류 대신 모든 카테고리를 한 줄에 3개씩 (분야끼리 모아서),
 * 이름만, 고른 칸만 그 분야 색. 홈 골라보기·카테고리·즐겨찾기 모두 같은 모양.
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
  const pickedKey = [...picked].sort().join("|");
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const applied = appliedKey === pickedKey;

  // 판을 열 때만 지금 값으로 맞춘다
  useEffect(() => {
    if (open) {
      setPicked(value);
      setAppliedKey(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 서버에 있는 카테고리만. 큰 분류에 안 들어간 카테고리는 맨 끝에 (그 밖의 분류 색)
  const groups = useMemo<Group[]>(() => buildCategoryGroups(categories), [categories]);

  // 즉시 적용(즐겨찾기): 고를 때마다 바로 바깥 목록에 반영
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

  if (!open) return null;

  const set = new Set(picked);
  const rows = Math.max(
    1,
    Math.ceil(groups.reduce((n, g) => n + g.categories.length, 0) / 3),
  );
  const toggle = (name: string) =>
    setPicked((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name],
    );

  return (
    <div
      className="nl-drawer-fade fixed inset-0 z-[80] flex justify-end bg-black/60"
      onClick={onClose}
    >
      <div
        className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[420px] flex-col overflow-hidden rounded-l-[24px] bg-nl-bg px-5 pb-[calc(var(--nl-sab,0px)+20px)] pt-[calc(var(--nl-safe-top,0px)+18px)] ring-1 ring-nl-line"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[18px] font-bold text-nl-text">
            {instant ? "즐겨찾은 카테고리" : "카테고리 골라보기"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-9 w-9 items-center justify-center rounded-full text-nl-muted active:scale-95"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between">
          <p className="min-w-0 whitespace-nowrap text-[clamp(12px,3.4vw,15px)] font-bold tracking-tight text-nl-text">
            보고 싶은 카테고리를 선택하세요
          </p>
          {!instant && (
            <button
              type="button"
              onClick={() => setPicked([])}
              className={`ml-2 shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold ${picked.length === 0 ? "bg-[var(--nl-day)] text-white" : "bg-nl-card text-nl-muted ring-1 ring-nl-line"}`}
            >
              전체 보기
            </button>
          )}
        </div>
        {/* 12/16: 폰 높이에 맞춰 칸 높이를 줄였다 늘였다 → 한 화면에 다 들어오게 (넘치면 이 부분만 스크롤) */}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <div className="grid grid-cols-3 gap-2">
            {groups.flatMap((g) =>
              g.categories.map((name) => {
                const on = set.has(name);
                const color = FEED_GROUP_COLORS[g.id] ?? FEED_GROUP_COLORS.etc;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggle(name)}
                    aria-pressed={on}
                    className="flex items-center justify-center rounded-2xl px-1.5 text-center text-[13px] font-semibold transition"
                    style={{
                      height: `clamp(32px, calc((100dvh - var(--nl-safe-top, 0px) - var(--nl-sab, 0px) - 270px) / ${rows} - 8px), 44px)`,
                      boxShadow: on
                        ? `inset 0 0 0 2px ${color}`
                        : "inset 0 0 0 1.5px var(--nl-line)",
                      background: on ? `${color}26` : "var(--nl-card)",
                      color: on ? color : undefined,
                    }}
                  >
                    <span className={`truncate ${on ? "" : "text-nl-text/85"}`}>
                      {name}
                    </span>
                  </button>
                );
              }),
            )}
          </div>
        </div>

        <div className="shrink-0 pt-4">
          {!instant && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  // 초기화는 고른 것만 비우고 판은 그대로 (닫기는 [닫기] 버튼으로)
                  setPicked([]);
                  onApply([]);
                  setAppliedKey(null);
                }}
                className="h-12 flex-1 rounded-2xl bg-nl-card text-[15px] font-bold text-nl-muted ring-1 ring-nl-line"
              >
                초기화
              </button>
              <button
                type="button"
                onClick={() => {
                  // 적용만 하고 판은 그대로 (닫기는 [닫기] 버튼으로만)
                  onApply(picked);
                  setAppliedKey(pickedKey);
                }}
                className={`h-12 flex-[2] rounded-2xl text-[15px] font-bold text-white transition-colors ${
                  applied ? "bg-[var(--nl-day)]/70" : "bg-[var(--nl-day)]"
                }`}
              >
                {applied ? "적용완료 ✓" : "적용하기"}
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className={`${instant ? "" : "mt-2.5 "}h-12 w-full rounded-2xl bg-nl-card text-[15px] font-bold text-nl-text ring-1 ring-nl-line active:scale-[0.99]`}
          >
            <CloseLabel />
          </button>
        </div>
      </div>
    </div>
  );
}

/** 서버 카테고리 → 분야 순서로 묶기 (홈·카테고리·즐겨찾기 골라보기가 같은 목록을 쓰게, 12/16) */
export function buildCategoryGroups(categories: RankingCategoryItem[]): Group[] {
  const real = categories.filter((c) => c.id !== 'all' && c.name !== '전체');
  const names = new Set(real.map((c) => c.name));
  const base = FEED_GROUPS.map((g) => ({ id: g.id, categories: g.categories.filter((c) => names.has(c)) })).filter(
    (g) => g.categories.length > 0,
  );
  const used = new Set(base.flatMap((g) => g.categories));
  const rest = real.map((c) => c.name).filter((n) => !used.has(n));
  return rest.length ? [...base, { id: 'etc', categories: rest }] : base;
}
