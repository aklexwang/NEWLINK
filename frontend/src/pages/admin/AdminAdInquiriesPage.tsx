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

  return (
    <div className="flex-1 space-y-5 overflow-y-auto p-6">
      <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
        <p className="text-lg font-bold text-foreground">🤝 제휴문의</p>
        <p className="mt-1 text-sm text-subtle">
          회원이 제휴문의 배너나 내정보의 [제휴문의]로 앱 안에서 남긴 문의예요. 연락하면서 처리 상태를 바꾸고 메모를 남겨 두세요.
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
              className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${filter === s.id ? 'bg-primary text-white' : s.tone}`}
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
        <div className="overflow-hidden rounded-2xl bg-card shadow-[var(--hz-shadow)]">
          {shown.map((r) => {
            const st = statusOf(r.status);
            const link = tmeOf(r.contact) ?? (r.username ? `https://t.me/${r.username}` : null);
            const open = openId === r.id;
            return (
              <div key={r.id} className="border-b border-border last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    setOpenId(open ? null : r.id);
                    setMemo(r.adminMemo ?? '');
                    setDeleting(null);
                  }}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 text-left hover:bg-muted/50"
                >
                  <span className={`w-[72px] shrink-0 rounded-full px-2 py-0.5 text-center text-xs font-bold ${st.tone}`}>{st.label}</span>
                  <span className="min-w-[140px] font-semibold text-foreground">
                    {r.displayName ?? '이름 없음'}
                    <span className="ml-1.5 text-sm font-normal text-subtle">{r.username ? `@${r.username}` : `ID ${r.telegramId}`}</span>
                  </span>
                  <span className="flex flex-1 flex-wrap gap-1">
                    {r.products.map((p) => (
                      <span key={p} className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800">
                        {p}
                      </span>
                    ))}
                  </span>
                  <span className="text-sm text-subtle">{when(r.createdAt)}</span>
                  {r.adminMemo && <span className="text-xs text-subtle">📝</span>}
                </button>
                {open && (
                  <div className="space-y-4 bg-muted/30 px-5 pb-5 pt-1">
                    <p className="whitespace-pre-line break-words rounded-xl bg-card p-4 text-[15px] text-foreground ring-1 ring-border">{r.message}</p>
                    <div className="grid gap-1 text-sm sm:grid-cols-2">
                      <p>
                        <span className="text-subtle">연락처 </span>
                        {link ? (
                          <a href={link} target="_blank" rel="noreferrer" className="font-semibold text-primary underline">
                            {r.contact}
                          </a>
                        ) : (
                          <span className="font-semibold">{r.contact}</span>
                        )}
                      </p>
                      <p>
                        <span className="text-subtle">텔레그램 ID </span>
                        <span className="font-semibold">{r.telegramId}</span>
                      </p>
                      {r.channelLink && (
                        <p className="break-all sm:col-span-2">
                          <span className="text-subtle">제휴할 곳 </span>
                          {linkOf(r.channelLink) ? (
                            <a href={linkOf(r.channelLink) ?? undefined} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary underline">
                              {r.channelLink}
                            </a>
                          ) : (
                            <span className="font-semibold">{r.channelLink}</span>
                          )}
                        </p>
                      )}
                    </div>
                    <div>
                      <p className="mb-2 text-sm font-semibold text-foreground">처리 상태</p>
                      <div className="flex flex-wrap gap-2">
                        {AD_INQUIRY_STATUSES.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => void setStatus(r, s.id)}
                            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ${
                              r.status === s.id ? 'bg-primary text-white' : 'bg-card text-foreground ring-1 ring-border'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <p className="mb-2 text-sm font-semibold text-foreground">관리자 메모</p>
                      <textarea
                        value={memo}
                        onChange={(e) => setMemo(e.target.value)}
                        rows={3}
                        maxLength={1000}
                        placeholder="예: 12/14 통화, 홈 배너 1개월 견적 보냄"
                        className="w-full rounded-xl bg-background px-3.5 py-2.5 text-[15px] text-foreground ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50"
                      />
                      <div className="mt-2 flex items-center gap-2">
                        <button type="button" onClick={() => void saveMemo(r)} className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white">
                          메모 저장
                        </button>
                        {savedId === r.id && <span className="text-sm text-emerald-600">저장했어요</span>}
                        <span className="flex-1" />
                        <button
                          type="button"
                          onClick={() => void remove(r.id)}
                          className="h-10 rounded-xl px-4 text-sm font-semibold text-destructive hover:bg-destructive/10"
                        >
                          {deleting === r.id ? '한 번 더 누르면 삭제' : '삭제'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
