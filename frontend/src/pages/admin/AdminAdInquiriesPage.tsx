import { useCallback, useEffect, useState } from 'react';
import {
  deleteAdminAdInquiry,
  getAdminAdInquiries,
  setAdminAdInquiryStatus,
  type AdminAdInquiry,
} from '../../api/ads';
import { adminApiErrorMessage } from '../../utils/adminApiError';

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function tmeOf(contact: string): string | null {
  const m = contact.trim().match(/^@?([A-Za-z][A-Za-z0-9_]{3,31})$/);
  return m ? `https://t.me/${m[1]}` : null;
}

/** 어드민 > 광고 관리 > 광고문의: 회원이 앱 안에서 남긴 문의 */
export function AdminAdInquiriesPage() {
  const [rows, setRows] = useState<AdminAdInquiry[] | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await getAdminAdInquiries());
      setError('');
    } catch (e) {
      setError(adminApiErrorMessage(e, '문의를 불러오지 못했어요.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleDone = async (row: AdminAdInquiry) => {
    try {
      await setAdminAdInquiryStatus(row.id, row.status === 'done' ? 'new' : 'done');
      await load();
    } catch (e) {
      setError(adminApiErrorMessage(e, '바꾸지 못했어요.'));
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

  const newCount = rows?.filter((r) => r.status !== 'done').length ?? 0;

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
        <p className="text-base font-bold text-foreground">
          광고문의 <span className="ml-1 text-primary">새 문의 {newCount}건</span>
        </p>
        <p className="mt-1 text-sm text-subtle">
          회원이 광고문의 배너(@Kplay33 연결)를 눌러 앱 안에서 남긴 문의예요. 연락한 뒤 [처리 완료]로 표시해 두세요.
        </p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {rows === null ? (
        <p className="text-sm text-subtle">불러오는 중…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-center text-sm text-subtle shadow-[var(--hz-shadow)]">아직 들어온 광고문의가 없어요.</p>
      ) : (
        rows.map((r) => {
          const link = tmeOf(r.contact);
          return (
            <div
              key={r.id}
              className={`rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)] ${r.status === 'done' ? 'opacity-60' : ''}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${
                    r.status === 'done' ? 'bg-muted text-subtle' : 'bg-sky-100 text-sky-800'
                  }`}
                >
                  {r.status === 'done' ? '처리 완료' : '새 문의'}
                </span>
                <span className="text-sm text-subtle">{when(r.createdAt)}</span>
                <span className="text-sm text-foreground">
                  {r.displayName ?? ''} {r.username ? `(@${r.username})` : `(ID ${r.telegramId})`}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {r.products.map((p) => (
                  <span key={p} className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                    {p}
                  </span>
                ))}
              </div>
              <p className="mt-3 whitespace-pre-line break-words text-[15px] text-foreground">{r.message}</p>
              <div className="mt-3 space-y-1 text-sm">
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
                {r.channelLink && (
                  <p className="break-all">
                    <span className="text-subtle">광고할 방 </span>
                    <span className="font-semibold">{r.channelLink}</span>
                  </p>
                )}
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" onClick={() => void toggleDone(r)} className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white">
                  {r.status === 'done' ? '새 문의로 되돌리기' : '처리 완료'}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(r.id)}
                  className="h-10 rounded-xl px-4 text-sm font-semibold text-destructive hover:bg-destructive/10"
                >
                  {deleting === r.id ? '한 번 더 누르면 삭제' : '삭제'}
                </button>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
