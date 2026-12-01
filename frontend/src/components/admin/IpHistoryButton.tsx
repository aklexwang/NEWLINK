import { useState } from 'react';
import { getAdminVisitorIps } from '../../api/admin';

type Row = Awaited<ReturnType<typeof getAdminVisitorIps>>[number];

const FLAG: Record<string, string> = { KR: '🇰🇷', US: '🇺🇸', JP: '🇯🇵', CN: '🇨🇳', VN: '🇻🇳', PH: '🇵🇭', TH: '🇹🇭', KH: '🇰🇭', SG: '🇸🇬', HK: '🇭🇰', TW: '🇹🇼', RU: '🇷🇺', DE: '🇩🇪', NL: '🇳🇱', GB: '🇬🇧' };
function flag(c: string | null) {
  return c ? `${FLAG[c] ?? '🌐'} ${c}` : '🌐 ?';
}
function fmt(iso: string) {
  return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** [IP] 버튼: 누르면 그 사람의 접속 IP 기록 전부(바뀐 IP 포함)와 같은 IP 를 쓴 다른 계정 */
export function IpHistoryButton({
  telegramId,
  label,
  lastIp,
  lastCountry,
  sameIpAccounts,
}: {
  telegramId: number;
  label: string;
  lastIp?: string | null;
  lastCountry?: string | null;
  sameIpAccounts?: number;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState('');

  const show = () => {
    setOpen(true);
    setRows(null);
    setError('');
    getAdminVisitorIps(telegramId)
      .then(setRows)
      .catch(() => setError('IP 기록을 불러오지 못했어요.'));
  };

  return (
    <>
      <button
        type="button"
        onClick={show}
        className="inline-flex items-center gap-1 rounded-lg bg-muted px-2 py-1 font-mono text-xs text-foreground hover:bg-muted/70"
        title="접속 IP 기록 보기"
      >
        {lastIp ? (
          <>
            <span>{flag(lastCountry ?? null)}</span>
            <span>{lastIp}</span>
          </>
        ) : (
          'IP 보기'
        )}
        {(sameIpAccounts ?? 0) > 0 && (
          <span className="ml-1 rounded bg-red-500/15 px-1 font-sans font-bold text-red-500">같은 IP {sameIpAccounts}</span>
        )}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(false)}>
          <div
            className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-card p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <p className="text-[16px] font-bold">🌐 {label} 의 접속 IP</p>
              <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-lg bg-muted px-3 text-sm">
                닫기
              </button>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              IP 가 바뀔 때마다 한 줄씩 남아요(최근 순, 90일 보관). 국가는 IP 로 추정한 값이라 VPN 이면 다르게 나와요.
            </p>
            {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
            {!rows && !error ? (
              <p className="py-6 text-center text-sm text-muted-foreground">불러오는 중…</p>
            ) : rows && rows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">아직 IP 기록이 없어요. (12/2 부터 쌓여요)</p>
            ) : (
              <table className="mt-3 w-full text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr className="text-left">
                    <th className="py-2 pr-3 font-medium">IP</th>
                    <th className="py-2 pr-3 font-medium">국가</th>
                    <th className="py-2 pr-3 font-medium">처음</th>
                    <th className="py-2 pr-3 font-medium">마지막</th>
                    <th className="py-2 pr-3 text-right font-medium">날 수</th>
                  </tr>
                </thead>
                <tbody>
                  {rows?.map((r) => (
                    <tr key={r.ip} className="border-t border-border align-top">
                      <td className="py-2 pr-3 font-mono">
                        {r.ip}
                        {r.sharedWith.length > 0 && (
                          <div className="mt-1 font-sans text-xs text-red-500">
                            같은 IP 다른 계정 {r.sharedWith.length}:{' '}
                            {r.sharedWith
                              .slice(0, 6)
                              .map((p) => (p.username ? `@${p.username}` : p.firstName || p.telegramId))
                              .join(', ')}
                            {r.sharedWith.length > 6 ? ' 외' : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {flag(r.country)}
                        {r.city ? ` · ${r.city}` : ''}
                      </td>
                      <td className="py-2 pr-3 text-subtle">{fmt(r.firstSeenAt)}</td>
                      <td className="py-2 pr-3 text-subtle">{fmt(r.lastSeenAt)}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{r.visitDays}일</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </>
  );
}
