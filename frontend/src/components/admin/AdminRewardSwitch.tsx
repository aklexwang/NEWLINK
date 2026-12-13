import { useCallback, useEffect, useState } from 'react';
import {
  getAdminRewardSettings,
  getAdminRewardToggleHistory,
  patchAdminRewardSettings,
  type RewardSettings,
  type RewardToggleLog,
} from '../../api/admin';
import { adminApiErrorMessage } from '../../utils/adminApiError';
import { Card, CardContent } from '@/components/admin/ui/card';
import { Skeleton } from '@/components/admin/ui/skeleton';

function formatKst(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return '';
  return d.toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * 제보 보상 전체 스위치. 바꾼 시각 이후 들어온 회원 제보부터 새 상태를 따른다
 * (켜진 때 제보 = 지급 대기, 꺼진 때 제보 = 보상 대상 아님). 이미 들어온 제보는 바뀌지 않는다.
 */
export function AdminRewardSwitch() {
  const [settings, setSettings] = useState<RewardSettings | null>(null);
  const [history, setHistory] = useState<RewardToggleLog[]>([]);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const [next, logs] = await Promise.all([
        getAdminRewardSettings(),
        getAdminRewardToggleHistory().catch(() => []),
      ]);
      setSettings(next);
      setHistory(logs);
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '보상 상태를 불러오지 못했습니다.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 팝업(confirm)은 막히는 창이 있어 카드 안에서 한 번 더 확인한다
  const [ask, setAsk] = useState<boolean | null>(null);
  const change = (enabled: boolean) => {
    if (!settings || settings.enabled === enabled || saving) return;
    setAsk(enabled);
  };
  const confirmChange = async (enabled: boolean) => {
    setAsk(null);
    setSaving(true);
    setMessage('');
    try {
      await patchAdminRewardSettings(enabled);
      await load();
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '보상 상태를 바꾸지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return message ? (
      <p className="text-sm text-destructive">{message}</p>
    ) : (
      <Skeleton className="h-40 w-full" />
    );
  }

  const on = settings.enabled;
  const since = formatKst(settings.enabledChangedAt);

  return (
    <Card>
      <CardContent className="space-y-4 py-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-muted-foreground">제보 보상</p>
            <p className={`mt-1 text-2xl font-bold ${on ? 'text-success' : 'text-subtle'}`}>
              {on ? '활성' : '비활성'}
            </p>
            <p className="mt-1 text-sm text-subtle">
              {since ? `${since}부터 ${on ? '활성' : '비활성'}` : '바꾼 기록 없음 (처음부터 활성)'}
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              바꾼 시각 이후 들어온 회원 제보부터 적용돼요. 이미 들어온 제보는 바뀌지 않아요.
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
            <button
              type="button"
              disabled={saving}
              onClick={() => change(true)}
              className={`h-16 min-w-[140px] rounded-2xl text-lg font-bold transition ${
                on
                  ? 'bg-success text-white shadow-[var(--hz-shadow)]'
                  : 'bg-muted text-subtle hover:bg-muted/70'
              }`}
            >
              활성
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => change(false)}
              className={`h-16 min-w-[140px] rounded-2xl text-lg font-bold transition ${
                !on
                  ? 'bg-destructive text-white shadow-[var(--hz-shadow)]'
                  : 'bg-muted text-subtle hover:bg-muted/70'
              }`}
            >
              비활성
            </button>
          </div>
        </div>
        {ask !== null && (
          <div
            className={`rounded-2xl px-4 py-3 text-sm ring-1 ${
              ask ? 'bg-success/10 ring-success/40' : 'bg-destructive/10 ring-destructive/40'
            }`}
          >
            <p className="font-bold">{ask ? '보상을 활성으로 바꿀까요?' : '보상을 비활성으로 바꿀까요?'}</p>
            <p className="mt-1 text-subtle">
              {ask
                ? '지금부터 들어오는 회원 제보는 보상 대상(지급 대기)이 돼요.'
                : '지금부터 들어오는 회원 제보는 보상 대상이 아니에요. (이미 들어온 제보는 그대로예요)'}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => void confirmChange(ask)}
                className={`h-10 rounded-xl px-5 font-bold text-white ${ask ? 'bg-success' : 'bg-destructive'}`}
              >
                {ask ? '활성으로 바꾸기' : '비활성으로 바꾸기'}
              </button>
              <button
                type="button"
                onClick={() => setAsk(null)}
                className="h-10 rounded-xl bg-muted px-5 font-bold text-subtle"
              >
                취소
              </button>
            </div>
          </div>
        )}
        {message && <p className="text-sm text-destructive">{message}</p>}
        {history.length > 0 && (
          <div className="border-t border-border pt-3">
            <p className="text-xs font-medium text-muted-foreground">최근 바꾼 기록</p>
            <ul className="mt-2 space-y-1 text-sm">
              {history.slice(0, 5).map((log) => (
                <li key={log.id} className="flex items-center gap-2">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${log.enabled ? 'bg-success' : 'bg-destructive'}`}
                  />
                  <span className="text-foreground">{log.enabled ? '활성' : '비활성'}</span>
                  <span className="text-muted-foreground">{formatKst(log.changedAt)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
