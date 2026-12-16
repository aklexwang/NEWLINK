import { useEffect, useState } from "react";
import { CloseLabel } from "./CloseLabel";
import type { FeedPrefs } from "../api/stats";
import { FEED_GROUPS, FEED_GROUP_COLORS } from "../utils/feedGroups";

/** 홈 피드 필터: 보고 싶은 카테고리만 고르고, 최근 며칠 글만 볼지 고른다 */
import { getRankingCategories } from "../api/ranking";
import { buildCategoryGroups } from "./CategoryFilterDrawer";
import type { RankingCategoryItem } from "../types/ranking";

// 카테고리 화면과 같은 목록 (서버 카테고리, 12/16) — 한 번 받아 두고 같이 쓴다
let cachedCats: RankingCategoryItem[] | null = null;

export function FeedFilterSheet({
  open,
  value,
  onClose,
  onSave,
}: {
  open: boolean;
  value: FeedPrefs;
  onClose: () => void;
  onSave: (
    prefs: FeedPrefs,
    opts?: { keepOpen?: boolean },
  ) => void | Promise<void>;
}) {
  // 고른 카테고리 (12/16: 큰 분류 대신 카테고리를 하나씩 고른다)
  const [cats, setCats] = useState<string[]>(value.categories);
  const [serverCats, setServerCats] = useState<RankingCategoryItem[] | null>(cachedCats);
  useEffect(() => {
    if (!open || cachedCats) return;
    getRankingCategories()
      .then((list) => {
        cachedCats = list;
        setServerCats(list);
      })
      .catch(() => undefined);
  }, [open]);
  // 서버 목록을 아직 못 받았으면 기본 분야 목록으로
  const groups = serverCats
    ? buildCategoryGroups(serverCats)
    : FEED_GROUPS.map((g) => ({ id: g.id, categories: g.categories }));
  const ROWS = Math.max(1, Math.ceil(groups.reduce((n, g) => n + g.categories.length, 0) / 3));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // [적용하기]를 누른 그대로면 "적용완료" (다시 바꾸면 다시 "적용하기")
  const currentKey = [...cats].sort().join("|");
  const [appliedKey, setAppliedKey] = useState<string | null>(null);
  const applied = appliedKey === currentKey;

  useEffect(() => {
    if (!open) return;
    setCats(value.categories);
  }, [open, value]);

  // 안내 문구는 창을 새로 열 때만 지운다 (저장하면 value 가 바뀌어 위 effect 가 다시 돌기 때문)
  useEffect(() => {
    if (open) setNotice(null);
  }, [open]);

  if (!open) return null;
  const toggle = (name: string) =>
    setCats((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name],
    );

  return (
    // 오른쪽에서 왼쪽으로 펼쳐지는 판 (12/14). 바깥(왼쪽 어두운 곳)을 누르면 닫힘
    <div
      className="nl-drawer-fade fixed inset-0 z-[80] flex justify-end bg-black/60"
      onClick={onClose}
    >
      <div
        className="nl-drawer-in flex h-[100dvh] w-[86%] max-w-[420px] flex-col overflow-hidden rounded-l-[24px] bg-nl-bg px-5 pb-[calc(var(--nl-sab,0px)+20px)] pt-[calc(var(--nl-safe-top,0px)+18px)] ring-1 ring-nl-line"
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
          <button
            type="button"
            onClick={() => setCats([])}
            className={`ml-2 shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[12px] font-semibold ${cats.length === 0 ? "bg-[var(--nl-day)] text-white" : "bg-nl-card text-nl-muted ring-1 ring-nl-line"}`}
          >
            전체 보기
          </button>
        </div>
        {/* 12/16: 모든 카테고리를 한 줄에 3개씩 (분야끼리 모아서), 고른 칸만 그 분야 색 */}
        {/* 12/16: 폰 높이에 맞춰 칸 높이 자동 → 한 화면에 다 (넘치면 이 부분만 스크롤) */}
        <div className="mt-3 min-h-0 flex-1 overflow-y-auto">
          <div className="grid grid-cols-3 gap-2">
            {groups.flatMap((g) =>
              g.categories.map((name) => {
                const on = cats.includes(name);
                const color = FEED_GROUP_COLORS[g.id] ?? FEED_GROUP_COLORS.etc;
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => toggle(name)}
                    aria-pressed={on}
                    className="flex items-center justify-center rounded-2xl px-1.5 text-center text-[13px] font-semibold transition"
                    style={{
                      height: `clamp(32px, calc((100dvh - var(--nl-safe-top, 0px) - var(--nl-sab, 0px) - 270px) / ${ROWS} - 8px), 44px)`,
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

        {/* 12/16: 날짜 줄은 뺐다 (항상 전체 기간). 버튼은 늘 화면 아래에 */}
        <div className="shrink-0 pt-4">
          {notice && (
            <p className="rounded-xl bg-[var(--nl-day)]/15 px-4 py-2.5 text-center text-[14px] font-semibold text-nl-text">
              ✓ {notice}
            </p>
          )}
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setCats([]);
                setSaving(true);
                try {
                  await onSave({ categories: [], days: 0 }, { keepOpen: true });
                  // 초기화만 하고 판은 그대로 (닫기는 [닫기] 버튼으로, 12/16)
                  setNotice("필터를 초기화했어요");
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
                  await onSave(
                    { categories: cats, days: 0 },
                    { keepOpen: true },
                  );
                  setAppliedKey(currentKey);
                  setNotice(null);
                } finally {
                  setSaving(false);
                }
              }}
              className={`h-12 flex-[2] rounded-2xl text-[15px] font-bold text-white transition-colors disabled:opacity-60 ${
                applied ? "bg-[var(--nl-day)]/70" : "bg-[var(--nl-day)]"
              }`}
            >
              {saving ? "저장 중…" : applied ? "적용완료 ✓" : "적용하기"}
            </button>
          </div>
          {/* [초기화][적용하기] 아래 닫기 */}
          <button
            type="button"
            onClick={onClose}
            className="mt-2.5 h-12 w-full shrink-0 rounded-2xl bg-nl-card text-[15px] font-bold text-nl-text ring-1 ring-nl-line active:scale-[0.99]"
          >
            <CloseLabel />
          </button>
        </div>
      </div>
    </div>
  );
}
