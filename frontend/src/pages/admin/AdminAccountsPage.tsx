import { useCallback, useEffect, useState } from 'react';
import {
  createAdminAccount,
  deleteAdminAccount,
  getAdminAccounts,
  updateAdminAccount,
  type AdminSubAccount,
} from '../../api/admin';
import { adminApiErrorMessage } from '../../utils/adminApiError';
import { isAdminOwner } from '../../utils/adminAccess';

const inputClass =
  'mt-1.5 w-full rounded-xl bg-background px-3.5 py-2.5 text-[15px] ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50';

function fmt(iso: string | null) {
  return iso
    ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-';
}

/** [관리자 계정]: 하위 어드민 만들기·끄기·비밀번호 바꾸기·지우기 (주 관리자만) */
export function AdminAccountsPage() {
  const [rows, setRows] = useState<AdminSubAccount[] | null>(null);
  const [error, setError] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [memo, setMemo] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(() => {
    getAdminAccounts()
      .then(setRows)
      .catch((e) => setError(adminApiErrorMessage(e, '불러오지 못했어요.')));
  }, []);
  useEffect(load, [load]);

  if (!isAdminOwner()) {
    return <p className="p-6 text-sm text-muted-foreground">주 관리자만 볼 수 있는 메뉴예요.</p>;
  }

  const create = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      await createAdminAccount({ username, password, memo });
      setMessage(`'${username.trim().toLowerCase()}' 계정을 만들었어요. 아이디·비밀번호를 그분께 전달해 주세요.`);
      setUsername('');
      setPassword('');
      setMemo('');
      load();
    } catch (e) {
      setError(adminApiErrorMessage(e, '만들지 못했어요.'));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (row: AdminSubAccount) => {
    await updateAdminAccount(row.id, { isActive: !row.isActive }).catch((e) =>
      setError(adminApiErrorMessage(e, '바꾸지 못했어요.')),
    );
    load();
  };

  const resetPassword = async (row: AdminSubAccount) => {
    const next = window.prompt(`'${row.username}' 의 새 비밀번호 (8자 이상)`);
    if (!next) return;
    try {
      await updateAdminAccount(row.id, { password: next });
      setMessage(`'${row.username}' 비밀번호를 바꿨어요.`);
    } catch (e) {
      setError(adminApiErrorMessage(e, '바꾸지 못했어요.'));
    }
  };

  const resetOtp = async (row: AdminSubAccount) => {
    if (!window.confirm(`'${row.username}' 의 OTP 를 지울까요? 다음 로그인 때 새 휴대폰으로 다시 등록해요.`)) return;
    try {
      await updateAdminAccount(row.id, { resetOtp: true });
      setMessage(`'${row.username}' OTP 를 초기화했어요.`);
      load();
    } catch (e) {
      setError(adminApiErrorMessage(e, '초기화하지 못했어요.'));
    }
  };

  const remove = async (row: AdminSubAccount) => {
    if (!window.confirm(`'${row.username}' 계정을 지울까요? 바로 로그인이 막혀요.`)) return;
    await deleteAdminAccount(row.id).catch((e) => setError(adminApiErrorMessage(e, '지우지 못했어요.')));
    load();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-bold">관리자 계정</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          하위 어드민은 어드민 메뉴를 모두 쓸 수 있어요. 단, <b>회원 IP 기록</b>, <b>관리자 계정</b>, <b>보안 설정</b>은
          보이지 않아요. 로그인은 같은 어드민 로그인 화면에서 하고, 처음 로그인하면 본인 휴대폰에 Google OTP 를 등록해야 해요.
        </p>
      </div>

      <div className="rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
        <p className="font-bold">새 하위 어드민 만들기</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <label className="block text-sm font-medium text-subtle">
            아이디 (영문·숫자 3자 이상)
            <input value={username} onChange={(e) => setUsername(e.target.value)} className={inputClass} autoComplete="off" />
          </label>
          <label className="block text-sm font-medium text-subtle">
            비밀번호 (8자 이상)
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={inputClass}
              autoComplete="new-password"
            />
          </label>
          <label className="block text-sm font-medium text-subtle">
            메모 (누구 계정인지)
            <input value={memo} maxLength={100} onChange={(e) => setMemo(e.target.value)} className={inputClass} />
          </label>
        </div>
        <button
          type="button"
          disabled={saving || !username.trim() || password.length < 8}
          onClick={() => void create()}
          className="mt-4 h-10 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-40"
        >
          {saving ? '만드는 중…' : '계정 만들기'}
        </button>
        {message && <p className="mt-3 text-sm font-medium text-emerald-600">{message}</p>}
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </div>

      <div className="overflow-x-auto rounded-2xl bg-card shadow-[var(--hz-shadow)]">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
            <tr className="text-left">
              <th className="px-4 py-3 font-medium">아이디</th>
              <th className="px-4 py-3 font-medium">메모</th>
              <th className="px-4 py-3 font-medium">상태</th>
              <th className="px-4 py-3 font-medium">OTP</th>
              <th className="px-4 py-3 font-medium">마지막 로그인</th>
              <th className="px-4 py-3 font-medium">만든 날</th>
              <th className="px-4 py-3 font-medium">관리</th>
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                  불러오는 중…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                  아직 하위 어드민이 없어요.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-4 py-3 font-mono font-bold">{r.username}</td>
                  <td className="px-4 py-3 text-subtle">{r.memo || '-'}</td>
                  <td className="px-4 py-3">
                    {r.isActive ? (
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-600">사용 중</span>
                    ) : (
                      <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold text-subtle">꺼짐</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {r.otpRegistered ? (
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-600">등록됨</span>
                    ) : (
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-600">
                        첫 로그인 때 등록
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-subtle">
                    {fmt(r.lastLoginAt)}
                    {r.lastLoginIp && <div className="font-mono text-[11px] text-muted-foreground">{r.lastLoginIp}</div>}
                  </td>
                  <td className="px-4 py-3 text-subtle">{fmt(r.createdAt)}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => void toggle(r)} className="h-8 rounded-lg bg-muted px-3 text-xs font-bold">
                        {r.isActive ? '끄기' : '켜기'}
                      </button>
                      <button type="button" onClick={() => void resetPassword(r)} className="h-8 rounded-lg bg-muted px-3 text-xs font-bold">
                        비밀번호 변경
                      </button>
                      {r.otpRegistered && (
                        <button type="button" onClick={() => void resetOtp(r)} className="h-8 rounded-lg bg-muted px-3 text-xs font-bold">
                          OTP 초기화
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void remove(r)}
                        className="h-8 rounded-lg bg-red-500/15 px-3 text-xs font-bold text-red-600"
                      >
                        삭제
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
