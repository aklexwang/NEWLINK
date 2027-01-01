import { isAdminOwner } from '../../utils/adminAccess';
import { IpHistoryButton } from '../../components/admin/IpHistoryButton';
import { copyText as copyToClipboard } from '../../utils/copyText';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  deleteAdminUser,
  getAdminVisitors,
  getAdminVisitorsDaily,
  getAdminUsers,
  setAdminUserAdvertiser,
  setAdminUserBlocked, setAdminVisitorBlocked, getAdminVisitorsToday, getAdminVisitorsExcluded, setAdminVisitorExcluded, getAdminVisitorsByDay } from '../../api/admin';
import type { AdminUser } from '../../types/user';
import { WalletNetworkBadge } from '../../components/WalletNetworkBadge';
import { MemberActivityPanel } from '../../components/admin/MemberActivityPanel';
import { useToast } from '../../providers/ToastProvider';
import { formatPayoutAmount } from '../../utils/payoutDisplay';

export function AdminUsersPage() {
  const { confirm } = useToast();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [query, setQuery] = useState('');
  // 날짜 검색: 그날 가입했거나 그날 들어온 회원 (방문 기록은 주 관리자만)
  const [dateQ, setDateQ] = useState('');
  const [dayIds, setDayIds] = useState<Set<number> | null>(null);
  useEffect(() => {
    setDayIds(null);
    if (!dateQ || !isAdminOwner()) return;
    getAdminVisitorsByDay(dateQ)
      .then((r: { items?: { telegramId: number }[]; signups?: { telegramId: number }[] }) =>
        setDayIds(new Set([...(r.items ?? []), ...(r.signups ?? [])].map((x) => Number(x.telegramId)))),
      )
      .catch(() => setDayIds(new Set()));
  }, [dateQ]);
  /** 오른쪽 성향 패널에 열린 회원 */
  const [panelUser, setPanelUser] = useState<AdminUser | null>(null);
  const [params, setParams] = useSearchParams();
  const kindParam = params.get('kind');
  const kind: 'normal' | 'advertiser' | 'visitor' | 'today' =
    kindParam === 'advertiser'
      ? 'advertiser'
      : kindParam === 'visitor'
        ? 'visitor'
        : kindParam === 'today' && isAdminOwner()
          ? 'today'
          : 'normal';

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const items = await getAdminUsers();
      setUsers(items);
      setMessage('');
    } catch {
      setMessage('회원 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copyText = async (text: string, label: string) => {
    try {
      if (!(await copyToClipboard(text))) throw new Error('copy failed');
      setMessage(`${label} 복사됨`);
    } catch {
      setMessage('복사에 실패했습니다.');
    }
  };

  const userLabel = (user: AdminUser) =>
    user.username ? `@${user.username}` : user.firstName || String(user.telegramId);

  const handleBlockToggle = async (user: AdminUser) => {
    const nextBlocked = !user.isBlocked;
    const label = userLabel(user);
    const ok = await confirm(
      nextBlocked
        ? `${label} 회원을 차단할까요?\n차단되면 로그인·제보 등 서비스 이용이 막힙니다.`
        : `${label} 회원 차단을 해제할까요?`,
    );
    if (!ok) return;

    setActingId(user.telegramId);
    try {
      await setAdminUserBlocked(user.telegramId, nextBlocked);
      setUsers((prev) =>
        prev.map((item) =>
          item.telegramId === user.telegramId ? { ...item, isBlocked: nextBlocked } : item,
        ),
      );
      setMessage(nextBlocked ? `${label} 회원을 차단했습니다.` : `${label} 차단을 해제했습니다.`);
    } catch {
      setMessage(nextBlocked ? '회원 차단에 실패했습니다.' : '차단 해제에 실패했습니다.');
    } finally {
      setActingId(null);
    }
  };

  const handleDelete = async (user: AdminUser) => {
    const label = userLabel(user);
    const ok = await confirm(
      `${label} 회원을 삭제할까요?\n제보한 채널/그룹은 유지되고, 회원 정보만 삭제됩니다.`,
    );
    if (!ok) return;

    setActingId(user.telegramId);
    try {
      await deleteAdminUser(user.telegramId);
      setUsers((prev) => prev.filter((item) => item.telegramId !== user.telegramId));
      setMessage(`${label} 회원을 삭제했습니다.`);
    } catch {
      setMessage('회원 삭제에 실패했습니다.');
    } finally {
      setActingId(null);
    }
  };

  const handleAdvertiserToggle = async (user: AdminUser) => {
    const next = !user.isAdvertiser;
    const label = userLabel(user);
    const ok = await confirm(
      next ? `${label} 회원을 광고회원으로 옮길까요?` : `${label} 회원을 일반회원으로 되돌릴까요?`,
    );
    if (!ok) return;
    setActingId(user.telegramId);
    try {
      await setAdminUserAdvertiser(user.telegramId, next);
      setUsers((prev) =>
        prev.map((item) => (item.telegramId === user.telegramId ? { ...item, isAdvertiser: next } : item)),
      );
      setMessage(next ? `${label} 회원을 광고회원으로 옮겼어요.` : `${label} 회원을 일반회원으로 되돌렸어요.`);
    } catch {
      setMessage('회원 구분을 바꾸지 못했습니다.');
    } finally {
      setActingId(null);
    }
  };

  const advertiserCount = users.filter((u) => u.isAdvertiser).length;
  const normalCount = users.length - advertiserCount;
  // 위 카드 이름 옆 숫자: 방문자(비회원 포함) 전체 · 오늘 접속자 (12/16)
  const [visitorCounts, setVisitorCounts] = useState<{
    total: number;
    today: number;
    todayMembers?: number;
    todayGuests?: number;
  } | null>(null);
  const [todaySignupCount, setTodaySignupCount] = useState<number | null>(null);
  const [simpleView, setSimpleView] = useState<boolean>(() => {
    try {
      return localStorage.getItem('admin.users.view') !== 'full';
    } catch {
      return true;
    }
  });
  const changeView = (simple: boolean) => {
    setSimpleView(simple);
    try {
      localStorage.setItem('admin.users.view', simple ? 'simple' : 'full');
    } catch {
      /* 무시 */
    }
  };
  useEffect(() => {
    getAdminVisitors()
      .then((r) =>
        setVisitorCounts({
          total: r.total ?? 0,
          today: r.today ?? 0,
          todayMembers: r.todayMembers,
          todayGuests: r.todayGuests,
        }),
      )
      .catch(() => undefined);
    // 오늘 가입자 수 — 아래 가입 그래프와 같은 숫자
    void getAdminVisitorsDaily(1)
      .then((rows) => {
        const last = rows[rows.length - 1];
        setTodaySignupCount(last && last.day === kstToday() ? last.signups : 0);
      })
      .catch(() => undefined);
  }, []);
  const joinedOn = (user: AdminUser) =>
    Boolean(dateQ && user.createdAt && kstToday(0, undefined, user.createdAt) === dateQ);

  const filtered = users.filter((user) => {
    if (kind === 'advertiser' ? !user.isAdvertiser : user.isAdvertiser) return false;
    if (dateQ) {
      const joined = user.createdAt ? kstToday(0, undefined, user.createdAt) === dateQ : false;
      if (!joined && !(dayIds?.has(Number(user.telegramId)) ?? false)) return false;
    }
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      String(user.telegramId).includes(q) ||
      (user.username ?? '').toLowerCase().includes(q) ||
      (user.firstName ?? '').toLowerCase().includes(q) ||
      (user.tonWalletAddress ?? '').toLowerCase().includes(q)
    );
  });

  // 일반회원 탭에서만 간단히/자세히 보기
  const full = kind !== 'normal' || !simpleView;
  const dayJoinedCount = dateQ ? filtered.filter(joinedOn).length : 0;
  const registeredCount = users.filter((u) => u.isRegistered).length;
  const blockedCount = users.filter((u) => u.isBlocked).length;
  const overuseUsers = users.filter((u) => u.detailOveruse && !u.isBlocked);

  return (
    <>
      <header className="px-4 pt-1 pb-4 md:px-7">
        <p className="mt-1 text-sm text-muted-foreground">
          가입 회원 {registeredCount}명 · 전체 {users.length}명
          {blockedCount > 0 ? ` · 차단 ${blockedCount}명` : ''}
        </p>
        {overuseUsers.length > 0 && (
          <div className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm">
            <p className="font-bold text-red-400">
              ⚠️ 채널 상세 과다 조회 회원 {overuseUsers.length}명 (최근 7일, 하루 100개 초과)
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              목록을 긁어 가는 프로그램일 수 있어요. 아래 빨간 표시가 있는 회원을 확인하고 필요하면 [차단]하세요.
              차단하면 1분 안에 미니앱 이용이 모두 막혀요.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {overuseUsers.map((u) => (
                <button
                  key={u.telegramId}
                  type="button"
                  onClick={() => setQuery(String(u.telegramId))}
                  className="rounded-lg bg-red-500/20 px-2 py-1 font-mono text-xs text-red-300 hover:bg-red-500/30"
                >
                  {u.username ? `@${u.username}` : u.telegramId} · {u.detailOveruse!.count}일
                </button>
              ))}
            </div>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {message && (
          <div className="mb-4 rounded-xl bg-card px-4 py-3 text-sm text-foreground shadow-[var(--hz-shadow)]">
            {message}
          </div>
        )}

        {/* 12/21 A안 2번: 전체회원 / 오늘가입 / [오늘접속 · 회원 · 비회원] / 광고회원 */}
        <div className="mb-3 flex max-w-6xl flex-wrap items-stretch gap-x-5 gap-y-3 rounded-2xl bg-card px-5 py-3.5 shadow-[var(--hz-shadow)]">
          <div className="self-center">
            <p className="text-xs text-subtle">전체 회원</p>
            <p className="text-[26px] font-bold leading-tight text-foreground">
              {users.length.toLocaleString('ko-KR')}명
            </p>
          </div>
          <div className="w-px self-stretch bg-border" />
          <div className="self-center">
            <p className="text-xs text-subtle">오늘 가입</p>
            <p className="text-[26px] font-bold leading-tight text-emerald-600">
              {todaySignupCount == null ? '…' : `${todaySignupCount.toLocaleString('ko-KR')}명`}
            </p>
          </div>
          <div className="flex flex-1 items-center gap-7 rounded-xl bg-primary/10 px-5 py-2.5">
            <div>
              <p className="text-xs text-primary">오늘 접속</p>
              <p className="text-[28px] font-bold leading-tight text-[#26215C]">
                {visitorCounts == null ? '…' : `${visitorCounts.today.toLocaleString('ko-KR')}명`}
              </p>
            </div>
            <div className="w-px self-stretch bg-primary/30" />
            <div>
              <p className="text-xs text-primary">회원</p>
              <p className="text-[26px] font-bold leading-tight text-primary">
                {visitorCounts?.todayMembers == null ? '…' : `${visitorCounts.todayMembers.toLocaleString('ko-KR')}명`}
              </p>
            </div>
            <div>
              <p className="text-xs text-primary">비회원</p>
              <p className="text-[26px] font-bold leading-tight text-primary">
                {visitorCounts?.todayGuests == null ? '…' : `${visitorCounts.todayGuests.toLocaleString('ko-KR')}명`}
              </p>
            </div>
          </div>
          <div className="w-px self-stretch bg-border" />
          <div className="self-center">
            <p className="text-xs text-subtle">광고회원</p>
            <p className="text-[26px] font-bold leading-tight text-foreground">
              {advertiserCount.toLocaleString('ko-KR')}명
            </p>
          </div>
        </div>
        <div className="mb-4 flex flex-wrap gap-2">
          {(
            [
              { id: 'normal', label: '👤 일반회원', count: normalCount },
              { id: 'advertiser', label: '📢 광고회원', count: advertiserCount },
              { id: 'visitor', label: '👀 비회원 방문자', count: visitorCounts?.total },
              { id: 'today', label: '🟢 금일접속자', count: visitorCounts?.today },
            ] as { id: 'normal' | 'advertiser' | 'visitor' | 'today'; label: string; count?: number | null }[]
          ).map((item) => {
            const active = kind === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setParams(item.id === 'normal' ? {} : { kind: item.id }, { replace: true })}
                aria-pressed={active}
                className={`rounded-full px-4 py-2 text-sm font-semibold transition-colors ${
                  active ? 'bg-primary text-white' : 'bg-card text-subtle shadow-[var(--hz-shadow)] hover:bg-muted'
                }`}
              >
                {item.label}
                {item.count != null && <span className="ml-1 font-bold">{item.count.toLocaleString('ko-KR')}</span>}
              </button>
            );
          })}
        </div>

        <p className="mb-3 text-xs text-muted-foreground">
          ✉️ 메시지를 누르면 PC·폰의 텔레그램 앱에서 그 회원과 1:1 대화가 바로 열려요. 관리자 계정{' '}
          <a href={ADMIN_TELEGRAM} target="_blank" rel="noopener noreferrer" className="font-semibold text-sky-600 hover:underline">
            @Kplay33
          </a>{' '}
          으로 로그인한 텔레그램에서 직접 보내세요. @아이디가 없는 회원은 앱에서만 열려요.
        </p>
        {kind === 'today' ? (
          <VisitorsPanel todayOnly />
        ) : kind === 'visitor' ? (
          <>
            <SignupsPanel users={users} />
            <VisitorsPanel />
          </>
        ) : (
        <>
        {kind === 'normal' && !loading && <SignupsPanel users={users} />}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ID, 이름, @username, TON 지갑 검색"
            className="w-full max-w-md rounded-xl bg-card px-4 py-3 text-sm outline-none focus:ring-ring/40 shadow-[var(--hz-shadow)]"
          />
          <DateFilter value={dateQ} onChange={setDateQ} hint={isAdminOwner() ? '그날 가입·방문한 회원' : '그날 가입한 회원'} />
        </div>

        {loading ? (
          <div className="h-32 animate-pulse rounded-[20px] bg-card shadow-[var(--hz-shadow)]" />
        ) : filtered.length === 0 ? (
          <div className="rounded-[20px] bg-card px-6 py-16 text-center text-sm text-muted-foreground shadow-[var(--hz-shadow)]">
            {kind === 'advertiser'
              ? '광고회원이 없어요. 일반회원 목록에서 [광고회원으로]를 누르면 여기로 옮겨져요.'
              : '등록된 회원이 없습니다.'}
          </div>
        ) : (
          <div className="overflow-hidden rounded-[20px] bg-card shadow-[var(--hz-shadow)]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted px-4 py-2.5">
              <p className="text-xs text-subtle">
                {dateQ ? (
                  <>
                    {dateQ.slice(5).replace('-', '월 ')}일 ·{' '}
                    <b className="text-emerald-700">가입 {dayJoinedCount.toLocaleString('ko-KR')}명</b>
                    {' · 다시 들어온 회원 '}
                    {(filtered.length - dayJoinedCount).toLocaleString('ko-KR')}명
                  </>
                ) : (
                  <>{kind === 'advertiser' ? '광고회원' : '일반회원'} {filtered.length.toLocaleString('ko-KR')}명</>
                )}
              </p>
              <div className="flex items-center gap-2">
          {kind === 'normal' && (
            <div className="flex overflow-hidden rounded-xl bg-card shadow-[var(--hz-shadow)]">
              {([true, false] as const).map((simple) => (
                <button
                  key={String(simple)}
                  type="button"
                  onClick={() => changeView(simple)}
                  aria-pressed={simpleView === simple}
                  className={`px-4 py-2.5 text-sm font-semibold ${
                    simpleView === simple ? 'bg-[var(--nl-day)] text-white' : 'text-subtle hover:bg-muted'
                  }`}
                >
                  {simple ? '간단히 보기' : '자세히 보기'}
                </button>
              ))}
            </div>
          )}
              </div>
            </div>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">회원</th>
                  <th className="px-4 py-3 font-medium">Telegram ID</th>
                  {full && (<><th className="px-4 py-3 font-medium">TON 지갑</th>
                  <th className="px-4 py-3 font-medium">지갑 종류</th></>)}
                  {kind === 'advertiser' && <th className="px-4 py-3 font-medium">광고</th>}
                  <th className="px-4 py-3 font-medium">방문</th>
                  {full && (<><th className="px-4 py-3 font-medium">제보 수</th>
                  <th className="px-4 py-3 font-medium">지급 건수</th>
                  <th className="px-4 py-3 font-medium">TON</th>
                  <th className="px-4 py-3 font-medium">USDT</th>
                  <th className="px-4 py-3 font-medium">⭐Stars</th>
                  <th className="px-4 py-3 font-medium">상태</th>
                  <th className="px-4 py-3 font-medium">가입일</th>
                  {isAdminOwner() && <th className="px-4 py-3 font-medium">접속 IP</th>}
                  <th className="px-4 py-3 font-medium">관리</th></>)}
                </tr>
              </thead>
              <tbody>
                {filtered.map((user) => {
                  const busy = actingId === user.telegramId;
                  return (
                    <tr
                      key={user.telegramId}
                      onClick={(e) => {
                        // 버튼(복사·차단·삭제 등)을 누른 건 패널을 열지 않는다
                        if ((e.target as HTMLElement).closest('button, a, input')) return;
                        setPanelUser(user);
                      }}
                      title="눌러서 이 회원의 성향·활동 보기"
                      className={`cursor-pointer border-b border-border last:border-0 hover:bg-muted/60 ${
                        panelUser?.telegramId === user.telegramId ? 'bg-primary/10' : user.isBlocked ? 'bg-red-50/40' : ''
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-bold text-primary">
                            {(user.firstName?.[0] ?? user.username?.[0] ?? '?').toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate font-medium text-foreground">
                              {user.firstName ?? '-'}
                              {user.detailOveruse && (
                                <span
                                  title={`최근 7일 중 ${user.detailOveruse.count}일 하루 100개 넘게 상세 조회 · 마지막 ${new Date(user.detailOveruse.lastAt).toLocaleString('ko-KR')}`}
                                  className="rounded-md bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold text-red-400"
                                >
                                  과다 조회 {user.detailOveruse.count}일
                                </span>
                              )}
                            </p>
                            <p className="truncate text-xs text-muted-foreground">
                              {user.username ? `@${user.username}` : 'username 없음'}
                            </p>
                          </div>
                          {dateQ && (
                            <span
                              className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold leading-none ${
                                joinedOn(user) ? 'bg-emerald-100 text-emerald-800' : 'bg-muted text-subtle'
                              }`}
                            >
                              {joinedOn(user) ? '오늘 가입' : '그날 방문'}
                            </span>
                          )}
                          <JoinBadge joinedAt={user.noticeChannelJoinedAt} />
                          <MessageButton telegramId={user.telegramId} username={user.username} />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-subtle">{user.telegramId}</span>
                          <button
                            type="button"
                            onClick={() => copyText(String(user.telegramId), 'Telegram ID')}
                            className="text-xs text-primary hover:underline"
                          >
                            복사
                          </button>
                        </div>
                      </td>
                      {full && (<>
                      <td className="max-w-[200px] px-4 py-3">
                        {user.tonWalletAddress ? (
                          <div className="space-y-1.5">
                            <WalletNetworkBadge address={user.tonWalletAddress} showHint={false} />
                            <div className="flex items-start gap-2">
                              <span className="break-all font-mono text-xs text-subtle">
                                {user.tonWalletAddress}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(user.tonWalletAddress!, '지갑 주소')}
                                className="shrink-0 text-xs text-primary hover:underline"
                              >
                                복사
                              </button>
                            </div>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">미등록</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-subtle">
                        {user.walletKind === 'ton'
                          ? 'TON'
                          : user.walletKind === 'usdt_trc20'
                            ? 'USDT TRC-20'
                            : '미등록'}
                      </td>
                      </>)}
                      {kind === 'advertiser' && (
                        <td className="min-w-[150px] whitespace-nowrap px-4 py-3">
                          <p className="font-semibold text-foreground">
                            광고 {user.adSummary?.ads ?? 0}개
                            {(user.adSummary?.live ?? 0) > 0 && (
                              <span className="ml-1 text-green-700">· 진행 {user.adSummary?.live}</span>
                            )}
                          </p>
                          <p className="text-xs font-semibold text-emerald-700">
                            💵 {(user.adSummary?.paidUsdt ?? 0).toLocaleString()} USDT
                          </p>
                        </td>
                      )}
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="font-bold tabular-nums">{(user.visitCount ?? 0).toLocaleString()}회</span>
                        <span className="ml-1 text-xs text-muted-foreground">· {user.visitDays ?? 0}일</span>
                        {user.lastVisitAt && (
                          <div className="text-[11px] text-muted-foreground">
                            마지막 {new Date(user.lastVisitAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </div>
                        )}
                      </td>
                      {full && (<>
                      <td className="px-4 py-3 text-subtle">{user.submissionCount}</td>
                      <td className="px-4 py-3 text-subtle">{user.payoutCount ?? 0}</td>
                      <td className="px-4 py-3 text-subtle">
                        {formatPayoutAmount('TON', user.payoutTon ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-subtle">
                        {formatPayoutAmount('USDT', user.payoutUsdt ?? 0)}
                      </td>
                      <td className="px-4 py-3 text-subtle">
                        {formatPayoutAmount('STARS', user.payoutStars ?? 0)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1">
                          {user.isBlocked ? (
                            <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-700">
                              차단됨
                            </span>
                          ) : user.isRegistered ? (
                            <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700" title="보상 받을 지갑까지 등록함">
                              지갑 등록
                            </span>
                          ) : (
                            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-subtle" title="텔레그램 로그인만 함 (보상 받을 지갑은 아직 안 넣음)">
                              로그인만 · 지갑 없음
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {user.createdAt ? new Date(user.createdAt).toLocaleDateString('ko-KR') : '-'}
                      </td>
                      {isAdminOwner() && (
                        <td className="px-4 py-3">
                          <IpHistoryButton telegramId={user.telegramId} label={userLabel(user)} />
                        </td>
                      )}
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleAdvertiserToggle(user)}
                            disabled={busy}
                            className="rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary ring-1 ring-primary/30 hover:bg-primary/15 disabled:opacity-50"
                          >
                            {user.isAdvertiser ? '일반회원으로' : '광고회원으로'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleBlockToggle(user)}
                            disabled={busy}
                            className={`rounded-lg px-3 py-1.5 text-xs font-medium ring-1 disabled:opacity-50 ${
                              user.isBlocked
                                ? 'bg-amber-50 text-amber-800 ring-amber-100 hover:bg-amber-100'
                                : 'bg-muted text-subtle ring-border hover:bg-muted'
                            }`}
                          >
                            {busy ? '처리 중...' : user.isBlocked ? '차단 해제' : '차단'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(user)}
                            disabled={busy}
                            className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 ring-1 ring-red-100 hover:bg-red-100 disabled:opacity-50"
                          >
                            삭제
                          </button>
                        </div>
                      </td>
                      </>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </>
        )}
      </div>
      {panelUser && <MemberActivityPanel key={panelUser.telegramId} user={panelUser} onClose={() => setPanelUser(null)} />}
    </>
  );
}

type VisitorRow = {
  telegramId: number;
  firstName: string | null;
  username: string | null;
  languageCode: string | null;
  isPremium: boolean;
  firstSeenAt: string;
  lastSeenAt: string;
  visitDays: number;
  visitCount?: number;
  lastIp?: string | null;
  lastCountry?: string | null;
  ipCount?: number;
  sameIpAccounts?: number;
  isMember: boolean;
  isAdvertiser: boolean;
  isBlocked: boolean;
  /** 방문자 차단 (비회원도) */
  visitorBlocked?: boolean;
  /** 날짜별 검색: 그날 방문 횟수 */
  dayVisits?: number;
  dayLastAt?: string | null;
};

type DaySignup = { telegramId: number; firstName: string | null; username: string | null; createdAt: string };

function kstToday(offsetDays = 0, from?: string, iso?: string): string {
  const base = iso ? new Date(iso).getTime() : from ? new Date(`${from}T12:00:00+09:00`).getTime() : Date.now();
  return new Date(base + offsetDays * 86_400_000 + 9 * 3_600_000).toISOString().slice(0, 10);
}

/** 검색창 옆 날짜 칸 (비우면 전체) */
function DateFilter({ value, onChange, hint }: { value: string; onChange: (v: string) => void; hint: string }) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="date"
        value={value}
        max={kstToday()}
        onChange={(e) => onChange(e.target.value)}
        title={hint}
        className="rounded-xl bg-card px-4 py-3 text-sm outline-none shadow-[var(--hz-shadow)]"
      />
      {value && (
        <button type="button" onClick={() => onChange('')} className="rounded-xl bg-muted px-3 py-2 text-xs text-subtle hover:text-foreground">
          날짜 지우기
        </button>
      )}
    </div>
  );
}

/** 미니앱 방문자(비회원 포함). 전화번호는 받지 않는다 */
function VisitorsPanel({ todayOnly = false }: { todayOnly?: boolean }) {
  const [data, setData] = useState<{ total: number; last7d: number; today: number; items: VisitorRow[] } | null>(null);
  const [onlyGuests, setOnlyGuests] = useState(!todayOnly);
  const [day, setDay] = useState('');
  const byDay = !todayOnly && isAdminOwner() && Boolean(day);
  const [daySignups, setDaySignups] = useState<DaySignup[]>([]);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [excluded, setExcluded] = useState<{ id: number; name: string | null }[]>([]);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (byDay) {
      setData(null);
      getAdminVisitorsByDay(day)
        .then((r: { visitorCount: number; items: VisitorRow[]; signups: DaySignup[] }) => {
          setData({ total: r.visitorCount, last7d: 0, today: 0, items: r.items ?? [] });
          setDaySignups(r.signups ?? []);
        })
        .catch(() => setError('날짜별 목록을 불러오지 못했어요.'));
    } else
      (todayOnly ? getAdminVisitorsToday() : getAdminVisitors())
        .then(setData)
        .catch(() => setError('방문자 목록을 불러오지 못했어요.'));
    if (isAdminOwner())
      getAdminVisitorsExcluded()
        .then((r) => setExcluded(r.items ?? []))
        .catch(() => undefined);
  }, [todayOnly, byDay, day, reload]);
  const toggleExclude = async (id: number, on: boolean, label: string) => {
    if (on && !window.confirm(`${label} 님을 관리자로 보고 방문 체크에서 뺄까요?\n지금까지의 방문·IP 기록도 지워져요.`)) return;
    try {
      const r = await setAdminVisitorExcluded(id, on);
      setExcluded(r.items ?? []);
      setReload((n) => n + 1);
    } catch {
      setError('처리하지 못했어요. 잠시 뒤 다시 해 주세요.');
    }
  };
  // 방문자 차단: 두 번 눌러야 실행 (첫 번째는 "한 번 더 누르면 차단")
  const [blockArm, setBlockArm] = useState<number | null>(null);
  const [blockBusy, setBlockBusy] = useState<number | null>(null);
  const toggleBlock = async (v: VisitorRow) => {
    const next = !v.visitorBlocked;
    if (next && blockArm !== v.telegramId) {
      setBlockArm(v.telegramId);
      window.setTimeout(() => setBlockArm((cur) => (cur === v.telegramId ? null : cur)), 4000);
      return;
    }
    setBlockArm(null);
    setBlockBusy(v.telegramId);
    try {
      await setAdminVisitorBlocked(v.telegramId, next);
      setData((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((x) =>
                x.telegramId === v.telegramId
                  ? { ...x, visitorBlocked: next, isBlocked: next || (x.isBlocked && !x.visitorBlocked) }
                  : x,
              ),
            }
          : prev,
      );
    } catch {
      setError('차단 처리를 하지 못했어요. 잠시 뒤 다시 해 주세요.');
    } finally {
      setBlockBusy(null);
    }
  };
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const rows = (data?.items ?? []).filter((v) => {
    if (onlyGuests && v.isMember) return false;
    const k = q.trim().toLowerCase();
    if (!k) return true;
    return (
      String(v.telegramId).includes(k) ||
      (v.username ?? '').toLowerCase().includes(k) ||
      (v.firstName ?? '').toLowerCase().includes(k)
    );
  });
  if (error) return <p className="text-sm text-red-500">{error}</p>;
  if (!data) return <div className="h-32 animate-pulse rounded-[20px] bg-card shadow-[var(--hz-shadow)]" />;
  return (
    <div>
      {byDay && (
        <div className="mb-4 rounded-[20px] bg-card px-5 py-4 shadow-[var(--hz-shadow)]">
          <p className="text-sm font-bold text-foreground">
            {day} · 방문 {data.total.toLocaleString('ko-KR')}명 · 가입 {daySignups.length.toLocaleString('ko-KR')}명
          </p>
          {daySignups.length > 0 && (
            <p className="mt-2 flex flex-wrap gap-2 text-xs text-subtle">
              그날 가입:
              {daySignups.map((u) => (
                <span key={u.telegramId} className="rounded-md bg-muted px-2 py-0.5">
                  {u.firstName ?? u.telegramId}
                  {u.username ? ` @${u.username}` : ''} ·{' '}
                  {new Date(u.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              ))}
            </p>
          )}
          <p className="mt-2 text-xs text-muted-foreground">12/9 이전 날짜는 처음·마지막 방문한 날만 기록돼 있어 일부만 보여요.</p>
        </div>
      )}
      {!byDay && (
      <p className="mb-3 text-sm text-muted-foreground">
        오늘 {data.today.toLocaleString('ko-KR')}명 · 최근 7일 {data.last7d.toLocaleString('ko-KR')}명 · 전체{' '}
        {data.total.toLocaleString('ko-KR')}명{' '}
        {todayOnly ? '· 아래는 오늘 접속한 사람 전부 (최근 접속 순)' : '(마지막 방문 후 90일 보관 · 최근 300명 표시)'}
      </p>
      )}
      {isAdminOwner() && excluded.length > 0 && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          방문 체크 제외(관리자):
          {excluded.map((x) => (
            <span key={x.id} className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5">
              {x.name ?? x.id}
              <button
                type="button"
                className="text-primary underline"
                onClick={() => void toggleExclude(x.id, false, x.name ?? String(x.id))}
              >
                해제
              </button>
            </span>
          ))}
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ID, 이름, @username 검색"
          className="w-full max-w-md rounded-xl bg-card px-4 py-3 text-sm outline-none shadow-[var(--hz-shadow)]"
        />
        {!todayOnly && isAdminOwner() && <DateFilter value={day} onChange={setDay} hint="그날 들어온 사람" />}
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input type="checkbox" checked={onlyGuests} onChange={(e) => setOnlyGuests(e.target.checked)} />
          비회원만 보기
        </label>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-[20px] bg-card px-6 py-16 text-center text-sm text-muted-foreground shadow-[var(--hz-shadow)]">
          {byDay
            ? '이 날 접속한 사람이 없어요.'
            : todayOnly
              ? '오늘 접속한 사람이 아직 없어요.'
              : '아직 기록된 방문자가 없어요. 미니앱을 연 사람이 하루 한 번씩 기록돼요.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[20px] bg-card shadow-[var(--hz-shadow)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">이름</th>
                <th className="px-4 py-3 font-medium">텔레그램 ID</th>
                <th className="px-4 py-3 font-medium">구분</th>
                {byDay && <th className="px-4 py-3 text-right font-medium">그날 방문</th>}
                <th className="px-4 py-3 text-right font-medium">방문 횟수</th>
                <th className="px-4 py-3 text-right font-medium">방문한 날</th>
                <th className="px-4 py-3 font-medium">처음 방문</th>
                <th className="px-4 py-3 font-medium">마지막 방문</th>
                {isAdminOwner() && <th className="px-4 py-3 font-medium">접속 IP</th>}
                <th className="px-4 py-3 font-medium">차단</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.telegramId} className="group border-t border-border">
                  <td className="px-4 py-3">
                    <p className="font-medium text-foreground">
                      {v.firstName ?? '-'}
                      {v.isPremium && <span className="ml-1 text-xs text-amber-500">★</span>}
                    </p>
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      {v.username ? `@${v.username}` : 'username 없음'}
                      <MessageButton telegramId={v.telegramId} username={v.username} />
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono text-subtle">{v.telegramId}</td>
                  <td className="px-4 py-3">
                    {v.isBlocked ? (
                      <span className="rounded-md bg-red-500/15 px-2 py-0.5 text-xs font-bold text-red-400">차단됨</span>
                    ) : v.isAdvertiser ? (
                      <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-xs font-bold text-amber-500">광고회원</span>
                    ) : v.isMember ? (
                      <span className="inline-flex h-8 w-[68px] items-center justify-center rounded-lg bg-[#2563eb] text-sm font-extrabold text-white">회원</span>
                    ) : (
                      <span className="inline-flex h-8 w-[68px] items-center justify-center rounded-lg bg-[#e11d48] text-sm font-extrabold text-white">비회원</span>
                    )}
                  </td>
                  {byDay && <td className="px-4 py-3 text-right font-bold tabular-nums text-primary">{(v.dayVisits ?? 1).toLocaleString()}회</td>}
                  <td className="px-4 py-3 text-right font-bold tabular-nums">{(v.visitCount ?? v.visitDays).toLocaleString()}회</td>
                  <td className="px-4 py-3 text-right tabular-nums">{v.visitDays}일</td>
                  <td className="px-4 py-3 text-subtle">{fmt(v.firstSeenAt)}</td>
                  <td className="px-4 py-3 text-subtle">{fmt(v.lastSeenAt)}</td>
                  {isAdminOwner() && (
                  <td className="px-4 py-3">
                    <IpHistoryButton
                      telegramId={v.telegramId}
                      label={v.username ? `@${v.username}` : v.firstName || String(v.telegramId)}
                      lastIp={v.lastIp}
                      lastCountry={v.lastCountry}
                      sameIpAccounts={v.sameIpAccounts}
                    />
                    {(v.ipCount ?? 0) > 1 && <span className="ml-1 text-xs text-muted-foreground">IP {v.ipCount}개</span>}
                    <button
                      type="button"
                      className="ml-2 rounded-md bg-muted px-2 py-0.5 text-xs text-subtle opacity-0 transition hover:text-foreground focus:opacity-100 group-hover:opacity-100"
                      title="관리자라 방문 체크에서 빼기 (마우스를 올렸을 때만 보임)"
                      onClick={() =>
                        void toggleExclude(
                          v.telegramId,
                          true,
                          v.username ? `@${v.username}` : v.firstName || String(v.telegramId),
                        )
                      }
                    >
                      관리자 제외
                    </button>
                  </td>
                  )}
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      disabled={blockBusy === v.telegramId}
                      onClick={() => void toggleBlock(v)}
                      className={`h-8 whitespace-nowrap rounded-lg px-3 text-xs font-bold transition disabled:opacity-50 ${
                        v.visitorBlocked
                          ? 'bg-muted text-foreground hover:bg-muted/70'
                          : blockArm === v.telegramId
                            ? 'bg-red-600 text-white'
                            : 'bg-red-500/10 text-red-500 hover:bg-red-500/20'
                      }`}
                    >
                      {blockBusy === v.telegramId
                        ? '처리 중...'
                        : v.visitorBlocked
                          ? '차단 해제'
                          : blockArm === v.telegramId
                            ? '한 번 더 누르면 차단'
                            : '차단'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** 관리자 텔레그램 계정(이 계정으로 로그인한 텔레그램에서 회원과 1:1 대화를 연다) */
const ADMIN_TELEGRAM = 'https://t.me/Kplay33';

/**
 * 회원에게 텔레그램 메시지 보내기: 그 회원과의 1:1 대화를 연다(서버가 대신 보내지 않는다).
 * - [✉️ 메시지]: PC·폰의 텔레그램 앱을 바로 연다(tg://). t.me 웹페이지를 거치면 브라우저가
 *   앱 열기를 막아 "SEND MESSAGE"를 눌러도 반응이 없는 경우가 있어서 앱 주소로 바로 연다.
 * - [웹]: 앱이 안 열리면 브라우저의 텔레그램 웹(web.telegram.org)에서 연다(@아이디 있는 회원만).
 */
function MessageButton({ telegramId, username }: { telegramId: number; username: string | null }) {
  // 사장님 결정(12/21): 앱·웹 아이콘은 빼고 [✉️ 메시지] 하나만. 누르면 텔레그램 앱이 열린다.
  const appHref = username ? `tg://resolve?domain=${username}` : `tg://user?id=${telegramId}`;
  return (
    <a
      href={appHref}
      onClick={(e) => e.stopPropagation()}
      title={`텔레그램 앱에서 ${username ? '@' + username : '이 회원'} 과 대화 열기 (관리자 계정 @Kplay33 으로 보내세요)`}
      className="inline-flex shrink-0 items-center rounded-lg bg-primary px-3 py-1.5 text-[13px] font-semibold leading-none text-white hover:opacity-90"
    >
      ✉️ 메시지
    </a>
  );
}

/** 가입할 때 공지 채널(@telelink119) 입장 확인 결과 */
function JoinBadge({ joinedAt }: { joinedAt?: string | null }) {
  if (joinedAt)
    return (
      <span
        title={`가입할 때 공지 채널 입장 확인 · ${new Date(joinedAt).toLocaleString('ko-KR')}`}
        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500 px-2.5 py-1.5 text-[13px] font-semibold leading-none text-white"
      >
        ✓ 채널 입장
      </span>
    );
  return (
    <span
      title="가입할 때 채널 입장이 확인되지 않았어요 (12/17 이전 가입자이거나, 그때 텔레그램 확인이 안 된 회원)"
      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1.5 text-[13px] font-semibold leading-none text-muted-foreground"
    >
      ? 확인 안 됨
    </span>
  );
}

/** 날짜별 방문자 · 신규 방문자 · 가입 (최근 14/30일) */
function SignupsPanel({ users }: { users: AdminUser[] }) {
  void users;
  const [range, setRange] = useState<1 | 14 | 30>(14);
  const [metric, setMetric] = useState<'visitors' | 'newVisitors' | 'signups'>('newVisitors');
  const [rows, setRows] = useState<{ day: string; visitors: number | null; newVisitors: number; signups: number }[]>([]);
  useEffect(() => {
    void getAdminVisitorsDaily(30)
      .then(setRows)
      .catch(() => setRows([]));
  }, []);
  const days = rows.slice(-range);
  // 재방문자 = 그날 방문자 중 예전에도 왔던 사람
  const returning = (d: (typeof rows)[number] | undefined) =>
    d == null || d.visitors == null ? null : Math.max(0, d.visitors - d.newVisitors);
  const value = (d: (typeof rows)[number]) => (metric === 'visitors' ? (returning(d) ?? 0) : d[metric]);
  const max = Math.max(1, ...days.map(value));
  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const sum = (key: 'newVisitors' | 'signups', n: number) => rows.slice(-n).reduce((t, d) => t + d[key], 0);
  const visitSum7 = rows.slice(-7).reduce((t, d) => t + (returning(d) ?? 0), 0);
  const fmt = (n: number | null | undefined) => (n == null ? '-' : `${n.toLocaleString('ko-KR')}명`);
  const metrics = [
    { id: 'newVisitors', label: '신규 방문자', color: 'bg-violet-500' },
    { id: 'visitors', label: '재방문자', color: 'bg-[#2aabee]' },
    { id: 'signups', label: '가입', color: 'bg-emerald-500' },
  ] as const;
  const color = metrics.find((m) => m.id === metric)!.color;

  return (
    <div className="mb-5 max-w-5xl rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-[16px] font-bold">📈 날짜별 신규 방문자 · 재방문자 · 가입</p>
        <div className="flex gap-1.5">
          {([1, 14, 30] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`h-8 rounded-lg px-3 text-sm font-semibold ${range === r ? 'bg-primary text-white' : 'bg-muted text-subtle'}`}
            >
              {r === 1 ? '금일' : `${r}일`}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(() => {
          // 12/31→1/1: 위 버튼(금일·14일·30일)에 맞춰 네 칸 모두 그 기간으로 보여 준다
          const visitSum = (n: number) =>
            rows.slice(-n).reduce((t, d) => t + (returning(d) ?? 0), 0);
          const per = (total: number, n: number) =>
            `하루 평균 ${(Math.round((total / Math.max(1, n)) * 10) / 10).toLocaleString('ko-KR')}명`;
          if (range === 1)
            return [
              ['오늘 신규 방문자', fmt(last?.newVisitors), `어제 ${fmt(prev?.newVisitors)} · 7일 ${sum('newVisitors', 7).toLocaleString('ko-KR')}명`],
              ['오늘 재방문자', fmt(returning(last)), `어제 ${fmt(returning(prev))} · 7일 ${visitSum7.toLocaleString('ko-KR')}명`],
              ['오늘 가입', fmt(last?.signups), `어제 ${fmt(prev?.signups)}`],
              ['최근 7일 가입 (합계)', `${sum('signups', 7)}명`, `최근 30일 합계 ${sum('signups', 30)}명`],
            ];
          const n = range;
          return [
            [`${n}일 신규 방문자`, `${sum('newVisitors', n).toLocaleString('ko-KR')}명`, per(sum('newVisitors', n), n)],
            [`${n}일 재방문자`, `${visitSum(n).toLocaleString('ko-KR')}명`, per(visitSum(n), n)],
            [`${n}일 가입`, `${sum('signups', n).toLocaleString('ko-KR')}명`, per(sum('signups', n), n)],
            ['오늘 가입', fmt(last?.signups), `어제 ${fmt(prev?.signups)}`],
          ];
        })().map(([label, n, sub]) => (
          <div key={label} className="rounded-xl bg-muted/60 px-4 py-3">
            <p className="text-xs text-subtle">{label}</p>
            <p className="mt-0.5 text-[22px] font-bold text-foreground">{n}</p>
            <p className="text-[11px] text-muted-foreground">{sub}</p>
          </div>
        ))}
      </div>
      {range === 1 ? (
        // 금일: 오늘 하루의 세 숫자를 나란히
        (() => {
          const items = metrics.map((m) => ({
            ...m,
            n: m.id === 'visitors' ? (returning(last) ?? 0) : (last?.[m.id] ?? 0),
          }));
          const top = Math.max(1, ...items.map((x) => x.n));
          return (
            <div className="mt-4 flex h-44 items-end justify-center gap-6">
              {items.map((x) => (
                <div key={x.id} className="flex h-full w-28 flex-col items-center justify-end">
                  <span className="mb-1 text-sm font-bold text-foreground">{x.n.toLocaleString('ko-KR')}명</span>
                  <div
                    className={`w-full rounded-t-lg ${x.color}`}
                    style={{ height: `${Math.max(x.n > 0 ? 4 : 1, (x.n / top) * 78)}%` }}
                  />
                  <span className="mt-1.5 text-xs font-semibold text-subtle">{x.label}</span>
                </div>
              ))}
            </div>
          );
        })()
      ) : (
        <>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {metrics.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMetric(m.id)}
            className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold ${
              metric === m.id ? 'bg-foreground text-background' : 'bg-muted text-subtle'
            }`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${m.color}`} />
            {m.label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex h-36 items-end gap-1">
        {days.map((d) => {
          const n = value(d);
          const unknown = metric === 'visitors' && d.visitors == null;
          return (
            <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
              <span className="mb-0.5 text-[10px] font-semibold text-subtle">{unknown ? '' : n > 0 ? n : ''}</span>
              <div
                className={`w-full rounded-t-md ${unknown ? 'bg-muted' : color} ${d.day === last?.day ? '' : 'opacity-75'}`}
                style={{ height: `${unknown ? 1 : Math.max(n > 0 ? 4 : 1, (n / max) * 100)}%` }}
                title={`${d.day} · ${unknown ? '기록 전' : `${n}명`}`}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1">
        {days.map((d, i) => (
          <span key={d.day} className="min-w-0 flex-1 text-center text-[10px] text-muted-foreground">
            {range === 14 || i % 3 === 0 || i === days.length - 1 ? `${Number(d.day.slice(5, 7))}/${Number(d.day.slice(8))}` : ''}
          </span>
        ))}
      </div>
        </>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        신규 방문자 = 처음 온 사람 · 재방문자 = 예전에도 왔다가 그날 다시 연 사람(하루 1번, 비회원 포함) · 가입 = 텔레그램으로 처음 로그인한 사람. 한국 시간.
        재방문자 수는 11/29부터 쌓여요(그 전 날짜는 회색).
      </p>
    </div>
  );
}
