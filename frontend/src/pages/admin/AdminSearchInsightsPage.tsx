import { useCallback, useEffect, useState } from 'react';
import {
  createDiscoveryKeyword,
  getSearchInsights,
  type AnalyticsRange,
  type SearchInsightRow,
  type SearchInsights,
} from '../../api/admin';
import { getPostSearchInsights, type PostSearchInsights } from '../../api/admin';
import { adminApiErrorMessage } from '../../utils/adminApiError';

const RANGES: Array<{ id: AnalyticsRange; label: string }> = [
  { id: 'today', label: '오늘' },
  { id: '7d', label: '7일' },
  { id: '30d', label: '30일' },
];

function InsightTable({
  title,
  hint,
  rows,
  countOf,
  countLabel,
  action,
}: {
  title: string;
  hint: string;
  rows: SearchInsightRow[];
  countOf: (row: SearchInsightRow) => number;
  countLabel: string;
  action?: (row: SearchInsightRow) => React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-[20px] bg-card shadow-[var(--hz-shadow)]">
      <div className="border-b border-border px-4 py-3">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">데이터가 없습니다.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">검색어</th>
              <th className="px-4 py-2 text-right font-medium">{countLabel}</th>
              {action && <th className="px-4 py-2 font-medium" />}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.query} className="border-b border-border last:border-0">
                <td className="max-w-[260px] truncate px-4 py-2 text-foreground">{row.sample}</td>
                <td className="px-4 py-2 text-right tabular-nums text-subtle">
                  {countOf(row).toLocaleString('ko-KR')}
                </td>
                {action && <td className="px-4 py-2 text-right">{action(row)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export function AdminSearchInsightsPage() {
  const [range, setRange] = useState<AnalyticsRange>('today');
  const [data, setData] = useState<SearchInsights | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [addingQuery, setAddingQuery] = useState<string | null>(null);
  const [addedQueries, setAddedQueries] = useState<Set<string>>(new Set());

  const load = useCallback(async (nextRange: AnalyticsRange) => {
    try {
      setData(await getSearchInsights(nextRange));
      setMessage('');
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '검색 인사이트를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(range);
  }, [load, range]);

  const handleAddKeyword = async (row: SearchInsightRow) => {
    setAddingQuery(row.query);
    try {
      await createDiscoveryKeyword({ word: row.sample });
      setAddedQueries((prev) => new Set(prev).add(row.query));
      setMessage(`"${row.sample}" 을(를) 발견 키워드로 추가했습니다.`);
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '발견 키워드로 추가하지 못했습니다.'));
    } finally {
      setAddingQuery(null);
    }
  };

  return (
    <>
      <header className="px-4 pt-1 pb-4 md:px-7">
        <p className="mt-1 text-sm text-muted-foreground">
          회원이 확정한 검색만 집계합니다(입력 중 자동완성 제외, 관리자·봇 제외). 회원 ID·IP 는 저장하지 않습니다.
        </p>
      </header>

      <div className="flex-1 space-y-4 overflow-y-auto p-6">
        <div className="flex flex-wrap items-center gap-2">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setLoading(true);
                setRange(item.id);
              }}
              className={`rounded-full px-4 py-1.5 text-sm font-medium ring-1 ${
                range === item.id
                  ? 'bg-primary text-white ring-primary'
                  : 'bg-card text-subtle ring-border hover:bg-muted'
              }`}
            >
              {item.label}
            </button>
          ))}
          {data && (
            <span className="ml-2 text-xs text-muted-foreground">
              {data.from === data.to ? data.from : `${data.from} ~ ${data.to}`} (KST)
            </span>
          )}
        </div>

        {message && (
          <div className="rounded-xl bg-card px-4 py-3 text-sm text-foreground shadow-[var(--hz-shadow)]">
            {message}
          </div>
        )}

        {loading || !data ? (
          <div className="h-40 animate-pulse rounded-[20px] bg-card shadow-[var(--hz-shadow)]" />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                { label: '전체 검색', value: data.totals.searchCount },
                { label: '결과 0건', value: data.totals.zeroCount },
                { label: '금지어로 막힘', value: data.totals.blockedCount },
              ].map((card) => (
                <div key={card.label} className="rounded-[20px] bg-card p-4 shadow-[var(--hz-shadow)]">
                  <p className="text-xs text-muted-foreground">{card.label}</p>
                  <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                    {card.value.toLocaleString('ko-KR')}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid gap-4 xl:grid-cols-3">
              <InsightTable
                title="인기 검색어"
                hint="막힌 검색은 제외한 검색 횟수 순"
                rows={data.popular}
                countOf={(row) => row.searchCount - row.blockedCount}
                countLabel="횟수"
              />
              <InsightTable
                title="결과 0건 검색어"
                hint="찾는 사람은 있는데 채널이 없는 검색어"
                rows={data.zero}
                countOf={(row) => row.zeroCount}
                countLabel="0건 횟수"
                action={(row) =>
                  addedQueries.has(row.query) ? (
                    <span className="text-xs text-emerald-600">추가됨</span>
                  ) : (
                    <button
                      type="button"
                      disabled={addingQuery === row.query}
                      onClick={() => void handleAddKeyword(row)}
                      className="whitespace-nowrap rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary ring-1 ring-primary/20 hover:bg-primary/15 disabled:opacity-50"
                    >
                      {addingQuery === row.query ? '추가 중...' : '발견 키워드로 추가'}
                    </button>
                  )
                }
              />
              <InsightTable
                title="막힌 검색어"
                hint="금지어에 걸려 결과가 나가지 않은 검색어"
                rows={data.blocked}
                countOf={(row) => row.blockedCount}
                countLabel="막힌 횟수"
              />
            </div>
          </>
        )}
        <PostSearchInsightsSection />
      </div>
    </>
  );
}

/** 글 검색(방 안 글 속 이름·단어) 통계 */
function PostSearchInsightsSection() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<PostSearchInsights | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setError(false);
    getPostSearchInsights(days)
      .then(setData)
      .catch(() => setError(true));
  }, [days]);
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  return (
    <section className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-foreground">🔎 게시글 검색 (방 안 글에서 이름·단어 찾기)</h2>
          <p className="text-xs text-muted-foreground">로그인한 회원만 쓸 수 있어요 · 3글자 이상 · 누가 찾았는지는 남기지 않아요</p>
        </div>
        <div className="flex gap-1">
          {[1, 7, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${days === d ? 'bg-primary text-white' : 'bg-muted text-foreground'}`}
            >
              {d === 1 ? '오늘' : `${d}일`}
            </button>
          ))}
        </div>
      </div>
      {error && <p className="text-sm text-red-500">불러오지 못했어요.</p>}
      {data && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
            {[
              ['검색 수', `${data.total.toLocaleString('ko-KR')}회`],
              ['오늘', `${data.today.toLocaleString('ko-KR')}회`],
              ['결과 없음', `${data.zero.toLocaleString('ko-KR')}회`],
              ['평균 속도', `${(data.avgMs / 1000).toFixed(2)}초`],
              ['가장 느림', `${(data.maxMs / 1000).toFixed(2)}초`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-muted px-4 py-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-lg font-bold text-foreground">{value}</p>
              </div>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <p className="mb-2 text-sm font-semibold">많이 찾은 이름·단어</p>
              {data.top.length === 0 && <p className="text-xs text-muted-foreground">아직 없어요.</p>}
              {data.top.map((t) => (
                <div key={t.query} className="flex justify-between border-b border-border py-1.5 text-sm">
                  <span className="truncate">{t.query}</span>
                  <span className="shrink-0 text-muted-foreground">{t.count}회 · 결과 {t.avgResults}</span>
                </div>
              ))}
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">결과가 없던 검색</p>
              {data.zeroQueries.length === 0 && <p className="text-xs text-muted-foreground">아직 없어요.</p>}
              {data.zeroQueries.map((t) => (
                <div key={t.query} className="flex justify-between border-b border-border py-1.5 text-sm">
                  <span className="truncate">{t.query}</span>
                  <span className="shrink-0 text-muted-foreground">{t.count}회</span>
                </div>
              ))}
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold">최근 검색</p>
              {data.recent.length === 0 && <p className="text-xs text-muted-foreground">아직 없어요.</p>}
              {data.recent.map((r, i) => (
                <div key={i} className="flex justify-between border-b border-border py-1.5 text-sm">
                  <span className="truncate">{r.query}</span>
                  <span className="shrink-0 text-muted-foreground">
                    {fmt(r.at)} · {r.resultCount}건 · {(r.tookMs / 1000).toFixed(1)}초
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

