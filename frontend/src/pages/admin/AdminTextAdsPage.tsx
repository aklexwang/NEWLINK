import { useCallback, useEffect, useState } from 'react';
import {
  createAdminTextAd,
  deleteAdminTextAd,
  getAdminTextAds,
  updateAdminTextAd,
  type AdminTextAd,
} from '../../api/ads';
import { AdPaymentChips, AdPaymentFields } from '../../components/admin/AdPayment';
import { AdminDatePicker } from '../../components/admin/AdminDatePicker';
import { adminApiErrorMessage } from '../../utils/adminApiError';

const MAX = 100;

function kstDateInput(iso: string | null, end: boolean): string {
  if (!iso) return '';
  const t = new Date(iso).getTime() - (end ? 1 : 0);
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

const inputClass =
  'mt-1.5 h-11 w-full rounded-xl bg-background px-3.5 text-[15px] text-foreground ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50';

function TextAdEditor({ ad, onDone, onCancel }: { ad?: AdminTextAd; onDone: () => void; onCancel?: () => void }) {
  const [text, setText] = useState(ad?.text ?? '');
  const [link, setLink] = useState(ad?.link ?? '');
  /** 12/31: 글 색상 (비우면 흰색) */
  const [color, setColor] = useState(ad?.color ?? '#ffffff');
  const [startsOn, setStartsOn] = useState(kstDateInput(ad?.startsAt ?? null, false));
  const [endsOn, setEndsOn] = useState(kstDateInput(ad?.endsAt ?? null, true));
  const [sortOrder, setSortOrder] = useState(String(ad?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(ad?.isActive ?? true);
  const [paidUsdt, setPaidUsdt] = useState(ad?.paidUsdt != null ? String(ad.paidUsdt) : '');
  const [paidOn, setPaidOn] = useState(ad?.paidOn ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const length = [...text.replace(/\s+/g, ' ').trim()].length;

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const form = { text, link, color, startsOn, endsOn, sortOrder: Number(sortOrder) || 0, isActive, paidUsdt, paidOn };
      if (ad) await updateAdminTextAd(ad.id, form);
      else await createAdminTextAd(form);
      onDone();
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <h3 className="text-base font-bold text-foreground">{ad ? '한 줄 광고 수정' : '새 한 줄 광고'}</h3>
      <label className="block text-sm font-medium text-subtle">
        흐르는 문구 (한 줄, 최대 {MAX}자)
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX + 20}
          className={inputClass}
          placeholder="예: 🔥 코인 시그널 무료방 오픈! 지금 입장하세요"
        />
        <span className={`mt-1 block text-xs ${length > MAX ? 'text-destructive' : 'text-muted-foreground'}`}>
          {length}/{MAX}자{length > MAX ? ' · 넘는 글자는 잘려요' : ''}
        </span>
      </label>
      {text.trim() && (
        <div className="overflow-hidden rounded-xl bg-black px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className="relative min-w-0 flex-1 overflow-hidden">
              <span
                className="nl-marquee inline-block whitespace-nowrap text-[14px] font-semibold"
                style={{
                  color,
                  animationDuration: `${Math.max(9, Math.round(length * 0.28 + 6))}s`,
                }}
              >
                {text}
              </span>
            </span>
          </div>
        </div>
      )}
      {/* 12/31: 글 색상 고르기 */}
      <div className="block text-sm font-medium text-subtle">
        글 색상
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          {[
            ['#ffffff', '흰색'],
            ['#ffd98a', '달빛 금색'],
            ['#9cc4ee', '하늘색'],
            ['#7ee2a8', '연두색'],
            ['#ff9f9f', '분홍색'],
            ['#ffd24d', '노란색'],
            ['#c7b3ff', '보라색'],
          ].map(([value, name]) => (
            <button
              key={value}
              type="button"
              onClick={() => setColor(value)}
              title={name}
              aria-label={name}
              className={`h-9 w-9 rounded-full ring-2 ${
                color.toLowerCase() === value ? 'ring-primary' : 'ring-border'
              }`}
              style={{ backgroundColor: value }}
            />
          ))}
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            title="직접 고르기"
            className="h-9 w-12 cursor-pointer rounded-lg bg-background ring-1 ring-border"
          />
          <span className="text-xs text-muted-foreground">{color}</span>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-subtle sm:col-span-2">
          누르면 이동할 텔레그램 링크 <span className="text-muted-foreground">(없으면 비워 두기)</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} className={inputClass} placeholder="비워 두면 눌러도 이동 안 함" />
        </label>
        <div className="block text-sm font-medium text-subtle">
          시작일 (비우면 바로)
          <AdminDatePicker className="mt-1.5" value={startsOn} onChange={setStartsOn} placeholder="바로 시작" />
        </div>
        <div className="block text-sm font-medium text-subtle">
          종료일 (이 날까지 노출, 비우면 계속)
          <AdminDatePicker className="mt-1.5" value={endsOn} onChange={setEndsOn} placeholder="계속 노출" min={startsOn || undefined} />
        </div>
        <AdPaymentFields usdt={paidUsdt} onUsdt={setPaidUsdt} paidOn={paidOn} onPaidOn={setPaidOn} />
        <label className="block text-sm font-medium text-subtle">
          순서 (작을수록 먼저 · 지금 켜진 것 중 맨 앞 하나만 나와요)
          <input type="number" min={0} max={999} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={inputClass} />
        </label>
        <label className="flex items-center gap-2.5 self-end pb-3 text-sm text-foreground">
          <input type="checkbox" className="h-5 w-5" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          노출 켜기
        </label>
      </div>
      {message && <p className="text-sm text-destructive">{message}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || !text.trim()}
          onClick={() => void save()}
          className="h-11 rounded-xl bg-primary px-6 text-[15px] font-semibold text-white disabled:opacity-50"
        >
          {saving ? '저장 중…' : ad ? '수정 저장' : '한 줄 광고 추가'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="h-11 rounded-xl bg-muted px-5 text-[15px] font-semibold text-foreground">
            취소
          </button>
        )}
      </div>
    </div>
  );
}

/** 어드민 > 광고 관리 > 한 줄 광고: 홈 검색창 아래 흐르는 한 줄 (한 번에 하나) */
export function AdminTextAdsPage() {
  const [ads, setAds] = useState<AdminTextAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteAsk, setDeleteAsk] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setAds(await getAdminTextAds());
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '한 줄 광고를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // 지금 회원 화면에 나오는 것: 켜진 것 중 순서가 맨 앞 하나
  const showingId = ads.find((a) => a.live)?.id ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          홈 검색창 아래 한 줄 · 한 번에 하나만 나오고 글이 오른쪽에서 왼쪽으로 흘러요 · 전체 {ads.length}개
        </p>
        <button type="button" onClick={() => setAdding((v) => !v)} className="h-11 rounded-xl bg-primary px-5 text-[15px] font-semibold text-white">
          {adding ? '닫기' : '+ 한 줄 광고 추가'}
        </button>
      </div>
      {message && <p className="text-sm text-foreground">{message}</p>}
      {adding && (
        <TextAdEditor
          onDone={() => {
            setAdding(false);
            void load();
          }}
          onCancel={() => setAdding(false)}
        />
      )}
      {loading ? (
        <p className="text-sm text-muted-foreground">불러오는 중…</p>
      ) : ads.length === 0 ? (
        <p className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground shadow-[var(--hz-shadow)]">
          아직 한 줄 광고가 없어요. 없으면 홈에 아무것도 안 나와요. [+ 한 줄 광고 추가]로 넣어 주세요.
        </p>
      ) : (
        <div className="space-y-3">
          {ads.map((ad) =>
            editingId === ad.id ? (
              <TextAdEditor
                key={ad.id}
                ad={ad}
                onDone={() => {
                  setEditingId(null);
                  void load();
                }}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              <div key={ad.id} className="flex flex-wrap items-center gap-4 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-foreground">
                    {ad.text}
                    {ad.id === showingId ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">지금 노출 중</span>
                    ) : ad.live ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-700">대기 (앞 순서가 나오는 중)</span>
                    ) : (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-subtle">꺼짐·기간 밖</span>
                    )}
                  </p>
                  <p className="mt-1 truncate text-sm text-primary">{ad.link}</p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-subtle">
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">👆 클릭 {ad.clicks}</span>
                    <AdPaymentChips paidUsdt={ad.paidUsdt} paidOn={ad.paidOn} daysLeft={ad.daysLeft} live={ad.isActive} />
                    순서 {ad.sortOrder} · {kstDateInput(ad.startsAt, false) || '처음부터'} ~ {kstDateInput(ad.endsAt, true) || '계속'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void updateAdminTextAd(ad.id, { isActive: !ad.isActive })
                      .then(() => load())
                      .catch((error) => setMessage(adminApiErrorMessage(error, '바꾸지 못했습니다.')))
                  }
                  className="h-10 rounded-xl bg-amber-100 px-4 text-sm font-semibold text-amber-800"
                >
                  {ad.isActive ? '숨김' : '켜기'}
                </button>
                <button type="button" onClick={() => setEditingId(ad.id)} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold">
                  수정
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (deleteAsk !== ad.id) {
                      setDeleteAsk(ad.id);
                      return;
                    }
                    setDeleteAsk(null);
                    void deleteAdminTextAd(ad.id).then(() => load());
                  }}
                  className={`h-10 rounded-xl px-4 text-sm font-semibold ${deleteAsk === ad.id ? 'bg-red-600 text-white' : 'text-red-600'}`}
                >
                  {deleteAsk === ad.id ? '정말 삭제' : '삭제'}
                </button>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
