import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AD_INQUIRY_STATUSES,
  deleteAdminAdInquiry,
  getAdminAdInquiries,
  updateAdminAdInquiry,
  type AdInquiryStatus,
  type AdminAdInquiry,
} from '../../api/ads';
import { adminApiErrorMessage } from '../../utils/adminApiError';

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('ko-KR', { year: '2-digit', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function tmeOf(contact: string): string | null {
  const m = contact.trim().match(/^@?([A-Za-z][A-Za-z0-9_]{3,31})$/);
  return m ? `https://t.me/${m[1]}` : null;
}

/** 제휴할 곳: t.me·@아이디·웹사이트 주소를 열 수 있는 주소로 (http/https 만) */
function linkOf(raw: string | null): string | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  const at = v.match(/^@([A-Za-z][A-Za-z0-9_]{3,31})$/);
  if (at) return `https://t.me/${at[1]}`;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

const statusOf = (id: string) => AD_INQUIRY_STATUSES.find((s) => s.id === id) ?? AD_INQUIRY_STATUSES[0];

/** 어드민 > 제휴문의: 회원이 앱 안에서 남긴 제휴문의 목록과 처리 상태 */
export function AdminAdInquiriesPage() {
  const [rows, setRows] = useState<AdminAdInquiry[] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | AdInquiryStatus>('all');
  const [openId, setOpenId] = useState<string | null>(null);
  const [memo, setMemo] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await getAdminAdInquiries());
      setError('');
    } catch (e) {
      setError(adminApiErrorMessage(e, '제휴문의를 불러오지 못했어요.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  const shown = (rows ?? []).filter((r) => filter === 'all' || r.status === filter);

  const setStatus = async (row: AdminAdInquiry, status: AdInquiryStatus) => {
    try {
      await updateAdminAdInquiry(row.id, { status });
      setRows((prev) => prev?.map((r) => (r.id === row.id ? { ...r, status } : r)) ?? prev);
    } catch (e) {
      setError(adminApiErrorMessage(e, '상태를 바꾸지 못했어요.'));
    }
  };

  const saveMemo = async (row: AdminAdInquiry) => {
    try {
      await updateAdminAdInquiry(row.id, { memo });
      setRows((prev) => prev?.map((r) => (r.id === row.id ? { ...r, adminMemo: memo.trim() || null } : r)) ?? prev);
      setSavedId(row.id);
      setTimeout(() => setSavedId(null), 1500);
    } catch (e) {
      setError(adminApiErrorMessage(e, '메모를 저장하지 못했어요.'));
    }
  };

  const remove = async (id: string) => {
    if (deleting !== id) {
      setDeleting(id);
      return;
    }
    try {
      await deleteAdminAdInquiry(id);
      setDeleting(null);
      await load();
    } catch (e) {
      setError(adminApiErrorMessage(e, '지우지 못했어요.'));
    }
  };

  const pick = (r: AdminAdInquiry) => {
    setOpenId(r.id);
    setMemo(r.adminMemo ?? '');
    setDeleting(null);
  };
  const selected = shown.find((r) => r.id === openId) ?? null;

  /** 표 날짜: 12/16 13:54 */
  const shortWhen = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
  };

  // 12/16 사장님 선택 C안: 왼쪽 표(한눈에 여러 건) + 줄을 누르면 오른쪽 상세
  return (
    <div className="flex-1 space-y-4 overflow-y-auto p-6">
      <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
        <p className="text-lg font-bold text-foreground">🤝 제휴문의</p>
        <p className="mt-1 text-sm text-subtle">
          회원이 앱 안에서 남긴 제휴문의예요. 줄을 누르면 오른쪽에 상세가 열려요. 새 문의는 @Kplay33 텔레그램으로도 알림이 가요.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${filter === 'all' ? 'bg-primary text-white' : 'bg-muted text-foreground'}`}
          >
            전체 {rows?.length ?? 0}
          </button>
          {AD_INQUIRY_STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setFilter(s.id)}
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${filter === s.id ? 'bg-primary text-white' : 'bg-muted text-foreground'}`}
            >
              {s.label} {counts[s.id] ?? 0}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {rows === null ? (
        <p className="text-sm text-subtle">불러오는 중…</p>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-center text-sm text-subtle shadow-[var(--hz-shadow)]">
          {rows.length === 0 ? '아직 들어온 제휴문의가 없어요.' : '이 상태의 문의가 없어요.'}
        </p>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* 왼쪽: 표 */}
          <div className="overflow-hidden rounded-2xl bg-card shadow-[var(--hz-shadow)]">
            <table className="w-full table-fixed text-sm">
              <thead>
                <tr className="text-left text-xs text-subtle">
                  <th className="w-[88px] px-4 py-3 font-medium">상태</th>
                  <th className="px-2 py-3 font-medium">회원 · 종류 · 내용</th>
                  <th className="w-[92px] px-4 py-3 text-right font-medium">접수</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const st = statusOf(r.status);
                  const on = selected?.id === r.id;
                  return (
                    <tr
                      key={r.id}
                      onClick={() => pick(r)}
                      className={`cursor-pointer border-t border-border transition-colors ${
                        on ? 'bg-primary/[0.07] shadow-[inset_3px_0_0_var(--color-primary)]' : 'hover:bg-muted/50'
                      }`}
                    >
                      <td className="px-4 py-3 align-top">
                        <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${st.tone}`}>{st.label}</span>
                      </td>
                      <td className="px-2 py-3">
                        <p className="truncate font-semibold text-foreground">
                          {r.displayName ?? '이름 없음'}
                          <span className="ml-1.5 font-normal text-subtle">{r.username ? `@${r.username}` : `ID ${r.telegramId}`}</span>
                          {r.adminMemo && <span className="ml-1.5 text-xs">📝</span>}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-subtle">
                          {r.products.join(', ')} · {r.message}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right align-top text-xs text-subtle">{shortWhen(r.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 오른쪽: 상세 */}
          <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)] lg:sticky lg:top-4">
            {!selected ? (
              <p className="py-10 text-center text-sm text-subtle">왼쪽에서 문의를 고르세요.</p>
            ) : (
              (() => {
                const r = selected;
                const contactLink = tmeOf(r.contact) ?? null;
                const placeLink = linkOf(r.channelLink);
                return (
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-base font-bold text-foreground">{r.displayName ?? '이름 없음'}</p>
                        {r.username && (
                          <a href={`https://t.me/${r.username}`} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">
                            @{r.username}
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => setOpenId(null)}
                          aria-label="상세 닫기"
                          className="ml-auto flex h-8 w-8 items-center justify-center rounded-lg text-subtle hover:bg-muted"
                        >
                          ✕
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs text-subtle">
                        {when(r.createdAt)} 접수 · 텔레그램 ID {r.telegramId}
                      </p>
                    </div>

                    <p className="whitespace-pre-line break-words rounded-xl bg-muted/60 px-4 py-3 text-[15px] text-foreground">{r.message}</p>

                    <dl className="grid grid-cols-[80px_minmax(0,1fr)] gap-y-2 text-sm">
                      <dt className="text-subtle">종류</dt>
                      <dd className="text-foreground">{r.products.join(', ')}</dd>
                      <dt className="text-subtle">연락처</dt>
                      <dd className="break-all">
                        {contactLink ? (
                          <a href={contactLink} target="_blank" rel="noreferrer" className="font-semibold text-primary hover:underline">
                            {r.contact} ↗
                          </a>
                        ) : (
                          <span className="font-semibold text-foreground">{r.contact}</span>
                        )}
                      </dd>
                      {r.channelLink && (
                        <>
                          <dt className="text-subtle">제휴할 곳</dt>
                          <dd className="break-all">
                            {placeLink ? (
                              <a href={placeLink} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                                {r.channelLink} ↗
                              </a>
                            ) : (
                              <span className="font-semibold text-foreground">{r.channelLink}</span>
                            )}
                          </dd>
                        </>
                      )}
                    </dl>

                    <div>
                      <p className="mb-2 text-xs font-semibold text-subtle">처리 상태</p>
                      <div className="flex flex-wrap gap-1.5">
                        {AD_INQUIRY_STATUSES.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => void setStatus(r, s.id)}
                            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                              r.status === s.id ? 'bg-primary text-white' : 'bg-card text-foreground ring-1 ring-border hover:bg-muted'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold text-subtle">관리자 메모</p>
                      <textarea
                        value={memo}
                        onChange={(e) => setMemo(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        placeholder="예: 12/16 통화, 홈 배너 1개월 견적 보냄"
                        className="w-full rounded-xl bg-background px-3.5 py-2.5 text-sm text-foreground ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50"
                      />
                      <div className="mt-2 flex items-center gap-2">
                        <button type="button" onClick={() => void saveMemo(r)} className="h-9 rounded-lg bg-primary px-4 text-sm font-semibold text-white">
                          메모 저장
                        </button>
                        {savedId === r.id && <span className="text-sm text-emerald-600">저장했어요</span>}
                        <span className="flex-1" />
                        <button
                          type="button"
                          onClick={() => void remove(r.id)}
                          className="h-9 rounded-lg px-3 text-sm font-semibold text-destructive hover:bg-destructive/10"
                        >
                          {deleting === r.id ? '한 번 더 누르면 삭제' : '삭제'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}
    </div>
  );
}
