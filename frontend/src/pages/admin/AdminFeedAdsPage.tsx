import { useCallback, useEffect, useState } from 'react';
import {
  createAdminFeedAd,
  deleteAdminFeedAd,
  getAdminFeedAds,
  setFeedAdInterval,
  updateAdminFeedAd,
  type AdminFeedAd,
  type FeedAdChip,
  type FeedAdKind,
} from '../../api/ads';
import { AdPaymentChips, AdPaymentFields } from '../../components/admin/AdPayment';
import { AdminDatePicker } from '../../components/admin/AdminDatePicker';
import { adminApiErrorMessage } from '../../utils/adminApiError';
import { resolveMediaUrl } from '../../utils/mediaUrl';

const KIND_LABEL: Record<FeedAdKind, { label: string; desc: string }> = {
  chips: { label: '🔘 버튼 묶음', desc: '제목 한 줄 + 버튼 여러 개 (버튼마다 다른 방)' },
  card: { label: '📝 광고 글', desc: '피드 글처럼 · 이름·문구·사진·[이동]' },
  banner: { label: '🖼️ 이미지', desc: '사진 한 장 · 누르면 이동' },
};

function kstDateInput(iso: string | null, end: boolean): string {
  if (!iso) return '';
  const t = new Date(iso).getTime() - (end ? 1 : 0);
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
}

const inputClass =
  'mt-1.5 h-11 w-full rounded-xl bg-background px-3.5 text-[15px] text-foreground ring-1 ring-border outline-none focus:ring-2 focus:ring-primary/50';

function FeedAdEditor({ ad, onDone, onCancel }: { ad?: AdminFeedAd; onDone: () => void; onCancel?: () => void }) {
  const [kind, setKind] = useState<FeedAdKind>(ad?.kind ?? 'chips');
  const [title, setTitle] = useState(ad?.title ?? '');
  const [text, setText] = useState(ad?.text ?? '');
  const [link, setLink] = useState(ad?.link ?? '');
  const [chips, setChips] = useState<FeedAdChip[]>(ad?.items?.length ? ad.items : [{ emoji: '', label: '', link: '' }]);
  const [image, setImage] = useState<File | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [startsOn, setStartsOn] = useState(kstDateInput(ad?.startsAt ?? null, false));
  const [endsOn, setEndsOn] = useState(kstDateInput(ad?.endsAt ?? null, true));
  const [sortOrder, setSortOrder] = useState(String(ad?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(ad?.isActive ?? true);
  const [paidUsdt, setPaidUsdt] = useState(ad?.paidUsdt != null ? String(ad.paidUsdt) : '');
  const [paidOn, setPaidOn] = useState(ad?.paidOn ?? '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const preview = image ? URL.createObjectURL(image) : ad?.imageUrl && !removeImage ? resolveMediaUrl(ad.imageUrl) : null;

  const setChip = (i: number, patch: Partial<FeedAdChip>) =>
    setChips((prev) => prev.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const save = async () => {
    setSaving(true);
    setMessage('');
    try {
      const form = {
        kind,
        title,
        text: kind === 'card' ? text : '',
        link: kind === 'chips' ? '' : link,
        items: kind === 'chips' ? chips.filter((c) => c.label.trim()) : [],
        startsOn,
        endsOn,
        sortOrder: Number(sortOrder) || 0,
        isActive,
        paidUsdt,
        paidOn,
        image,
        removeImage,
      };
      if (ad) await updateAdminFeedAd(ad.id, form);
      else await createAdminFeedAd(form);
      onDone();
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '저장하지 못했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
      <h3 className="text-base font-bold text-foreground">{ad ? '피드 광고 수정' : '새 피드 광고'}</h3>
      {/* 모양 고르기 (만든 뒤엔 바꿀 수 없음) */}
      <div className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(KIND_LABEL) as FeedAdKind[]).map((k) => (
          <button
            key={k}
            type="button"
            disabled={Boolean(ad) && ad?.kind !== k}
            onClick={() => setKind(k)}
            className={`rounded-xl px-4 py-3 text-left ring-1 disabled:opacity-40 ${
              kind === k ? 'bg-primary text-white ring-primary' : 'bg-background text-foreground ring-border hover:bg-muted'
            }`}
          >
            <p className="text-sm font-bold">{KIND_LABEL[k].label}</p>
            <p className={`mt-0.5 text-xs ${kind === k ? 'text-white/80' : 'text-subtle'}`}>{KIND_LABEL[k].desc}</p>
          </button>
        ))}
      </div>

      <label className="block text-sm font-medium text-subtle">
        {kind === 'chips' ? '위 제목 (예: 관심 있는 방을 골라 보세요)' : kind === 'card' ? '방 이름' : '광고 이름 (관리용 · 이미지 설명)'}
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} className={inputClass} />
      </label>

      {kind === 'chips' && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-subtle">버튼 (이모지 · 이름 · 누르면 갈 텔레그램 링크) · 최대 12개</p>
          {chips.map((chip, i) => (
            <div key={i} className="flex gap-2">
              <input value={chip.emoji} onChange={(e) => setChip(i, { emoji: e.target.value })} placeholder="🤖" className={`${inputClass} !mt-0 w-16 text-center`} />
              <input value={chip.label} onChange={(e) => setChip(i, { label: e.target.value })} placeholder="코인" maxLength={20} className={`${inputClass} !mt-0 w-36`} />
              <input value={chip.link ?? ''} onChange={(e) => setChip(i, { link: e.target.value })} placeholder="링크 (없으면 비워 두기)" className={`${inputClass} !mt-0 flex-1`} />
              <button type="button" onClick={() => setChips((prev) => prev.filter((_, j) => j !== i))} className="h-11 shrink-0 rounded-xl px-3 text-sm text-red-600 hover:bg-red-50">
                빼기
              </button>
            </div>
          ))}
          {chips.length < 12 && (
            <button type="button" onClick={() => setChips((prev) => [...prev, { emoji: '', label: '', link: '' }])} className="h-10 rounded-xl bg-muted px-4 text-sm font-semibold">
              + 버튼 추가
            </button>
          )}
        </div>
      )}

      {kind === 'card' && (
        <label className="block text-sm font-medium text-subtle">
          광고 문구 (최대 400자)
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={400} className={`${inputClass} h-auto py-2.5`} />
        </label>
      )}

      {kind !== 'chips' && (
        <label className="block text-sm font-medium text-subtle">
          누르면 이동할 텔레그램 링크 <span className="text-muted-foreground">(없으면 비워 두기)</span>
          <input value={link} onChange={(e) => setLink(e.target.value)} className={inputClass} placeholder="비워 두면 눌러도 이동 안 함" />
        </label>
      )}

      {kind !== 'chips' && (
        <div className="text-sm font-medium text-subtle">
          {kind === 'banner' ? '이미지 (필수 · 1MB 이하 · JPG/PNG/WebP/GIF)' : '사진 (선택 · 1MB 이하)'}
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => {
                setImage(e.target.files?.[0] ?? null);
                setRemoveImage(false);
              }}
              className="text-sm"
            />
            {kind === 'card' && ad?.imageUrl && !image && (
              <label className="flex items-center gap-1.5 text-sm text-foreground">
                <input type="checkbox" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} /> 사진 빼기
              </label>
            )}
          </div>
          {preview && <img src={preview} alt="" className="mt-2 max-h-48 rounded-xl ring-1 ring-border" />}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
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
          순서 (작을수록 먼저 · 여러 개면 자리마다 돌아가며)
          <input type="number" min={0} max={999} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={inputClass} />
        </label>
        <label className="flex items-center gap-2.5 self-end pb-3 text-sm text-foreground">
          <input type="checkbox" className="h-5 w-5" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          노출 켜기
        </label>
      </div>
      {message && <p className="text-sm text-destructive">{message}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={saving || !title.trim()} onClick={() => void save()} className="h-11 rounded-xl bg-primary px-6 text-[15px] font-semibold text-white disabled:opacity-50">
          {saving ? '저장 중…' : ad ? '수정 저장' : '피드 광고 추가'}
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

/** 어드민 > 광고 관리 > 피드 광고 (12/16): 홈 피드 글 사이 광고 */
export function AdminFeedAdsPage() {
  const [ads, setAds] = useState<AdminFeedAd[]>([]);
  const [interval, setIntervalValue] = useState(5);
  const [intervalDraft, setIntervalDraft] = useState('5');
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteAsk, setDeleteAsk] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await getAdminFeedAds();
      setAds(r.items);
      setIntervalValue(r.interval);
      setIntervalDraft(String(r.interval));
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '피드 광고를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveInterval = async () => {
    try {
      const n = await setFeedAdInterval(Number(intervalDraft) || 5);
      setIntervalValue(n);
      setIntervalDraft(String(n));
      setMessage(`피드 글 ${n}개마다 광고 한 칸 (${n}·${n * 2}·${n * 3}번째 뒤)으로 저장했어요.`);
    } catch (error) {
      setMessage(adminApiErrorMessage(error, '저장하지 못했습니다.'));
    }
  };

  const liveCount = ads.filter((a) => a.live).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-5 shadow-[var(--hz-shadow)]">
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-foreground">광고 자리</p>
          <p className="mt-0.5 text-sm text-subtle">
            피드 글 <b>{interval}</b>개마다 한 칸 → {interval}·{interval * 2}·{interval * 3}번째 글 뒤. 켜진 광고 {liveCount}개를 순서대로 돌아가며 보여요.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-subtle">
          글
          <input type="number" min={2} max={50} value={intervalDraft} onChange={(e) => setIntervalDraft(e.target.value)} className="h-10 w-20 rounded-xl bg-background px-3 text-center text-foreground ring-1 ring-border" />
          개마다
        </label>
        <button type="button" onClick={() => void saveInterval()} className="h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white">
          저장
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">전체 {ads.length}개 · 노출 중 {liveCount}개</p>
        <button type="button" onClick={() => setAdding((v) => !v)} className="h-11 rounded-xl bg-primary px-5 text-[15px] font-semibold text-white">
          {adding ? '닫기' : '+ 피드 광고 추가'}
        </button>
      </div>
      {message && <p className="text-sm text-foreground">{message}</p>}
      {adding && (
        <FeedAdEditor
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
          아직 피드 광고가 없어요. 없으면 피드에 광고 칸이 안 나와요.
        </p>
      ) : (
        <div className="space-y-3">
          {ads.map((ad) =>
            editingId === ad.id ? (
              <FeedAdEditor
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
                {ad.imageUrl && <img src={resolveMediaUrl(ad.imageUrl)} alt="" className="h-14 w-20 rounded-lg object-cover ring-1 ring-border" />}
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-[15px] font-bold text-foreground">
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-subtle">{KIND_LABEL[ad.kind].label}</span>
                    {ad.title}
                    {ad.live ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">노출 중</span>
                    ) : (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-subtle">꺼짐·기간 밖</span>
                    )}
                  </p>
                  <p className="mt-1 truncate text-sm text-subtle">
                    {ad.kind === 'chips' ? ad.items.map((c) => `${c.emoji} ${c.label}`.trim()).join(' · ') : ad.text || ad.link}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-subtle">
                    <span className="rounded-full bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-700">👆 클릭 {ad.clicks}</span>
                    <AdPaymentChips paidUsdt={ad.paidUsdt} paidOn={ad.paidOn} daysLeft={ad.daysLeft} live={ad.isActive} />
                    순서 {ad.sortOrder} · {kstDateInput(ad.startsAt, false) || '처음부터'} ~ {kstDateInput(ad.endsAt, true) || '계속'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void updateAdminFeedAd(ad.id, { isActive: !ad.isActive })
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
                    void deleteAdminFeedAd(ad.id).then(() => load());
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
